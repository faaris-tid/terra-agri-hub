# Catatan Keputusan

Daftar keputusan perancangan Terra Agri Hub. Setiap keputusan dicatat dengan tanggal, alasan, dan statusnya, supaya perubahan arah di kemudian hari bisa ditelusuri.

Status: **Terbuka**, **Diputuskan**, atau **Diganti**.

## K1. CRS penyimpanan data

- Status: **Terbuka**
- Pertanyaan: dalam CRS apa geometri disimpan di basis data?
- Opsi A (disarankan): satu CRS kanonik (misalnya EPSG:4326 atau tipe `geography`). CRS asli dan file asli dicatat di `import_log`. Luas dan panjang dihitung geodesik atau lewat UTM zona estate.
- Opsi B: tiap geometri disimpan dengan SRID aslinya. Lebih setia pada sumber, tetapi pengelolaan lebih rumit dan rawan kekacauan.
- Pertimbangan: kedisiplinan metadata CRS lebih penting daripada pilihan CRS-nya.
- Keputusan: _belum_

## K2. Transformasi datum

- Status: **Terbuka**
- Pertanyaan: apakah transformasi antar datum (DGN95, WGS84, SRGI2013) cukup memakai parameter standar PROJ, atau ada klien yang punya parameter sendiri yang harus diterima?
- Pertimbangan: selisih antar datum bisa mencapai sekitar satu meter, cukup untuk menggeser batas blok terhadap data legal klien.
- Keputusan: _belum_

## K3. Bahasa server

- Status: **Terbuka**
- Opsi: Python (FastAPI) atau Node.js.
- Pertimbangan: Python lebih lengkap untuk pustaka GIS (GDAL, rasterio, rio-cogeo, geopandas) dan akan dibutuhkan untuk AI. Node.js memungkinkan satu bahasa di seluruh tumpukan.
- Keputusan: _belum_

## K4. Basemap

- Status: **Terbuka**
- Pertanyaan: citra dan peta dasar apa yang dipakai, dan apakah lisensinya mengizinkan pemakaian komersial serta CRS selain Web Mercator?
- Keputusan: _belum_

## K5. Hosting

- Status: **Terbuka**
- Pertanyaan: server kantor atau sewa? Ini memengaruhi kapasitas penyimpanan ortho dan bandwidth.
- Keputusan: _belum_

## K6. Pemrosesan AI dan foto di PC lokal

- Status: **Diputuskan** (arah umum)
- Alasan: biaya komputasi cloud dinilai terlalu mahal.
- Konsekuensi:
  - Foto mentah tidak diunggah ke web; PC pemroses membaca folder langsung.
  - Tahap awal hanya menerima ortho yang sudah jadi.
  - Pola otomatis nanti: PC pemroses menarik tugas dari server.
  - Bandwidth dan satu titik kegagalan (satu PC) perlu dicatat sebagai risiko.
- Catatan: slide 10 pada deck penjualan menyebut alur "unggah ke cloud". Redaksi perlu disesuaikan dengan arah ini.

## K7. Pendekatan bertahap

- Status: **Diputuskan**
- Urutan: WebGIS dulu, lalu pengolahan semi-manual, lalu pengolahan otomatis, lalu fitur lanjutan.
- Alasan: WebGIS adalah fondasi bagi klaster lain, dan CRS serta akurasi adalah risiko terbesar yang perlu diuji paling awal.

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
  - RustGIS masih sangat baru (v0.1.0 rilis Okt 2026) dan ditulis dalam bahasa Rust, berbeda dengan tumpukan tim (JS/Python).
- Konsekuensi:
  - Konsep pengalaman pengguna (UX) RustGIS yang memuat *orthomosaic* besar secara instan via internet diadopsi penuh menggunakan standar **Cloud Optimized GeoTIFF (COG)** terkompresi yang dibaca langsung oleh OpenLayers lewat *HTTP Range Requests*.
  - RustGIS dipakai oleh tim pengembang untuk memvalidasi akurasi luas dan perilaku proyeksi pada Langkah 1 hingga 5.