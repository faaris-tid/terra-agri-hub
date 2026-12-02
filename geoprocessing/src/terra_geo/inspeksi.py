"""G1: inspeksi dan validasi file geospasial sebelum diimpor.

Aturan utama (spesifikasi, aturan kualitas 1): CRS tidak ditebak.
Bila CRS tidak bisa dipastikan, hasilnya ``perlu_konfirmasi`` dan pengguna
yang memutuskan. Fungsi di sini hanya membaca file, tidak mengubahnya.

Format yang ditangani: GeoJSON, Shapefile (.shp + .prj), GeoPackage,
KML/KMZ, dan GeoTIFF. Pembacaan GeoTIFF membutuhkan ``rasterio``;
pembacaan .prj yang tidak memuat kode EPSG membutuhkan ``pyproj``.
"""

from __future__ import annotations

import json
import re
import sqlite3
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Iterator

OK = "ok"
PERLU_KONFIRMASI = "perlu_konfirmasi"
DITOLAK = "ditolak"

_POLA_EPSG = re.compile(r"EPSG:{1,2}(\d{4,6})", re.IGNORECASE)
# Kode EPSG milik CRS tingkat atas selalu berada di akhir WKT: AUTHORITY[...]
# pada WKT1, atau ID[...] pada WKT2. Pola ini sengaja hanya cocok di akhir
# teks agar kode milik elemen di dalamnya (misalnya satuan "metre", EPSG:9001)
# tidak salah terbaca sebagai CRS.
_POLA_KODE_AKHIR = re.compile(
    r'(?:AUTHORITY\["EPSG","(\d+)"\]|ID\["EPSG",(\d+)\])\]\s*$', re.IGNORECASE
)
_POLA_KODE_EPSG = re.compile(r"^EPSG:\d{4,6}$")


class DependensiHilang(RuntimeError):
    """Pustaka opsional yang dibutuhkan belum terpasang."""


@dataclass
class HasilInspeksi:
    path: str
    jenis: str  # "vektor" | "raster" | "tidak_dikenal"
    format: str
    status: str  # OK | PERLU_KONFIRMASI | DITOLAK
    crs: str | None = None  # contoh: "EPSG:32749"
    crs_wkt: str | None = None
    masalah: list[str] = field(default_factory=list)


# --------------------------------------------------------------------------
# Titik masuk
# --------------------------------------------------------------------------

def inspeksi_file(path: str | Path) -> HasilInspeksi:
    """Periksa satu file dan laporkan CRS serta masalahnya."""
    p = Path(path)
    if not p.exists():
        return HasilInspeksi(str(p), "tidak_dikenal", "?", DITOLAK,
                             masalah=["File tidak ditemukan."])

    ekstensi = p.suffix.lower()
    if ekstensi in {".geojson", ".json"}:
        return _inspeksi_geojson(p)
    if ekstensi == ".shp":
        return _inspeksi_shapefile(p)
    if ekstensi == ".gpkg":
        return _inspeksi_gpkg(p)
    if ekstensi in {".kml", ".kmz"}:
        return HasilInspeksi(
            str(p), "vektor", ekstensi.lstrip(".").upper(), OK,
            crs="EPSG:4326",
            masalah=["KML/KMZ selalu memakai WGS84 (EPSG:4326) menurut standarnya."],
        )
    if ekstensi in {".tif", ".tiff"}:
        return _inspeksi_geotiff(p)

    return HasilInspeksi(str(p), "tidak_dikenal", ekstensi.lstrip(".") or "?", DITOLAK,
                         masalah=[f"Format '{ekstensi}' belum didukung."])


def terapkan_konfirmasi(hasil: HasilInspeksi, crs: str) -> HasilInspeksi:
    """Hasil inspeksi setelah pengguna mengonfirmasi CRS (misalnya 'EPSG:32749').

    Hanya hasil ``perlu_konfirmasi`` yang boleh dikonfirmasi; file yang
    ditolak tetap ditolak.
    """
    if hasil.status == DITOLAK:
        raise ValueError("File yang ditolak tidak bisa dikonfirmasi.")
    if not _POLA_KODE_EPSG.match(crs):
        raise ValueError(f"Format CRS tidak valid: {crs!r}. Gunakan 'EPSG:<kode>'.")
    return replace(
        hasil,
        status=OK,
        crs=crs,
        masalah=[*hasil.masalah, f"CRS dikonfirmasi pengguna: {crs}."],
    )


# --------------------------------------------------------------------------
# Utilitas
# --------------------------------------------------------------------------

