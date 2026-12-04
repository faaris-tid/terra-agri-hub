# Terra Agri Hub

Platform manajemen operasi dan pemetaan drone perkebunan terpadu dengan enam klaster: Geospasial (WebGIS, perencanaan misi, AI), Operasi dan Vendor, Perawatan dan Alert, Reporting, Aplikasi Mobile, serta Akun dan Administrasi.

Fokus saat ini: **Tahap 1, fondasi WebGIS** (klaster 1 dan dasar klaster 6).

Keadaan dokumen: 4 Desember 2026 (commit `7ad7d0c`).

## Status fitur

| Fitur | Status | Catatan |
|---|---|---|
| Peta, basemap (OSM, Esri Street, Esri Imagery) | Ada | |
| Data Frame CRS (3857, 4326, UTM 46-54 N/S, kode EPSG lain) | Ada | |
| Impor vektor dan GeoTIFF, konfirmasi CRS | Ada | G1, G2 |
| Ortho/DSM ke COG | Ada | G3, status job hilang bila server dimulai ulang |
| Pengukuran jarak dan luas | Ada | G4 |
| Ekspor GeoJSON, Shapefile, GeoPackage | Ada | G5, hanya untuk data hasil impor |
| Panel layer (urutan, opasitas, multi-pilih), simbologi, tabel atribut, query | Ada | Layer tidak tersimpan setelah halaman dimuat ulang |
| Browser folder (gaya ArcCatalog), muat file lokal, drag ke peta | Ada | Mengakses disk komputer yang menjalankan backend |
| Editor geometri (gambar, ubah, snapping, undo/redo) | Sebagian | Belum bisa disimpan ke database |
| Login dan peran | Sebagian | API register/login ada; `/api/auth/me` dan layar login belum ada |
| Estate, divisi, blok | Sebagian | API buat dan daftar; belum ada ubah/hapus |
| `blok_riwayat`, `import_log`, `layer_raster` | Belum | |
| Jalur zigzag (G6, tahap 1b) | Belum | |

"Ada" berarti kodenya tersedia di repositori, bukan berarti sudah lolos uji dengan data kebun nyata.

## Struktur repositori

| Folder | Isi |
|---|---|
| `frontend/` | React, TypeScript, Vite, Tailwind, zustand, OpenLayers, proj4. Modul utama di `src/modules/webgis/` |
| `backend/app/` | FastAPI: `main.py` (akun, hierarki), `geo_router.py` (`/api/geo/*`) |
| `geoprocessing/` | Paket Python `terra_geo` (G1-G5) beserta tes |
| `docs/` | Kontrak geoprocessing |

File lama yang tidak dipakai aplikasi saat ini: `backend/main.py` (aplikasi geoprocessing versi awal), `frontend/src/main.ts`, `frontend/geoApi.ts`, `frontend/public/webgis/index.html`, `setup-frontend.bat`, dan `pyproject.toml` di root.

## Menjalankan

Kebutuhan: Python 3.10+, Node.js, PostgreSQL dengan ekstensi PostGIS.

### Backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
pip install pyproj geopandas pyogrio shapely rasterio rio-cogeo
python -m uvicorn app.main:app --reload --port 8000
```

`requirements.txt` belum memuat seluruh pustaka geospasial, karena itu ada baris `pip install` kedua.

Buat `backend/.env`:

```
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/NAMA_DB
SECRET_KEY=ganti-dengan-nilai-acak-yang-panjang
```

Aktifkan PostGIS di database (`CREATE EXTENSION postgis;`). Tabel dibuat otomatis saat startup.

Jalankan `app.main:app`, **bukan** `main:app`.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

`vite.config.ts` meneruskan `/api` dan `/files` ke `http://127.0.0.1:8000`. Opsional di `frontend/.env`:

```
VITE_API_URL=http://localhost:8000/api
VITE_ENFORCE_ROLES=false
```

## Keamanan

Backend saat ini **hanya untuk komputer lokal atau jaringan tepercaya**:

- Tidak ada endpoint yang mewajibkan token.
- `browse-folder` dan `inspeksi-lokal` dapat membaca daftar folder dan file spasial dari disk server.
- `register` menerima peran apa pun, termasuk `admin`.
- `SECRET_KEY` punya nilai bawaan di kode; wajib diganti lewat `.env`.

## Dokumentasi

- [Spesifikasi WebGIS Tahap 1](spesifikasi_webgis_tahap_1.md)
- [Catatan keputusan perancangan](catatan_keputusan_perancangan.md)
- [Kontrak geoprocessing](docs/kontrak-geoprocessing.md)
- [Kontrak API backend dan frontend](CATATAN_KONTRAK_BACKEND.md)
- [Modul geoprocessing](geoprocessing/README.md)
- [Changelog](changelog_proyek.md)
