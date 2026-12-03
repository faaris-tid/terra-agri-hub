# Catatan: yang dibutuhkan frontend dari backend

Dibuat dari pembacaan repo `faaris-tid/terra-agri-hub` (main `6e7e920` dan PR #3 `74344d0`).
Kode di bawah belum dijalankan terhadap server nyata (pyproj/FastAPI tidak terpasang di lingkungan penyusun).

## 1. Dependensi dan env frontend

```bash
npm i react react-dom zustand axios
npm i -D tailwindcss @tailwindcss/vite @vitejs/plugin-react @types/react @types/react-dom
```

`frontend/.env`:

```
VITE_API_URL=http://localhost:8000/api   # harus berakhir dengan /api (konvensi PR #3)
VITE_ENFORCE_ROLES=false                 # true = Editor Tools hanya untuk admin dan manager
```

Frontend `main` sekarang masih Vite vanilla (tanpa React/Tailwind/zustand/axios). Entri aplikasi
perlu dipindah ke `main.tsx` + `WebGISPage.tsx` sebelum modul ini bisa dipakai.

## 2. Perubahan backend yang wajib (kontrak sudah dipakai frontend)

### 2.1 Inspeksi menerima banyak berkas (Shapefile)

`inspeksi_file` membaca SATU path dan Shapefile butuh `.shx`/`.dbf`/`.prj` di folder yang sama,
jadi dengan endpoint sekarang Shapefile selalu `ditolak`. Frontend mengirim berkas utama di
field `file` dan pendampingnya di `files` (backend lama mengabaikan `files`, jadi tetap kompatibel).

```python
EKSTENSI_UTAMA = {".shp", ".gpkg", ".geojson", ".json", ".kml", ".kmz", ".tif", ".tiff"}

def _nama_aman(nama: str | None) -> str:
    return Path((nama or "upload.bin").replace("\\", "/")).name or "upload.bin"

@app.post("/api/geo/inspeksi")
async def api_inspeksi(file: UploadFile = File(...), files: list[UploadFile] = File(default=[])):
    file_id = str(uuid.uuid4())
    folder = WORKSPACE_DIR / file_id
    folder.mkdir(parents=True, exist_ok=True)
    utama = folder / _nama_aman(file.filename)
    for up, tujuan in [(file, utama), *[(f, folder / _nama_aman(f.filename)) for f in files]]:
        with tujuan.open("wb") as buf:
            shutil.copyfileobj(up.file, buf)
    return {"file_id": file_id, **asdict(inspeksi_file(utama))}
```

`_ambil_file_sumber` sekarang memakai `kandidat[0]` dari isi folder, yang urutannya tidak
terjamin. Pada folder Shapefile ia bisa memilih `.dbf` alih-alih `.shp`. Perbaiki sekaligus
validasi `file_id` (mencegah path traversal lewat `file_id` seperti `../..`):

```python
def _ambil_file_sumber(file_id: str) -> Path:
    try:
        uuid.UUID(file_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="file_id tidak ditemukan.")
    folder = WORKSPACE_DIR / file_id
    if not folder.exists():
        raise HTTPException(status_code=404, detail="file_id tidak ditemukan.")
    kandidat = [f for f in folder.iterdir()
                if f.is_file() and not f.name.startswith("out_") and f.suffix.lower() in EKSTENSI_UTAMA]
    if not kandidat:
        raise HTTPException(status_code=404, detail="File sumber tidak ditemukan.")
    return kandidat[0]
```

ZIP tidak didukung (G1 tidak membuka arsip); frontend menolaknya dengan pesan jelas.

### 2.2 Pencarian kode EPSG bebas (BARU)

Data Frame CRS dan dialog konfirmasi CRS memanggil `GET /api/geo/crs/{kode}` untuk kode di luar
preset (3857, 4326, UTM 46-54). Sumbernya database PROJ yang sama dengan hitungan server.

```python
@app.get("/api/geo/crs/{kode}")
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
    return {"code": f"EPSG:{kode}", "name": crs.name, "proj4": proj4,
            "unit": "degrees" if crs.is_geographic else "m", "is_geographic": crs.is_geographic}
```

### 2.3 Dua aplikasi FastAPI harus jadi satu

`backend/main.py` (geoprocessing `/api/geo/*`, tanpa DB dan auth) dan `backend/app/main.py`
(auth dan hierarki `/api/*`, tanpa geoprocessing) adalah dua aplikasi terpisah. Frontend
memanggil keduanya lewat satu `VITE_API_URL`, jadi pasang router geo ke aplikasi `app` (satu
proses, satu port), atau beri reverse proxy yang menyatukan keduanya di `/api`. CORS di
`backend/main.py` hanya mengizinkan `localhost:5173` sedangkan `app/main.py` memakai `*` dengan
`allow_credentials=True`; samakan menjadi daftar origin eksplisit.

## 3. Belum ada di backend (frontend sudah dirancang tanpa memanggilnya)

| Kebutuhan | Dampak sekarang |
|---|---|
| `PUT/DELETE /api/blok/{id}` (PR #3 hanya `POST`) | Editor Tools (gambar/ubah batas blok) belum bisa menyimpan ke database |
| Penyimpanan metadata ortho (`blok_id`, `tanggal_terbang`, `akurasi`, tabel `layer_raster`) | Dikirim ke `/impor-raster` tetapi diabaikan; tertaut ke layer hanya selama sesi browser |
| Ekspor G5 untuk blok/estate dari database | `/geo/ekspor` hanya membaca `out_4326.geojson` milik `file_id` hasil impor |
| `import_log`, `blok_riwayat` | Jejak audit (spesifikasi bagian 7-8) belum tercatat |
| Hitung `luas_ha` di server saat blok disimpan | Sekarang diisi klien; K1 menetapkan hitungan server (G4) |

## 4. Keputusan di sisi frontend yang perlu Anda konfirmasi

- **Hierarki dan hak akses.** Anda sempat menyebut Tahap 3 tidak butuh hierarki kebun dan akses
  penuh untuk semua pengguna, sedangkan prompt terakhir memuat hierarki Estate/Divisi/Blok dan
  Editor Lock berbasis peran. Tipe dan store mendukung keduanya: hierarki dimuat bila login,
  `VITE_ENFORCE_ROLES=false` (bawaan) membuat semua pengguna boleh mengedit. Memilih estate
  TIDAK otomatis mengganti Data Frame CRS (PR #3 melakukannya); gunakan `applyEstateCrs()` bila
  diinginkan.
- **Peran:** backend memakai `admin | manager | surveyor`, spesifikasi menyebut `operator`.
  Aturan kunci saat aktif (hanya admin dan manager boleh mengedit) adalah asumsi saya.
- **`frontend.rar` (63 MB) ikut ter-commit di `main`.** Sebaiknya dihapus dari riwayat dan
  masuk `.gitignore`; ukuran itu membebani setiap clone.
