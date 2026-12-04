from __future__ import annotations

import asyncio
from concurrent.futures import ProcessPoolExecutor
import os
import sys
from pathlib import Path
import subprocess

def _isolasi_proj_gdal() -> None:
    proj_dir = None
    try:
        import pyproj.datadir
        candidate = Path(pyproj.datadir.get_data_dir())
        if (candidate / "proj.db").exists():
            proj_dir = str(candidate)
    except Exception:
        pass

    if not proj_dir:
        for base in (Path(sys.prefix), Path.home() / "AppData" / "Roaming" / "Python" / f"Python{sys.version_info.major}{sys.version_info.minor}"):
            for p in (
                base / "Lib" / "site-packages" / "pyproj" / "proj_dir" / "share" / "proj",
                base / "site-packages" / "pyproj" / "proj_dir" / "share" / "proj",
                base / "Lib" / "site-packages" / "rasterio" / "proj_data",
                base / "site-packages" / "rasterio" / "proj_data",
            ):
                if (p / "proj.db").exists():
                    proj_dir = str(p)
                    break
            if proj_dir:
                break

    if proj_dir:
        os.environ["PROJ_LIB"] = proj_dir
        os.environ["PROJ_DATA"] = proj_dir
        try:
            import pyproj.datadir
            pyproj.datadir.set_data_dir(proj_dir)
        except Exception:
            pass
        try:
            from osgeo import osr, gdal
            osr.SetPROJSearchPaths([proj_dir])
            gdal.SetConfigOption("PROJ_LIB", proj_dir)
            gdal.SetConfigOption("PROJ_DATA", proj_dir)
        except Exception:
            pass

    try:
        import rasterio
        gdal_dir = Path(rasterio.__file__).resolve().parent / "gdal_data"
        if gdal_dir.exists():
            os.environ["GDAL_DATA"] = str(gdal_dir)
            from osgeo import gdal
            gdal.SetConfigOption("GDAL_DATA", str(gdal_dir))
    except Exception:
        pass

_isolasi_proj_gdal()

from dataclasses import asdict
import shutil
import uuid
from typing import Annotated, Literal

# Sambungkan path ke folder geoprocessing/src agar paket terra_geo bisa diimpor
ROOT_DIR = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT_DIR / "geoprocessing" / "src"))

from fastapi import APIRouter, BackgroundTasks, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

from terra_geo.cog import buat_cog
from terra_geo.inspeksi import inspeksi_file, terapkan_konfirmasi
from terra_geo.measure import luas_geodesik, panjang_geodesik
from terra_geo.vector import ekspor_vektor, reproyeksi_vektor

router = APIRouter(prefix="/api/geo", tags=["Geoprocessing"])

WORKSPACE_DIR = Path(__file__).resolve().parent.parent / "storage"
WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)

COG_JOBS: dict[str, dict] = {}
EKSTENSI_UTAMA = {".shp", ".gpkg", ".geojson", ".json", ".kml", ".kmz", ".tif", ".tiff"}

# Worker proses terpisah khusus konversi COG agar tidak memblokir request SHP / API lain
_COG_EXECUTOR = ProcessPoolExecutor(max_workers=1)


class KonfirmasiCRSRequest(BaseModel):
    file_id: str
    crs: str


class ImporVektorRequest(BaseModel):
    file_id: str
    crs_sumber: str
    layer: str | None = None


class ImporRasterRequest(BaseModel):
    file_id: str
    jenis: Literal["ortho", "dsm"]
    crs_sumber: str
    crs_tujuan: str | None = "EPSG:3857"
    blok_id: int | None = None
    tanggal_terbang: str | None = None
    akurasi: str | None = None


class UkurRequest(BaseModel):
    geometri: dict


class EksporRequest(BaseModel):
    file_id: str
    format: Literal["geojson", "shapefile", "gpkg"]
    crs_tujuan: str


def _nama_aman(nama: str | None) -> str:
    return Path((nama or "upload.bin").replace("\\", "/")).name or "upload.bin"