def _epsg_dari_teks(teks: str | None) -> str | None:
    """Ambil 'EPSG:nnnn' dari nama CRS gaya GeoJSON/OGC, bila ada."""
    if not teks:
        return None
    if re.search(r"CRS84", teks, re.IGNORECASE):
        return "EPSG:4326"  # urutan lon/lat
    cocok = _POLA_EPSG.search(teks)
    return f"EPSG:{cocok.group(1)}" if cocok else None


def _epsg_dari_wkt(wkt: str) -> tuple[str | None, str | None]:
    """Kembalikan (crs, catatan).

    Urutan: (1) kode EPSG yang tertulis eksplisit di akhir WKT, (2) pencocokan
    definisi dengan database EPSG lewat pyproj (untuk .prj gaya Esri yang
    tidak memuat kode). Bila keduanya gagal, hasilnya kosong dan pengguna
    diminta mengonfirmasi.
    """
    eksplisit = _POLA_KODE_AKHIR.search(wkt.strip())
    if eksplisit:
        return f"EPSG:{eksplisit.group(1) or eksplisit.group(2)}", None

    try:
        from pyproj import CRS
    except ImportError:
        return None, "pyproj tidak terpasang, kode EPSG tidak bisa dicocokkan dari .prj."

    try:
        kode = CRS.from_wkt(wkt).to_epsg(min_confidence=70)
    except Exception as e:  # WKT rusak
        return None, f"Isi .prj tidak bisa dibaca ({e})."
    if kode is None:
        return None, "CRS di .prj tidak cocok dengan kode EPSG mana pun."
    return f"EPSG:{kode}", None


def _posisi(coords) -> Iterator[list]:
    """Telusuri semua posisi [x, y, ...] dari koordinat GeoJSON bersarang."""
    if not coords:
        return
    if isinstance(coords[0], (int, float)):
        yield coords
        return
    for bagian in coords:
        yield from _posisi(bagian)


def _semua_posisi(obj) -> Iterator[list]:
    if not isinstance(obj, dict):
        return
    tipe = obj.get("type")
    if tipe == "FeatureCollection":
        for f in obj.get("features") or []:
            yield from _semua_posisi(f)
    elif tipe == "Feature":
        yield from _semua_posisi(obj.get("geometry"))
    elif tipe == "GeometryCollection":
        for g in obj.get("geometries") or []:
            yield from _semua_posisi(g)
    elif "coordinates" in obj:
        yield from _posisi(obj["coordinates"])


# --------------------------------------------------------------------------
# GeoJSON
# --------------------------------------------------------------------------

def _inspeksi_geojson(p: Path) -> HasilInspeksi:
    h = HasilInspeksi(str(p), "vektor", "GeoJSON", OK)
    try:
        obj = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as e:
        h.status = DITOLAK
        h.masalah.append(f"Bukan GeoJSON yang valid ({e}).")
        return h

    posisi = list(_semua_posisi(obj))
    if not posisi:
        h.status = DITOLAK
        h.masalah.append("Tidak ada geometri di dalam file.")
        return h

    # Deklarasi CRS gaya lama (GeoJSON 2008), masih sering dijumpai.
    deklarasi = None
    if isinstance(obj, dict) and isinstance(obj.get("crs"), dict):
        nama = (obj["crs"].get("properties") or {}).get("name")
        deklarasi = _epsg_dari_teks(nama)
        if deklarasi is None:
            h.status = PERLU_KONFIRMASI
            h.masalah.append(f"CRS dideklarasikan ({nama!r}) tetapi tidak dikenali.")
            return h

    if deklarasi and deklarasi != "EPSG:4326":
        h.crs = deklarasi
        h.masalah.append(f"CRS dideklarasikan di dalam file: {deklarasi}.")
        return h

    # Tanpa deklarasi atau EPSG:4326: koordinat harus berupa derajat.
    di_luar = any(abs(x[0]) > 180 or abs(x[1]) > 90 for x in posisi)
    if di_luar:
        h.status = PERLU_KONFIRMASI
        h.masalah.append(
            "Koordinat di luar rentang derajat, kemungkinan CRS terproyeksi "
            "(misalnya UTM) yang tidak dideklarasikan."
        )
        return h

    h.crs = "EPSG:4326"
    if deklarasi is None:
        h.masalah.append(
            "CRS tidak dideklarasikan, memakai EPSG:4326 sesuai standar GeoJSON (RFC 7946)."
        )
    return h


# --------------------------------------------------------------------------
# Shapefile
# --------------------------------------------------------------------------

