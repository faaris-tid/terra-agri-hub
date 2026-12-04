# Spesifikasi WebGIS Tahap 1

Status: final untuk tahap 1. Dokumen ini menjadi acuan pengerjaan awal dan selaras dengan [catatan keputusan](catatan_keputusan_perancangan.md).

## 1. Tujuan

Membuktikan fondasi geospasial Terra Agri Hub: data kebun dari sumber dan CRS (sistem koordinat) apa pun bisa masuk, ditumpuk dengan benar menggunakan perilaku *Data Frame CRS* (seperti ArcMap), diukur akurat tanpa distorsi bentuk maupun ukuran, dan diekspor kembali.

Di luar cakupan tahap 1: analisis AI, pemantauan vendor, deteksi bencana, pemrosesan foto mentah, serta dukungan sistem koordinat lokal DGN95 / TM-3. Tahap 1 menerima **ortomosaik yang sudah jadi**.

## 2. Posisi dalam sistem

Terra Agri Hub terdiri dari enam klaster fitur. Tahap 1 mengerjakan klaster 1 (Geospasial) dan sebagian klaster 6 (Akun).

| # | Klaster | Tahap |
|---|---|---|
| 1 | Geospasial: WebGIS, perencanaan misi, analisis AI | **WebGIS di tahap 1**, misi di 1b, AI di tahap lanjutan |
| 2 | Pemantauan operasi dan vendor | Tahap lanjutan |
| 3 | Perawatan, kepatuhan, notifikasi | Tahap lanjutan |
| 4 | Reporting | Tahap lanjutan |
| 5 | Aplikasi mobile | Tahap lanjutan |
| 6 | Akun dan administrasi | **Dasar di tahap 1** |

WebGIS menjadi tulang punggung: klaster lain nantinya menyuplai atau memakai datanya.

## 3. Fitur

| Kelompok | Fitur | Prioritas |
|---|---|---|
| Peta | Tampilan peta dengan basemap OSM, zoom, geser, pengukuran jarak dan luas | Wajib |
| | Pemilih *Data Frame CRS* (ganti proyeksi tampilan secara *on-the-fly*: Web Mercator, WGS84, UTM zona lokal, pencarian kode EPSG) | Wajib |
| | Koordinat kursor dalam CRS terpilih | Wajib |
| Struktur kebun | Hierarki estate, divisi, blok, dengan atribut (nama, tahun tanam, luas) | Wajib |
| | Gambar dan edit batas blok di peta | Wajib |
| Impor/ekspor | Impor Shapefile, GeoJSON, KML/KMZ, GeoPackage dengan konfirmasi CRS | Wajib |
| | Ekspor blok ke GeoJSON, Shapefile, GeoPackage dalam CRS pilihan | Wajib |
| Ortho | Unggah GeoTIFF jadi lewat web, diubah otomatis ke COG berpiramida, tertaut ke blok dan tanggal terbang | Wajib |
| | Slider transparansi dan pembanding dua tanggal (swipe) | Tahap 1b |
| Layer | Panel layer: nyala/mati, urutan, transparansi | Wajib |
| Akun | Login dan peran sederhana (admin, manajer, operator) per estate | Wajib |
| Misi | Rencana jalur zigzag dari batas blok | Tahap 1b |

## 4. Arsitektur

| Lapisan | Pilihan ditetapkan | Catatan |
|---|---|---|
| Peta di browser | TypeScript + OpenLayers + proj4js | Mendukung proyeksi ulang (*on-the-fly*) untuk vektor, raster COG, dan basemap |
| Server/API | Python (FastAPI) | Menangani API, antrean konversi, dan integrasi pustaka GIS/AI |
| Basis data | PostgreSQL + PostGIS | Menyimpan geometri dalam `EPSG:4326` beserta metadata CRS asli |
| Raster | GDAL / rio-cogeo | Konversi otomatis ke COG berpiramida dan reproyeksi di PC server lokal |
| Penyajian tile | Langsung dari COG via *HTTP Range Requests* (`ol/source/GeoTIFF`) | Tanpa perlu *tile server* terpisah (GeoServer) di tahap 1 |
| Penyimpanan file | Penyimpanan lokal di PC Server (mendukung *Byte-Range*) | File asli disimpan sebagai arsip; COG terkompresi disajikan ke web |