def _ambil_file_sumber(file_id: str) -> Path:
    try:
        uuid.UUID(file_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="file_id tidak valid.")
    folder = WORKSPACE_DIR / file_id
    if not folder.exists():
        raise HTTPException(status_code=404, detail="file_id tidak ditemukan.")
    kandidat = [
        f for f in folder.iterdir()
        if f.is_file() and not f.name.startswith("out_") and f.suffix.lower() in EKSTENSI_UTAMA
    ]
    if not kandidat:
        raise HTTPException(status_code=404, detail="File sumber tidak ditemukan.")
    return kandidat[0]


class InspeksiLokalRequest(BaseModel):
    path_lokal: str


# G1: Inspeksi file (mendukung multi-berkas Shapefile: .shp + .shx + .dbf + .prj)
@router.post("/inspeksi")
async def api_inspeksi(
    file: Annotated[UploadFile, File(...)],
    files: Annotated[list[UploadFile], File()] = [],
):
    file_id = str(uuid.uuid4())
    folder = WORKSPACE_DIR / file_id
    folder.mkdir(parents=True, exist_ok=True)
    utama = folder / _nama_aman(file.filename)
    for up, tujuan in [(file, utama), *[(f, folder / _nama_aman(f.filename)) for f in files]]:
        with tujuan.open("wb") as buf:
            shutil.copyfileobj(up.file, buf)
    hasil = inspeksi_file(utama)
    return {"file_id": file_id, **asdict(hasil)}


# G1: Inspeksi langsung dari path disk lokal (tanpa upload HTTP untuk file > 1 GB)
@router.post("/inspeksi-lokal")
def api_inspeksi_lokal(req: InspeksiLokalRequest):
    sumber_asli = Path(req.path_lokal.strip().strip('"'))
    if not sumber_asli.exists() or not sumber_asli.is_file():
        raise HTTPException(status_code=404, detail=f"File tidak ditemukan: {sumber_asli}")
    if sumber_asli.suffix.lower() not in EKSTENSI_UTAMA:
        raise HTTPException(status_code=400, detail=f"Ekstensi tidak didukung: {sumber_asli.suffix}")

    file_id = str(uuid.uuid4())
    folder = WORKSPACE_DIR / file_id
    folder.mkdir(parents=True, exist_ok=True)
    tujuan = folder / _nama_aman(sumber_asli.name)

    # Buat hardlink / symlink agar instan (0 detik, tanpa menyalin gigabyte data)
    try:
        os.link(sumber_asli, tujuan)
    except OSError:
        try:
            os.symlink(sumber_asli, tujuan)
        except OSError:
            shutil.copy2(sumber_asli, tujuan)

    # Jika Shapefile lokal, tautkan juga berkas pendamping (.shx, .dbf, .prj, .cpg, .qpj)
    if sumber_asli.suffix.lower() == ".shp":
        for ext in (".shx", ".dbf", ".prj", ".cpg", ".qpj"):
            pendamping = sumber_asli.with_suffix(ext)
            if pendamping.exists():
                tujuan_pendamping = folder / pendamping.name
                try:
                    os.link(pendamping, tujuan_pendamping)
                except OSError:
                    shutil.copy2(pendamping, tujuan_pendamping)

    hasil = inspeksi_file(tujuan)
    return {"file_id": file_id, **asdict(hasil)}


# G1: Browser Folder
_SKRIP_DIALOG = """
import tkinter
from tkinter import filedialog

root = tkinter.Tk()
root.withdraw()
root.attributes("-topmost", True)
root.update()
path = filedialog.askdirectory(
    parent=root, title="Pilih Folder Kerja Data Spasial", mustexist=True
)
root.destroy()
print(path or "")
"""


