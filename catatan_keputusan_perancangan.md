# Catatan Keputusan

Daftar keputusan perancangan Terra Agri Hub. Setiap keputusan dicatat dengan tanggal, alasan, dan statusnya, supaya perubahan arah di kemudian hari bisa ditelusuri.

Status: **Terbuka**, **Diputuskan**, atau **Diganti**.

## K1. CRS penyimpanan data dan perilaku tampilan

- Status: **Diputuskan**
- Pertanyaan: dalam CRS apa geometri disimpan di basis data, dan bagaimana menjaga agar bentuk serta ukuran tidak terdistorsi seperti pada WebGIS konvensional?
- Keputusan: **Simpan dalam satu CRS kanonik (`EPSG:4326`)** dengan mencatat CRS asli dan file mentah di `import_log`. Luas (`luas_ha`) dan panjang dihitung menggunakan metode geodesik atau UTM zona estate saat data masuk/diubah, sehingga nilainya terkunci dan tidak terdistorsi.
- Konsekuensi:
  - Antarmuka peta menerapkan konsep **Data Frame CRS** (seperti ArcMap): pengguna bebas mengganti proyeksi tampilan (Web Mercator, WGS84, atau UTM zona lokal) secara *on-the-fly* menggunakan OpenLayers + `proj4js`.
  - Data baru dengan CRS berbeda otomatis ditransformasikan agar menumpuk presisi dengan layer yang sudah ada.

- Keadaan kode (4 Desember 2026): geometri tabel memakai SRID 4326; `import_log` belum ada.

## K2. Transformasi datum dan ruang lingkup CRS awal

- Status: **Diputuskan**
- Pertanyaan: apakah transformasi antar datum memakai parameter standar PROJ, dan sistem koordinat apa saja yang didukung pada tahap 1?
- Keputusan: **Memakai parameter standar PROJ**, dan pada tahap 1 fokus pada **WGS84 (`EPSG:4326`), Web Mercator (`EPSG:3857`), serta UTM WGS84 Zona 46–54 (N/S)**.
- Alasan: mengabaikan DGN95 / TM-3 di awal mempercepat pengujian fondasi dengan data kebun nyata yang berbasis UTM/WGS84. Dukungan TM-3 dan parameter transformasi khusus klien dijadwalkan pada tahap lanjutan.

## K3. Bahasa server

- Status: **Diputuskan**
- Keputusan: **Python (FastAPI)**.
- Alasan: ekosistem paling matang untuk pemrosesan raster dan konversi COG otomatis (`GDAL`, `rasterio`, `rio-cogeo`), validasi vektor (`GeoPandas`, `Shapely`), serta siap untuk tahap analisis AI (PyTorch/YOLO/OpenCV) di mesin yang sama.

## K4. Basemap

- Status: **Diputuskan**
- Keputusan: **OpenStreetMap (OSM)** sebagai peta dasar awal.
- Alasan: gratis, aman untuk penggunaan komersial dengan atribusi standar, ringan untuk koneksi lapangan, dan dapat diproyeksikan ulang secara *on-the-fly* oleh OpenLayers mengikuti pilihan *Data Frame CRS*.

- Keadaan kode (4 Desember 2026): OSM tersedia; kode juga menyediakan basemap Esri Street dan Esri World Imagery. Ketentuan pemakaian Esri perlu diperiksa dan keputusan ini perlu dikonfirmasi.

## K5. Hosting dan infrastruktur server

- Status: **Diputuskan**
- Keputusan: **PC Server Lokal kantor** (selaras dengan K6).
- Alasan: menekan biaya komputasi dan penyimpanan *cloud* untuk file *orthomosaic* berukuran besar.
- Konsekuensi: server menyajikan file COG terkompresi via *HTTP Range Requests* agar akses dari luar kantor tetap ringan meski bergantung pada *bandwidth upload* kantor.

## K6. Pemrosesan AI dan foto di PC lokal

- Status: **Diputuskan**
- Alasan: biaya komputasi cloud dinilai terlalu mahal.
- Konsekuensi:
  - Foto mentah tidak diunggah ke web; PC pemroses membaca folder langsung pada tahap otomatisasi nanti.
  - Tahap 1 menerima ortho yang sudah jadi melalui form unggah di web (Jalur A), lalu diproses menjadi COG di PC server lokal.
  - Bandwidth dan satu titik kegagalan (satu PC) dicatat sebagai risiko yang perlu dimitigasi dengan jadwal *backup* rutin.

## K7. Pendekatan bertahap

- Status: **Diputuskan**
- Urutan: WebGIS dulu, lalu pengolahan semi-manual, lalu pengolahan otomatis, lalu fitur lanjutan.
- Alasan: WebGIS adalah fondasi bagi klaster lain, dan CRS serta akurasi adalah risiko terbesar yang perlu diuji paling awal.

- Keadaan kode (4 Desember 2026): WebGIS sedang dibangun (React + OpenLayers, FastAPI, `terra_geo`).

## K8. Pengelompokan fitur menjadi enam klaster

- Status: **Diputuskan**
- Klaster: (1) Geospasial, (2) Operasi dan vendor, (3) Perawatan dan notifikasi, (4) Reporting, (5) Aplikasi mobile, (6) Akun dan administrasi.
- Catatan: klaster 1 menjadi pusat; klaster lain menyuplai atau mengonsumsi datanya.

## K9. Bangun WebGIS sendiri vs mengadopsi/fork RustGIS

- Status: **Diputuskan**
- Pertanyaan: apakah Terra Agri Hub menggunakan atau mem-fork RustGIS untuk klaster WebGIS, atau tetap membangun sendiri?
- Keputusan: **Tetap membangun sendiri** (OpenLayers + PostGIS + COG), namun menjadikan RustGIS sebagai alat uji pembanding internal.
- Alasan:
  - RustGIS adalah aplikasi desktop/browser lokal (*client-side*), bukan platform multi-pengguna berbasis server dengan manajemen hak akses per estate, riwayat audit (`blok_riwayat`), dan integrasi antar-klaster.
  - RustGIS masih sangat baru dan ditulis dalam bahasa Rust, berbeda dengan tumpukan tim (TypeScript/Python).
- Konsekuensi:
  - Konsep pengalaman pengguna (UX) RustGIS yang memuat *orthomosaic* besar secara instan via internet diadopsi penuh menggunakan standar **Cloud Optimized GeoTIFF (COG)** terkompresi yang dibaca langsung oleh OpenLayers lewat *HTTP Range Requests*.
  - RustGIS dipakai oleh tim pengembang untuk memvalidasi akurasi luas dan perilaku proyeksi pada Langkah 1 hingga 5.