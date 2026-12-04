from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Literal
import math
import os

try:
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.shutil import copy as rio_copy
    from rasterio.vrt import WarpedVRT
    from rasterio.crs import CRS
    import numpy as np
except ImportError as exc:
    rasterio = None  # type: ignore
    np = None  # type: ignore
    _IMPORT_ERROR = exc
else:
    _IMPORT_ERROR = None

from terra_geo.inspeksi import inspeksi_file


JenisRaster = Literal["ortho", "dsm"]


@dataclass(frozen=True)
class MetadataCOG:
    path_keluar: str
    jenis: JenisRaster
    crs_asli: str
    crs_keluar: str
    lebar: int
    tinggi: int
    jumlah_band: int
    jumlah_overview: int
    ukuran_sebelum_bytes: int
    ukuran_sesudah_bytes: int
    kompresi: str
    catatan: list[str]
    min_nilai: float | None = None
    max_nilai: float | None = None


def _cek_dependensi() -> None:
    if rasterio is None:
        raise RuntimeError(
            "Pustaka 'rasterio' belum terpasang. Pasang dengan: pip install rasterio"
        ) from _IMPORT_ERROR


def _normalisasi_epsg(crs_str: str) -> str:
    teks = crs_str.strip().upper()
    if not teks.startswith("EPSG:"):
        raise ValueError(f"Format CRS harus 'EPSG:<kode>', diterima: {crs_str!r}")
    kode = teks.split(":", 1)[1]
    if not kode.isdigit():
        raise ValueError(f"Kode EPSG tidak valid: {crs_str!r}")
    return f"EPSG:{int(kode)}"


def _pilih_kompresi_ortho(preferensi: str | None = None) -> tuple[str, dict[str, str]]:
    urutan = [preferensi.upper()] if preferensi else ["WEBP", "JPEG"]
    for kandidat in urutan:
        if kandidat == "WEBP":
            return "WEBP", {"COMPRESS": "WEBP", "QUALITY": "85"}
        if kandidat == "JPEG":
            return "JPEG", {
                "COMPRESS": "JPEG",
                "QUALITY": "85",
                "PHOTOMETRIC": "YCBCR",
            }
    raise ValueError(f"Kompresi ortho tidak didukung: {preferensi!r}")


def _pilih_kompresi_dsm(preferensi: str | None = None) -> tuple[str, dict[str, str]]:
    urutan = [preferensi.upper()] if preferensi else ["DEFLATE", "LERC"]
    for kandidat in urutan:
        if kandidat == "DEFLATE":
            return "DEFLATE", {"COMPRESS": "DEFLATE", "PREDICTOR": "2"}
        if kandidat == "LERC":
            return "LERC", {"COMPRESS": "LERC", "MAX_Z_ERROR": "0"}
    raise ValueError(f"Kompresi DSM tidak didukung: {preferensi!r}")


def _hitung_jumlah_overview(lebar: int, tinggi: int, blocksize: int = 512) -> int:
    dimensi_maks = max(lebar, tinggi)
    if dimensi_maks <= blocksize:
        return 0
    return max(1, math.ceil(math.log2(dimensi_maks / blocksize)))