@router.post("/pilih-folder-dialog")
def api_pilih_folder_dialog():
    """Membuka dialog pemilih folder Windows di komputer yang menjalankan backend."""
    try:
        hasil = subprocess.run(
            [sys.executable, "-c", _SKRIP_DIALOG],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            env={**os.environ, "PYTHONIOENCODING": "utf-8"},
            timeout=300,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=408, detail="Dialog folder terlalu lama tidak dijawab.")
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"Gagal menjalankan dialog folder: {exc}")
    if hasil.returncode != 0:
        baris = (hasil.stderr or "").strip().splitlines()
        pesan = baris[-1] if baris else f"kode keluar {hasil.returncode}"
        raise HTTPException(status_code=500, detail=f"Dialog folder gagal: {pesan}")
    folder_terpilih = (hasil.stdout or "").strip()
    if not folder_terpilih:
        return {"cancelled": True, "path": None}
    return {"cancelled": False, "path": str(Path(folder_terpilih))}


@router.get("/browse-folder")
def api_browse_folder(path: str):
    target = Path(path.strip().strip('"'))
    if not target.exists() or not target.is_dir():
        raise HTTPException(status_code=404, detail=f"Folder tidak ditemukan: {target}")

    items: list[dict] = []
    try:
        entries = list(target.iterdir())
    except PermissionError:
        raise HTTPException(status_code=403, detail=f"Akses ditolak ke folder: {target}")
    except OSError as exc:
        raise HTTPException(status_code=400, detail=f"Folder tidak bisa dibaca: {exc}")

    for entry in entries:
        if entry.name.startswith(".") or entry.name.startswith("$"):
            continue
        try:
            is_dir = entry.is_dir()
            ext = "" if is_dir else entry.suffix.lower()
            if not is_dir and (ext not in EKSTENSI_UTAMA or not entry.is_file()):
                continue
            size_b = 0 if is_dir else entry.stat().st_size
        except OSError:
            continue
        items.append({
            "name": entry.name,
            "path": str(entry),
            "is_dir": is_dir,
            "ext": ext,
            "size_bytes": size_b,
        })
    items.sort(key=lambda i: (not i["is_dir"], i["name"].lower()))

    parent_path = str(target.parent) if target.parent != target else None
    return {
        "current_path": str(target),
        "parent_path": parent_path,
        "items": items,
    }


# G1: Konfirmasi CRS
@router.post("/konfirmasi-crs")
def api_konfirmasi_crs(req: KonfirmasiCRSRequest):
    sumber = _ambil_file_sumber(req.file_id)
    try:
        hasil = terapkan_konfirmasi(inspeksi_file(sumber), req.crs)
        return {"file_id": req.file_id, **asdict(hasil)}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# Pencarian kode EPSG bebas dari database PROJ
@router.get("/crs/{kode}")
def api_crs(kode: int):
    from pyproj import CRS
    from pyproj.exceptions import CRSError

    try:
        crs = CRS.from_epsg(kode)
    except CRSError:
        raise HTTPException(status_code=404, detail=f"EPSG:{kode} tidak dikenal oleh PROJ.")
    proj4 = crs.to_proj4()
    if not proj4:
        raise HTTPException(status_code=422, detail=f"EPSG:{kode} tidak bisa dinyatakan sebagai definisi proj4.")
    if not crs.is_geographic and not (crs.axis_info and crs.axis_info[0].unit_name in ("metre", "meter")):
        raise HTTPException(status_code=422, detail=f"EPSG:{kode} memakai satuan selain meter, belum didukung.")
    return {
        "code": f"EPSG:{kode}",
        "name": crs.name,
        "proj4": proj4,
        "unit": "degrees" if crs.is_geographic else "m",
        "is_geographic": crs.is_geographic,
    }