Prinsip: reproyeksi dan kompresi piramida raster dilakukan di PC server lokal, bukan di browser. Browser hanya mengambil potongan ubin (*byte-range*) yang dibutuhkan serta melakukan proyeksi ulang tampilan *on-the-fly* dengan `proj4js`.

## 5. Tiga lapis CRS

| Lapis | Pertanyaan | Aturan |
|---|---|---|
| Tampilan (*Data Frame*) | Peta ditampilkan dalam proyeksi apa? | Default Web Mercator (`EPSG:3857`); pengguna bebas mengganti ke UTM lokal / WGS84 seperti di ArcMap tanpa mengubah bentuk atau ukuran data asli |
| Data | Disimpan dalam CRS apa? | Disimpan dalam CRS kanonik `EPSG:4326`; CRS asli dan file asli selalu dicatat di `import_log` |
| Hitung dan ekspor | Luas dan panjang dihitung dengan apa? | Geodesik atau UTM zona estate, dikunci saat data masuk/diubah sehingga tidak terpengaruh proyeksi layar |

## 6. CRS yang didukung di awal

- `EPSG:3857` (Web Mercator) dan `EPSG:4326` (WGS84).
- UTM WGS84 zona 46 sampai 54, utara dan selatan (misalnya `EPSG:32748`, `EPSG:32749`).
- Pencarian bebas kode EPSG berbasis definisi PROJ.
- *Catatan:* Dukungan DGN95 / TM-3 ditunda ke tahap lanjutan agar tahap 1 fokus pada akurasi alur WGS84 dan UTM.

## 7. Skema data awal

| Tabel | Isi utama |
|---|---|
| `estate` | id, nama, CRS lokal default, zona UTM |
| `divisi` | id, estate_id, nama |
| `blok` | id, divisi_id, nama, tahun_tanam, geometri (`EPSG:4326`), luas_ha, sumber_crs, versi, diubah_oleh, diubah_pada |
| `blok_riwayat` | salinan geometri lama setiap kali blok diubah (audit) |
| `layer_raster` | id, blok_id atau estate_id, jenis (ortho, dsm), tanggal_terbang, crs_asli, path_file_asli, path_cog, status, akurasi (relatif, RTK, GCP) |
| `import_log` | id, file asli, CRS terpilih, transformasi yang dipakai, pengguna, waktu |
| `pengguna`, `peran_estate` | akun dan hak akses |

Objek kunci yang menghubungkan modul nantinya: blok, unit drone, misi, operator. Tahap 1 mencakup blok.

## 8. Aturan kualitas

1. Impor tanpa CRS yang jelas ditolak atau diminta konfirmasi. CRS tidak ditebak.
2. Setiap hasil ukur menampilkan CRS dan metode yang dipakai.
3. Setiap ortho diberi label akurasi: relatif, RTK, atau GCP.
4. Fitur dinyatakan selesai setelah diuji menggunakan data kebun percontohan nyata di sedikitnya dua CRS berbeda (misalnya `EPSG:3857` dan UTM zona lokal).
5. Perubahan data (bukan hanya kode) dicatat: siapa, kapan, dan nilai lama.

## 9. Urutan pengerjaan