def _hitung_minmax_band1(dst: "rasterio.DatasetReader") -> tuple[float | None, float | None]:
    try:
        # Baca thumbnail maksimal 1024x1024 dari overview/raster agar instan
        skala = max(1, max(dst.width, dst.height) // 1024)
        out_h = max(1, dst.height // skala)
        out_w = max(1, dst.width // skala)
        data = dst.read(1, out_shape=(out_h, out_w), masked=True)
        if np is not None:
            valid = data.compressed() if hasattr(data, "compressed") else data[np.isfinite(data)]
            valid = valid[np.isfinite(valid)]
            if valid.size > 0:
                return float(np.min(valid)), float(np.max(valid))
    except Exception:
        pass
    return None, None


def buat_cog(
    path_geotiff: str | Path,
    jenis: JenisRaster,
    crs_sumber: str,
    path_keluar: str | Path,
    *,
    crs_tujuan: str | None = None,
    kompresi: str | None = None,
    izinkan_timpa_crs: bool = False,
) -> MetadataCOG:
    """Mengonversi GeoTIFF (ortho atau dsm) menjadi Cloud Optimized GeoTIFF (COG) secara multi-thread."""
    _cek_dependensi()

    if jenis not in ("ortho", "dsm"):
        raise ValueError(f"Jenis raster harus 'ortho' atau 'dsm', diterima: {jenis!r}")

    sumber = Path(path_geotiff)
    keluar = Path(path_keluar)

    if not sumber.exists():
        raise FileNotFoundError(f"File masukan tidak ditemukan: {sumber}")
    if sumber.resolve() == keluar.resolve():
        raise ValueError("File keluaran tidak boleh sama dengan file masukan.")

    crs_sumber_norm = _normalisasi_epsg(crs_sumber)
    crs_tujuan_norm = _normalisasi_epsg(crs_tujuan) if crs_tujuan else crs_sumber_norm

    hasil_g1 = inspeksi_file(sumber)
    if hasil_g1.status == "ditolak" or hasil_g1.jenis != "raster":
        alasan = "; ".join(hasil_g1.masalah) or "File bukan raster yang valid."
        raise ValueError(f"File raster ditolak pada inspeksi G1: {alasan}")

    if hasil_g1.crs and hasil_g1.crs.upper() != crs_sumber_norm and not izinkan_timpa_crs:
        raise ValueError(
            f"CRS file ({hasil_g1.crs}) berbeda dari crs_sumber ({crs_sumber_norm}). "
            "Gunakan izinkan_timpa_crs=True bila ingin menimpa."
        )

    catatan: list[str] = []
    if jenis == "ortho":
        nama_kompresi, opsi_kompresi = _pilih_kompresi_ortho(kompresi)
    else:
        nama_kompresi, opsi_kompresi = _pilih_kompresi_dsm(kompresi)

    keluar.parent.mkdir(parents=True, exist_ok=True)
    ukuran_sebelum = sumber.stat().st_size
    jml_thread = os.environ.get("GDAL_NUM_THREADS", "ALL_CPUS")

    gdal_env_opts = {
        "GDAL_NUM_THREADS": jml_thread,
        "GDAL_CACHEMAX": 1024 * 1024 * 1024,
        "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
        "BIGTIFF_OVERVIEW": "IF_SAFER",
    }

    with rasterio.Env(**gdal_env_opts):
        with rasterio.open(sumber) as src:
            crs_efektif_sumber = src.crs or CRS.from_string(crs_sumber_norm)
            if izinkan_timpa_crs or src.crs is None:
                crs_efektif_sumber = CRS.from_string(crs_sumber_norm)

            target_crs_obj = CRS.from_string(crs_tujuan_norm)
            perlu_reproyeksi = crs_efektif_sumber != target_crs_obj

            if jenis == "ortho" and src.count == 4 and nama_kompresi == "JPEG":
                catatan.append(
                    "Band ke-4 (alpha) terdeteksi; JPEG tidak mendukung alpha sehingga dikonversi ke 3 band RGB dengan nodata."
                )

            profil_cog: dict[str, str | int | bool] = {
                "driver": "COG",
                "BLOCKSIZE": 512,
                "NUM_THREADS": jml_thread,
                "OVERVIEW_RESAMPLING": "AVERAGE",
                "RESAMPLING": "BILINEAR" if jenis == "ortho" else "NEAREST",
                "BIGTIFF": "IF_SAFER",
                **opsi_kompresi,
            }

            if perlu_reproyeksi or src.crs is None:
                with WarpedVRT(
                    src,
                    src_crs=crs_efektif_sumber,
                    crs=target_crs_obj,
                    resampling=Resampling.bilinear if jenis == "ortho" else Resampling.nearest,
                    warp_extras={"NUM_THREADS": jml_thread},
                ) as vrt:
                    rio_copy(vrt, keluar, **profil_cog)
                    catatan.append(f"Direproyeksikan dari {crs_sumber_norm} ke {crs_tujuan_norm}.")
            else:
                rio_copy(src, keluar, **profil_cog)

        with rasterio.open(keluar) as dst:
            lebar = dst.width
            tinggi = dst.height
            jumlah_band = dst.count
            jumlah_overview = (
                len(dst.overviews(1))
                if dst.count >= 1
                else _hitung_jumlah_overview(lebar, tinggi)
            )
            min_val, max_val = _hitung_minmax_band1(dst) if jenis == "dsm" else (None, None)

    ukuran_sesudah = keluar.stat().st_size

    return MetadataCOG(
        path_keluar=str(keluar),
        jenis=jenis,
        crs_asli=crs_sumber_norm,
        crs_keluar=crs_tujuan_norm,
        lebar=lebar,
        tinggi=tinggi,
        jumlah_band=jumlah_band,
        jumlah_overview=jumlah_overview,
        ukuran_sebelum_bytes=ukuran_sebelum,
        ukuran_sesudah_bytes=ukuran_sesudah,
        kompresi=nama_kompresi,
        catatan=catatan,
        min_nilai=min_val,
        max_nilai=max_val,
    )
