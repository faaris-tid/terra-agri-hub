"""G2 dan G5: reproyeksi vektor saat impor dan ekspor dalam CRS pilihan.

G2 ``reproyeksi_vektor``: file vektor dari CRS apa pun menjadi GeoJSON
EPSG:4326 (CRS penyimpanan, spesifikasi bagian 5). CRS sumber harus sudah
dikonfirmasi, dan dicocokkan dengan hasil G1 agar CRS tidak tertimpa diam-diam.

G5 ``ekspor_vektor``: GeoJSON EPSG:4326 menjadi GeoJSON, Shapefile, atau
GeoPackage dalam CRS tujuan.

Membutuhkan ``geopandas``, ``pyogrio``, ``shapely``, dan ``pyproj``.
Fungsi tidak pernah mengubah file masukan.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from pathlib import Path

from .inspeksi import DITOLAK, DependensiHilang, inspeksi_file

CRS_PENYIMPANAN = "EPSG:4326"

FORMAT_EKSPOR = {
    "geojson": "GeoJSON",
    "shapefile": "ESRI Shapefile",
    "gpkg": "GPKG",
}

_POLA_KODE_EPSG = re.compile(r"^EPSG:\d{4,6}$")
_BATAS_NAMA_KOLOM_SHAPEFILE = 10


@dataclass(frozen=True)
class RingkasanTransformasi:
    """Hasil G2. Isinya dipakai langsung untuk tabel ``import_log``."""

    path_keluar: str
    crs_sumber: str
    crs_tujuan: str
    transformasi: str
    jumlah_fitur: int
    jumlah_geometri_diperbaiki: int
    jumlah_geometri_kosong: int


@dataclass(frozen=True)
class RingkasanEkspor:
    """Hasil G5."""

    path_keluar: str
    format: str
    crs_asal: str
    crs_tujuan: str
    transformasi: str
    jumlah_fitur: int
    catatan: list[str] = field(default_factory=list)


# --------------------------------------------------------------------------
# Utilitas
# --------------------------------------------------------------------------

def _gpd():
    try:
        import geopandas as gpd
    except ImportError as e:
        raise DependensiHilang(
            "Pengolahan vektor membutuhkan 'geopandas' (beserta 'pyogrio' dan "
            "'shapely'). Pasang dengan: pip install geopandas pyogrio shapely"
        ) from e
    return gpd


def _periksa_crs(kode: str, nama: str) -> str:
    if not _POLA_KODE_EPSG.match(kode or ""):
        raise ValueError(f"{nama} tidak valid: {kode!r}. Gunakan format 'EPSG:<kode>'.")
    from pyproj import CRS
    from pyproj.exceptions import CRSError

    try:
        CRS.from_user_input(kode)
    except CRSError as e:
        raise ValueError(f"{nama} tidak dikenal oleh PROJ: {kode} ({e}).") from e
    return kode


def _info_transformasi(sumber: str, tujuan: str) -> str:
    """Nama transformasi yang akan dipakai, untuk dicatat di import_log."""
    if sumber == tujuan:
        return "tanpa transformasi (CRS sama)"
    from pyproj import Transformer

    t = Transformer.from_crs(sumber, tujuan, always_xy=True)
    teks = t.description or f"{sumber} ke {tujuan}"
    akurasi = t.accuracy
    if akurasi is not None and akurasi >= 0:
        teks += f" (akurasi sekitar {akurasi:g} m)"
    return teks


def _baca(path: Path, layer: str | None):
    gpd = _gpd()
    opsi = {"engine": "pyogrio"}
    if layer:
        opsi["layer"] = layer
    try:
        return gpd.read_file(path, **opsi)
    except Exception as e:  # galat dari GDAL beragam jenisnya
        raise ValueError(f"File tidak bisa dibaca: {e}") from e


def _tolak_jika_sama(masuk: Path, keluar: Path) -> None:
    if masuk.resolve() == keluar.resolve():
        raise ValueError("File keluaran tidak boleh sama dengan file masukan.")


# --------------------------------------------------------------------------
# G2: reproyeksi saat impor
# --------------------------------------------------------------------------

def reproyeksi_vektor(
    path_masuk: str | Path,
    crs_sumber: str,
    path_keluar: str | Path,
    *,
    layer: str | None = None,
    izinkan_timpa_crs: bool = False,
) -> RingkasanTransformasi:
    """Baca file vektor, perbaiki geometri, ubah ke EPSG:4326, simpan GeoJSON.

    ``crs_sumber`` adalah CRS yang sudah dikonfirmasi (hasil G1 atau pilihan
    pengguna), misalnya ``"EPSG:32748"``. Bila file sendiri mendeklarasikan
    CRS yang berbeda, fungsi menolak kecuali ``izinkan_timpa_crs=True``.
    """
    masuk, keluar = Path(path_masuk), Path(path_keluar)
    _tolak_jika_sama(masuk, keluar)
    crs_sumber = _periksa_crs(crs_sumber, "CRS sumber")

    hasil = inspeksi_file(masuk)
    if hasil.status == DITOLAK or hasil.jenis != "vektor":
        raise ValueError("File tidak bisa diimpor: " + "; ".join(hasil.masalah))
    if hasil.crs and hasil.crs != crs_sumber and not izinkan_timpa_crs:
        raise ValueError(
            f"CRS yang dikonfirmasi ({crs_sumber}) berbeda dengan CRS di dalam "
            f"file ({hasil.crs}). Gunakan izinkan_timpa_crs=True bila disengaja."
        )

    gdf = _baca(masuk, layer)
    if len(gdf) == 0:
        raise ValueError("File tidak berisi fitur.")

    # Penerapan CRS dilakukan di sini, bukan menebak dari isi file.
    gdf = gdf.set_crs(crs_sumber, allow_override=True)
    kolom = gdf.geometry.name

    kosong = int(gdf.geometry.isna().sum() + gdf.geometry.is_empty.sum())
    if kosong == len(gdf):
        raise ValueError("Tidak ada geometri yang bisa diproses di dalam file.")

    # Perbaikan geometri dilakukan di CRS sumber, sebelum reproyeksi.
    tidak_valid = gdf.geometry.notna() & ~gdf.geometry.is_valid
    diperbaiki = int(tidak_valid.sum())
    if diperbaiki:
        gdf.loc[tidak_valid, kolom] = gdf.loc[tidak_valid, kolom].make_valid()

    transformasi = _info_transformasi(crs_sumber, CRS_PENYIMPANAN)
    if crs_sumber != CRS_PENYIMPANAN:
        gdf = gdf.to_crs(CRS_PENYIMPANAN)

    xmin, ymin, xmax, ymax = (float(v) for v in gdf.total_bounds)
    if not all(math.isfinite(v) for v in (xmin, ymin, xmax, ymax)) or not (
        -180 <= xmin and xmax <= 180 and -90 <= ymin and ymax <= 90
    ):
        raise ValueError(
            "Hasil transformasi di luar rentang derajat. CRS sumber kemungkinan salah."
        )

    keluar.parent.mkdir(parents=True, exist_ok=True)
    gdf.to_file(keluar, driver="GeoJSON", engine="pyogrio")

    return RingkasanTransformasi(
        path_keluar=str(keluar),
        crs_sumber=crs_sumber,
        crs_tujuan=CRS_PENYIMPANAN,
        transformasi=transformasi,
        jumlah_fitur=len(gdf),
        jumlah_geometri_diperbaiki=diperbaiki,
        jumlah_geometri_kosong=kosong,
    )


# --------------------------------------------------------------------------
# G5: ekspor
# --------------------------------------------------------------------------

def ekspor_vektor(
    path_geojson: str | Path,
    format: str,
    crs_tujuan: str,
    path_keluar: str | Path,
    *,
    layer: str | None = None,
) -> RingkasanEkspor:
    """Ekspor data EPSG:4326 ke ``geojson``, ``shapefile``, atau ``gpkg``.

    ``layer`` hanya dipakai untuk GeoPackage (bawaan: nama file keluaran).
    """
    if format not in FORMAT_EKSPOR:
        raise ValueError(
            f"Format {format!r} tidak didukung. Pilihan: {', '.join(FORMAT_EKSPOR)}."
        )
    crs_tujuan = _periksa_crs(crs_tujuan, "CRS tujuan")

    masuk, keluar = Path(path_geojson), Path(path_keluar)
    _tolak_jika_sama(masuk, keluar)

    gdf = _baca(masuk, None)
    if len(gdf) == 0:
        raise ValueError("File tidak berisi fitur.")

    # Masukan G5 adalah data internal: harus EPSG:4326.
    from pyproj import CRS

    if gdf.crs is None:
        gdf = gdf.set_crs(CRS_PENYIMPANAN)
    elif not CRS(CRS_PENYIMPANAN).equals(gdf.crs, ignore_axis_order=True):
        raise ValueError(
            f"Ekspor menerima data {CRS_PENYIMPANAN}, tetapi file ini memakai "
            f"{gdf.crs.to_string()}."
        )

    catatan: list[str] = []
    kolom = gdf.geometry.name

    if format == "shapefile":
        jenis = {t.replace("Multi", "") for t in gdf.geom_type.dropna().unique()}
        if "GeometryCollection" in jenis or len(jenis) > 1:
            raise ValueError(
                "Shapefile hanya mendukung satu jenis geometri, tetapi data memuat: "
                + ", ".join(sorted(gdf.geom_type.dropna().unique()))
                + ". Pilih GeoPackage atau GeoJSON."
            )
        panjang = [
            str(c) for c in gdf.columns
            if c != kolom and len(str(c)) > _BATAS_NAMA_KOLOM_SHAPEFILE
        ]
        if panjang:
            catatan.append(
                f"Nama kolom dipotong menjadi {_BATAS_NAMA_KOLOM_SHAPEFILE} karakter "
                f"pada Shapefile: {', '.join(panjang)}."
            )

    transformasi = _info_transformasi(CRS_PENYIMPANAN, crs_tujuan)
    if crs_tujuan != CRS_PENYIMPANAN:
        gdf = gdf.to_crs(crs_tujuan)

    keluar.parent.mkdir(parents=True, exist_ok=True)
    opsi = {"driver": FORMAT_EKSPOR[format], "engine": "pyogrio"}
    if format == "gpkg":
        opsi["layer"] = layer or keluar.stem
    gdf.to_file(keluar, **opsi)

    return RingkasanEkspor(
        path_keluar=str(keluar),
        format=format,
        crs_asal=CRS_PENYIMPANAN,
        crs_tujuan=crs_tujuan,
        transformasi=transformasi,
        jumlah_fitur=len(gdf),
        catatan=catatan,
    )