def _inspeksi_shapefile(p: Path) -> HasilInspeksi:
    h = HasilInspeksi(str(p), "vektor", "Shapefile", OK)

    hilang = [e for e in (".shx", ".dbf") if not p.with_suffix(e).exists()]
    if hilang:
        h.status = DITOLAK
        h.masalah.append(f"File pendamping hilang: {', '.join(hilang)}.")
        return h

    prj = p.with_suffix(".prj")
    if not prj.exists():
        h.status = PERLU_KONFIRMASI
        h.masalah.append("File .prj tidak ada, CRS tidak diketahui.")
        return h

    wkt = prj.read_text(encoding="utf-8", errors="replace").strip()
    h.crs_wkt = wkt
    crs, catatan = _epsg_dari_wkt(wkt)
    if crs is None:
        h.status = PERLU_KONFIRMASI
        h.masalah.append(catatan or "CRS tidak bisa dipastikan dari .prj.")
        return h

    h.crs = crs
    return h


# --------------------------------------------------------------------------
# GeoPackage
# --------------------------------------------------------------------------

def _inspeksi_gpkg(p: Path) -> HasilInspeksi:
    h = HasilInspeksi(str(p), "vektor", "GeoPackage", OK)
    try:
        koneksi = sqlite3.connect(f"file:{p.as_posix()}?mode=ro", uri=True)
    except sqlite3.Error as e:
        h.status = DITOLAK
        h.masalah.append(f"GeoPackage tidak bisa dibuka ({e}).")
        return h

    try:
        baris = koneksi.execute(
            """
            SELECT g.table_name, g.srs_id, s.organization, s.organization_coordsys_id
            FROM gpkg_geometry_columns g
            LEFT JOIN gpkg_spatial_ref_sys s ON s.srs_id = g.srs_id
            """
        ).fetchall()
    except sqlite3.Error as e:
        h.status = DITOLAK
        h.masalah.append(f"Bukan GeoPackage vektor yang valid ({e}).")
        return h
    finally:
        koneksi.close()

    if not baris:
        h.status = DITOLAK
        h.masalah.append("Tidak ada layer vektor di dalam GeoPackage.")
        return h

    ditemukan: set[str] = set()
    for tabel, srs_id, organisasi, kode in baris:
        if srs_id is None or srs_id <= 0:
            h.status = PERLU_KONFIRMASI
            h.masalah.append(f"Layer '{tabel}' tidak punya CRS yang terdefinisi.")
        elif (organisasi or "").upper() == "EPSG" and kode:
            ditemukan.add(f"EPSG:{kode}")
        else:
            h.status = PERLU_KONFIRMASI
            h.masalah.append(f"Layer '{tabel}' memakai CRS kustom (srs_id={srs_id}).")

    if len(ditemukan) > 1:
        h.status = PERLU_KONFIRMASI
        h.masalah.append(f"Layer memakai CRS berbeda-beda: {', '.join(sorted(ditemukan))}.")
    elif len(ditemukan) == 1 and h.status == OK:
        h.crs = next(iter(ditemukan))

    return h


# --------------------------------------------------------------------------
# GeoTIFF
# --------------------------------------------------------------------------

def _inspeksi_geotiff(p: Path) -> HasilInspeksi:
    try:
        import rasterio
    except ImportError as e:
        raise DependensiHilang("Membaca GeoTIFF membutuhkan 'rasterio'.") from e

    h = HasilInspeksi(str(p), "raster", "GeoTIFF", OK)
    try:
        with rasterio.open(p) as ds:
            crs = ds.crs
            tanpa_georef = ds.transform.is_identity
            h.masalah.append(f"{ds.count} band, {ds.width}x{ds.height} piksel.")
    except Exception as e:  # rasterio.errors.RasterioIOError dan sejenisnya
        h.status = DITOLAK
        h.masalah.append(f"GeoTIFF tidak bisa dibuka ({e}).")
        return h

    if tanpa_georef and crs is None:
        h.status = DITOLAK
        h.masalah.append("Raster tidak punya georeferensi (bukan GeoTIFF yang valid).")
        return h

    if crs is None:
        h.status = PERLU_KONFIRMASI
        h.masalah.append("GeoTIFF tidak membawa CRS.")
        return h

    h.crs_wkt = crs.to_wkt()
    kode = crs.to_epsg()
    if kode is None:
        h.status = PERLU_KONFIRMASI
        h.masalah.append("CRS di GeoTIFF tidak cocok dengan kode EPSG mana pun.")
        return h

    h.crs = f"EPSG:{kode}"
    return h
