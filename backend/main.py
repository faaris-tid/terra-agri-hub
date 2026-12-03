from __future__ import annotations

from dataclasses import asdict
from pathlib import Path
import shutil
import sys
import uuid
from typing import Literal
from app.main import app  # noqa: F401

# Sambungkan path ke folder geoprocessing/src agar paket terra_geo bisa diimpor
ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR / "geoprocessing" / "src"))

from fastapi import BackgroundTasks, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from terra_geo.cog import buat_cog
from terra_geo.inspeksi import inspeksi_file, terapkan_konfirmasi
from terra_geo.measure import luas_geodesik, panjang_geodesik
from terra_geo.vector import ekspor_vektor, reproyeksi_vektor

app = FastAPI(title="Terra Agri Hub API")

# Izinkan akses dari frontend (localhost:5173) serta HTTP Range Requests untuk COG
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*", "Range"],
    expose_headers=["Accept-Ranges", "Content-Range", "Content-Length", "X-Catatan-Ekspor"],
)

WORKSPACE_DIR = Path(__file__).resolve().parent / "storage"
WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/files", StaticFiles(directory=str(WORKSPACE_DIR)), name="files")

COG_JOBS: dict[str, dict] = {}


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


class UkurRequest(BaseModel):
    geometri: dict


class EksporRequest(BaseModel):
    file_id: str
    format: Literal["geojson", "shapefile", "gpkg"]
    crs_tujuan: str


def _ambil_file_sumber(file_id: str) -> Path:
    folder = WORKSPACE_DIR / file_id
    if not folder.exists():
        raise HTTPException(status_code=404, detail="file_id tidak ditemukan.")
    kandidat = [f for f in folder.iterdir() if f.is_file() and not f.name.startswith("out_")]
    if not kandidat:
        raise HTTPException(status_code=404, detail="File sumber tidak ditemukan.")
    return kandidat[0]


@app.get("/")
def cek_server():
    return {"status": "ok", "layanan": "Terra Agri Hub Geoprocessing API"}


# G1: Inspeksi file
@app.post("/api/geo/inspeksi")
async def api_inspeksi(file: UploadFile = File(...)):
    file_id = str(uuid.uuid4())
    folder = WORKSPACE_DIR / file_id
    folder.mkdir(parents=True, exist_ok=True)

    tujuan = folder / (file.filename or "upload.bin")
    with tujuan.open("wb") as buf:
        shutil.copyfileobj(file.file, buf)

    hasil = inspeksi_file(tujuan)
    return {"file_id": file_id, **asdict(hasil)}


# G1: Konfirmasi CRS
@app.post("/api/geo/konfirmasi-crs")
def api_konfirmasi_crs(req: KonfirmasiCRSRequest):
    sumber = _ambil_file_sumber(req.file_id)
    try:
        hasil = terapkan_konfirmasi(inspeksi_file(sumber), req.crs)
        return {"file_id": req.file_id, **asdict(hasil)}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# G2: Reproyeksi vektor ke EPSG:4326
@app.post("/api/geo/impor-vektor")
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


# G3: Ortho / DSM ke COG (Background Task)
def _proses_cog_bg(job_id: str, sumber: Path, req: ImporRasterRequest):
    COG_JOBS[job_id]["status"] = "berjalan"
    keluar = sumber.parent / f"out_{req.jenis}_cog.tif"
    try:
        meta = buat_cog(
            sumber,
            jenis=req.jenis,
            crs_sumber=req.crs_sumber,
            path_keluar=keluar,
            crs_tujuan=req.crs_tujuan,
        )
        COG_JOBS[job_id]["status"] = "selesai"
        COG_JOBS[job_id]["metadata"] = asdict(meta)
        COG_JOBS[job_id]["cog_url"] = f"/files/{req.file_id}/{keluar.name}"
    except Exception as exc:
        COG_JOBS[job_id]["status"] = "gagal"
        COG_JOBS[job_id]["error"] = str(exc)


@app.post("/api/geo/impor-raster")
def api_impor_raster(req: ImporRasterRequest, bg: BackgroundTasks):
    sumber = _ambil_file_sumber(req.file_id)
    job_id = str(uuid.uuid4())
    COG_JOBS[job_id] = {"job_id": job_id, "status": "antri", "metadata": None, "error": None}
    bg.add_task(_proses_cog_bg, job_id, sumber, req)
    return COG_JOBS[job_id]


@app.get("/api/geo/impor-raster/{job_id}")
def api_status_raster(job_id: str):
    if job_id not in COG_JOBS:
        raise HTTPException(status_code=404, detail="job_id tidak ditemukan.")
    return COG_JOBS[job_id]


# G4: Hitung luas / panjang geodesik
@app.post("/api/geo/ukur")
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
@app.post("/api/geo/ekspor")
def api_ekspor(req: EksporRequest):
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