# G2: Reproyeksi vektor ke EPSG:4326
@router.post("/impor-vektor")
def api_impor_vektor(req: ImporVektorRequest):
    sumber = _ambil_file_sumber(req.file_id)
    keluar = sumber.parent / "out_4326.geojson"
    try:
        ringkasan = reproyeksi_vektor(
            sumber,
            crs_sumber=req.crs_sumber,
            path_keluar=keluar,
            layer=req.layer,
        )
        return {
            "file_id": req.file_id,
            "ringkasan": asdict(ringkasan),
            "geojson": keluar.read_text(encoding="utf-8"),
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# G3: Ortho / DSM ke COG (Terisolasi di ProcessPoolExecutor agar tidak menghambat API SHP/Browser)
def _jalankan_cog_worker(
    sumber_str: str,
    keluar_str: str,
    jenis: Literal["ortho", "dsm"],
    crs_sumber: str,
    crs_tujuan: str | None,
) -> dict:
    # Sisakan 2 core CPU agar FastAPI & UI tetap responsif saat memproses raster > 1 GB
    jml_thread = str(max(1, (os.cpu_count() or 4) - 2))
    os.environ["GDAL_NUM_THREADS"] = jml_thread

    meta = buat_cog(
        Path(sumber_str),
        jenis=jenis,
        crs_sumber=crs_sumber,
        path_keluar=Path(keluar_str),
        crs_tujuan=crs_tujuan,
    )
    return asdict(meta)


async def _proses_cog_bg(job_id: str, sumber: Path, req: ImporRasterRequest):
    COG_JOBS[job_id]["status"] = "berjalan"
    keluar = sumber.parent / f"out_{req.jenis}_cog.tif"
    loop = asyncio.get_running_loop()
    try:
        meta_dict = await loop.run_in_executor(
            _COG_EXECUTOR,
            _jalankan_cog_worker,
            str(sumber),
            str(keluar),
            req.jenis,
            req.crs_sumber,
            req.crs_tujuan,
        )
        COG_JOBS[job_id]["status"] = "selesai"
        COG_JOBS[job_id]["metadata"] = meta_dict
        COG_JOBS[job_id]["cog_url"] = f"/files/{req.file_id}/{keluar.name}"
    except Exception as exc:
        COG_JOBS[job_id]["status"] = "gagal"
        COG_JOBS[job_id]["error"] = str(exc)


@router.post("/impor-raster")
def api_impor_raster(req: ImporRasterRequest, bg: BackgroundTasks):
    sumber = _ambil_file_sumber(req.file_id)
    job_id = str(uuid.uuid4())
    COG_JOBS[job_id] = {"job_id": job_id, "status": "antri", "metadata": None, "error": None}
    bg.add_task(_proses_cog_bg, job_id, sumber, req)
    return COG_JOBS[job_id]


@router.get("/impor-raster/{job_id}")
def api_status_raster(job_id: str):
    if job_id not in COG_JOBS:
        raise HTTPException(status_code=404, detail="job_id tidak ditemukan.")
    return COG_JOBS[job_id]


# G4: Hitung luas / panjang geodesik
@router.post("/ukur")
def api_ukur(req: UkurRequest):
    tipe = req.geometri.get("type", "")
    try:
        if tipe in ("Polygon", "MultiPolygon"):
            hasil = luas_geodesik(req.geometri)
            return {**asdict(hasil), "hektar": hasil.hektar}
        if tipe in ("LineString", "MultiLineString"):
            hasil = panjang_geodesik(req.geometri)
            return asdict(hasil)
        raise ValueError(f"Jenis geometri tidak didukung: {tipe!r}")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# G5: Ekspor vektor
@router.post("/ekspor")
def api_ekspor(req: EksporRequest):
    try:
        uuid.UUID(req.file_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="file_id tidak valid.")
    sumber_4326 = WORKSPACE_DIR / req.file_id / "out_4326.geojson"
    if not sumber_4326.exists():
        raise HTTPException(status_code=404, detail="Data vektor belum diimpor.")

    ext = {"geojson": "geojson", "shapefile": "zip", "gpkg": "gpkg"}[req.format]
    keluar = sumber_4326.parent / f"out_ekspor.{ext}"
    try:
        ringkasan = ekspor_vektor(
            sumber_4326,
            format=req.format,
            crs_tujuan=req.crs_tujuan,
            path_keluar=keluar,
        )
        return FileResponse(
            path=keluar,
            filename=keluar.name,
            headers={"X-Catatan-Ekspor": "; ".join(ringkasan.catatan)},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
