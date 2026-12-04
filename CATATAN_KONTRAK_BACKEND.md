# Kontrak API backend dan frontend

Keadaan: 4 Desember 2026 (commit `7ad7d0c`). Disusun dari pembacaan kode, belum diuji terhadap server yang berjalan.

Aplikasi: `backend/app/main.py` (`uvicorn app.main:app`, port 8000).

## 1. Cara frontend memanggil backend

| Pemanggil | Alamat |
|---|---|
| `src/api/axiosClient.ts` | `VITE_API_URL`, bawaan `http://localhost:8000/api` (langsung, lewat CORS) |
| `LayerSidebar.tsx` (browser folder) | relatif `/api/geo/...`, lewat proxy Vite |

CORS mengizinkan `localhost:5173`, `127.0.0.1:5173`, dan `localhost:4173`.

## 2. Endpoint geoprocessing (`/api/geo`)

| Metode dan path | Masukan | Keluaran |
|---|---|---|
| `POST /inspeksi` | multipart: `file`, `files[]` (pendamping Shapefile) | `file_id` + hasil G1 |
| `POST /inspeksi-lokal` | `{path_lokal}` | `file_id` + hasil G1 |
| `POST /pilih-folder-dialog` | kosong | `{cancelled, path}`; dialog muncul di komputer backend |
| `GET /browse-folder?path=` | path folder | `{current_path, parent_path, items[]}`; item: `name, path, is_dir, ext, size_bytes` |
| `POST /konfirmasi-crs` | `{file_id, crs}` | hasil G1 |
| `GET /crs/{kode}` | kode EPSG | `{code, name, proj4, unit, is_geographic}` |
| `POST /impor-vektor` | `{file_id, crs_sumber, layer?}` | `{file_id, ringkasan, geojson}` |
| `POST /impor-raster` | `{file_id, jenis, crs_sumber, crs_tujuan?, blok_id?, tanggal_terbang?, akurasi?}` | job `{job_id, status, metadata, error}` |
| `GET /impor-raster/{job_id}` | | job; `cog_url` bila selesai |
| `POST /ukur` | `{geometri}` (GeoJSON 4326) | hasil G4; `hektar` untuk poligon |
| `POST /ekspor` | `{file_id, format, crs_tujuan}` | berkas; header `X-Catatan-Ekspor` |

Berkas disimpan di `backend/storage/<file_id>/` dan disajikan lewat `/files/...`.

## 3. Endpoint akun dan hierarki (`/api`)

| Metode dan path | Keterangan |
|---|---|
| `GET /health` | status server dan versi PostGIS |
| `POST /auth/register` | `{username, full_name, password, role}` |
| `POST /auth/login` | form `username`, `password`; balasan token |
| `POST /estates`, `GET /estates` | estate beserta divisi dan blok |
| `POST /divisi` | |
| `POST /blok` | |

## 4. Celah yang perlu dikerjakan

| Prioritas | Celah | Dampak |
|---|---|---|
| Tinggi | Tidak ada endpoint yang memeriksa token | Siapa pun yang menjangkau server bisa memakai semua API, termasuk membaca daftar folder disk |
| Tinggi | `register` menerima `role` bebas; `SECRET_KEY` punya nilai bawaan | Akun admin bisa dibuat siapa saja; token bisa dipalsukan bila nilai bawaan dipakai |
| Tinggi | `GET /api/auth/me` dipanggil frontend tetapi tidak ada | `authApi.login` gagal setelah token diterima |
| Sedang | `PUT/DELETE /api/blok/{id}` belum ada | Hasil editor tidak tersimpan |
| Sedang | `blok_id`, `tanggal_terbang`, `akurasi` diabaikan; tabel `layer_raster` belum ada | Metadata ortho tidak tersimpan |
| Sedang | Status job COG disimpan di memori | Hilang saat server dimulai ulang |
| Sedang | `requirements.txt` (berformat UTF-16) belum memuat pustaka geospasial | Pemasangan baru perlu langkah tambahan |
| Rendah | `LayerSidebar.tsx` membaca token dari kunci `token`, sedangkan `axiosClient` memakai `terra_agri_token` | Akan gagal begitu token diwajibkan |
| Rendah | `import_log`, `blok_riwayat` belum ada | Tidak ada jejak audit |
| Rendah | `luas_ha` diisi klien | Belum sesuai keputusan K1 |

## 5. Sudah selesai sejak catatan sebelumnya

- Frontend dipindahkan ke React (`main.tsx`, `WebGISPage.tsx`).
- Unggah Shapefile multi-berkas dan validasi `file_id`.
- Pencarian kode EPSG (`GET /api/geo/crs/{kode}`).
- Endpoint geoprocessing disatukan ke `app.main` sebagai router.
- CORS memakai daftar origin eksplisit.
- `frontend.rar` dihapus dari branch utama (riwayat Git tidak diperiksa).
- Proxy Vite untuk `/api` dan `/files`.