| Langkah | Hasil | Kriteria selesai |
|---|---|---|
| 1 | Peta dasar OSM dan ganti *Data Frame CRS* | Koordinat kursor dan bentuk poligon akurat di 3 CRS (`3857`, `4326`, UTM lokal) |
| 2 | Skema data, akun, estate/divisi/blok | CRUD blok jalan, hak akses diuji |
| 3 | Impor/ekspor vektor multi-CRS | File blok kebun nyata dalam UTM masuk dan menumpuk tepat tanpa distorsi |
| 4 | Unggah ortho via web, konversi COG, tampil | Ortho kebun nyata sejajar tepat dengan batas blok |
| 5 | Pengukuran dan luas geodesik | Luas blok dibandingkan dengan hitungan QGIS/ArcMap, selisih tercatat |
| 6 (1b) | Swipe tanggal dan perencanaan misi | Jalur zigzag dari satu blok bisa diekspor |

## 10. Format ortho yang diterima dan standar COG

- GeoTIFF dengan CRS tertanam. Sumber bisa DJI Terra, Metashape, Pix4D, atau OpenDroneMap.
- Diunggah melalui antarmuka web (Jalur A) dengan konfirmasi CRS saat impor.
- **Standar Pipeline COG otomatis (wajib saat impor):**
  - **Struktur Piramida (*Overviews*):** Dibangun otomatis (level 2, 4, 8, 16, dst.) dengan metode *resampling* `AVERAGE` agar tampilan *zoom-out* cepat dan ringan di koneksi internet lapangan.
  - **Ukuran Ubin Internal (*Blocksize*):** `512 x 512` piksel.
  - **Kompresi:** `WEBP` atau `JPEG` (kualitas 85–90%, ruang warna `YCbCr`) untuk citra RGB agar ukuran file menyusut hingga 70–85% tanpa kehilangan ketajaman tajuk pohon. Untuk data DSM/DEM elevasi, gunakan kompresi *lossless* `DEFLATE` atau `LERC`.
- Opsional: DSM/DEM dan laporan kualitas dari software pengolah.
- Setiap ortho tertaut ke blok, misi (bila ada), dan tanggal terbang.

## 11. Gambaran tahap berikutnya (bukan bagian tahap 1)

1. Dukungan sistem koordinat lokal Indonesia (DGN95 / TM-3 dan SRGI2013) dengan parameter transformasi khusus klien.
2. Pemrosesan foto mentah lokal: foto mentah dibaca langsung dari folder di PC server pemroses, diolah (Metashape atau OpenDroneMap), hasilnya otomatis masuk ke WebGIS.
3. Analisis AI di atas ortho: hitung pohon, NDVI, pengukuran jalan dan parit, deteksi genangan dan titik panas.

Tabel tugas (job) dan status hasil dirancang sejak awal agar tahap ini tidak membongkar skema.

## 12. Status implementasi (4 Desember 2026)

Bagian 1-11 adalah target. Bagian ini mencatat selisihnya dengan kode.

| Langkah (bagian 9) | Keadaan | Yang belum |
|---|---|---|
| 1. Peta dan Data Frame CRS | Kode ada | Bukti uji akurasi di 3 CRS belum tercatat |
| 2. Skema data, akun, hierarki | Sebagian | Ubah/hapus blok, `/api/auth/me`, layar login, penegakan hak akses |
| 3. Impor/ekspor vektor | Kode ada | `import_log`, ekspor blok dari database, bukti uji data nyata |
| 4. Unggah ortho dan COG | Kode ada | Tabel `layer_raster`, tautan ke blok dan tanggal terbang, label akurasi tersimpan |
| 5. Pengukuran geodesik | Kode ada | Perbandingan dengan QGIS/ArcMap belum tercatat |
| 6. Swipe dan misi (1b) | Belum | |

Skema yang sudah ada di `backend/app/models.py`:

| Tabel | Kolom |
|---|---|
| `users` | id, username, full_name, hashed_password, role, is_active, created_at |
| `estates` | id, kode_estate, nama_estate, default_utm_epsg, geom, created_at |
| `divisi` | id, estate_id, kode_divisi, nama_divisi, geom, created_at |
| `blok` | id, divisi_id, kode_blok, tahun_tanam, luas_ha, jumlah_pokok, geom, created_at |

Peran di kode: `admin`, `manager`, `surveyor` (bagian 3 menyebut operator).
