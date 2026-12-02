# Spesifikasi WebGIS Tahap 1

Status: draf awal. Dokumen ini hasil diskusi perancangan dan masih bisa berubah. Keputusan yang belum final dicatat di `keputusan.md`.

## 1. Tujuan

Membuktikan fondasi geospasial Terra Agri Hub: data kebun dari sumber dan CRS (sistem koordinat) apa pun bisa masuk, ditumpuk dengan benar, diukur akurat, dan diekspor kembali.

Di luar cakupan tahap 1: analisis AI, pemantauan vendor, deteksi bencana, dan pemrosesan foto mentah. Tahap 1 menerima **ortomosaik yang sudah jadi**.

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
| Peta | Tampilan peta dengan basemap, zoom, geser, pengukuran jarak dan luas | Wajib |
| | Ganti CRS tampilan (Web Mercator, UTM zona lokal, EPSG lain lewat pencarian kode) | Wajib |
| | Koordinat kursor dalam CRS terpilih | Wajib |
| Struktur kebun | Hierarki estate, divisi, blok, dengan atribut (nama, tahun tanam, luas) | Wajib |
| | Gambar dan edit batas blok di peta | Wajib |
| Impor/ekspor | Impor Shapefile, GeoJSON, KML/KMZ, GeoPackage dengan konfirmasi CRS | Wajib |
| | Ekspor blok ke GeoJSON, Shapefile, GeoPackage dalam CRS pilihan | Wajib |
| Ortho | Impor GeoTIFF jadi, diubah ke COG/tile, tertaut ke blok dan tanggal terbang | Wajib |
| | Slider transparansi dan pembanding dua tanggal (swipe) | Tahap 1b |
| Layer | Panel layer: nyala/mati, urutan, transparansi | Wajib |
| Akun | Login dan peran sederhana (admin, manajer, operator) per estate | Wajib |
| Misi | Rencana jalur zigzag dari batas blok | Tahap 1b |

## 4. Arsitektur

| Lapisan | Pilihan awal | Catatan |
|---|---|---|
| Peta di browser | OpenLayers + proj4js | Dukungan multi-CRS paling natural |
| Server/API | Python (FastAPI) atau Node.js | Belum diputuskan |
| Basis data | PostgreSQL + PostGIS | Geometri dan metadata |
| Raster | GDAL / rio-cogeo | Konversi otomatis ke COG berpiramida dan reproyeksi di server |
| Penyajian tile | Langsung dari COG via *HTTP Range Requests* (`ol/source/GeoTIFF`) | Tanpa perlu *tile server* terpisah (GeoServer) di tahap 1 |
| Penyimpanan file | *Object Storage* (MinIO/S3) atau *web server* yang mendukung *Byte-Range* | File asli disimpan terpisah sebagai arsip; COG disajikan ke web |

Prinsip: reproyeksi dan kompresi piramida raster dilakukan di server, bukan di browser. Browser hanya mengambil potongan ubin (*byte-range*) yang dibutuhkan serta menangani titik dan garis dengan proj4js.

## 5. Tiga lapis CRS

| Lapis | Pertanyaan | Aturan |
|---|---|---|
| Tampilan | Peta ditampilkan dalam proyeksi apa? | Default Web Mercator; pengguna bisa mengganti |
| Data | Disimpan dalam CRS apa? | Lihat keputusan 1 di `keputusan.md`; CRS asli dan file asli selalu dicatat |
| Hitung dan ekspor | Luas dan panjang dihitung dengan apa? | Geodesik atau UTM zona estate, terlepas dari CRS tampilan |

## 6. CRS yang didukung di awal

- EPSG:4326 (WGS84) dan EPSG:3857 (Web Mercator).
- UTM WGS84 zona 46 sampai 54, utara dan selatan.
- DGN95 / TM-3 dan SRGI2013.
- Pencarian bebas kode EPSG.

Kode EPSG untuk DGN95/TM-3 dan SRGI2013 harus **diverifikasi di registry EPSG** sebelum dikodekan. Jangan mengandalkan ingatan atau dokumen ini.

## 7. Skema data awal

| Tabel | Isi utama |
|---|---|
| `estate` | id, nama, CRS lokal default, zona UTM |
| `divisi` | id, estate_id, nama |
| `blok` | id, divisi_id, nama, tahun_tanam, geometri, luas_ha, sumber_crs, versi, diubah_oleh, diubah_pada |
| `blok_riwayat` | salinan geometri lama setiap kali blok diubah (audit) |
| `layer_raster` | id, blok_id atau estate_id, jenis (ortho, dsm), tanggal_terbang, crs_asli, path_cog, status, akurasi (relatif, RTK, GCP) |
| `import_log` | id, file asli, CRS terpilih, transformasi yang dipakai, pengguna, waktu |
| `pengguna`, `peran_estate` | akun dan hak akses |

Objek kunci yang menghubungkan modul nantinya: blok, unit drone, misi, operator. Tahap 1 mencakup blok.

## 8. Aturan kualitas

1. Impor tanpa CRS yang jelas ditolak atau diminta konfirmasi. CRS tidak ditebak.
2. Setiap hasil ukur menampilkan CRS dan metode yang dipakai.
3. Setiap ortho diberi label akurasi: relatif, RTK, atau GCP.
4. Fitur dinyatakan selesai setelah diuji dengan titik kontrol yang koordinatnya diketahui, di sedikitnya dua CRS berbeda.
5. Perubahan data (bukan hanya kode) dicatat: siapa, kapan, dan nilai lama.

## 9. Urutan pengerjaan

| Langkah | Hasil | Kriteria selesai |
|---|---|---|
| 1 | Peta dasar dan ganti CRS tampilan | Koordinat kursor sama dengan alat acuan di 3 CRS |
| 2 | Skema data, akun, estate/divisi/blok | CRUD blok jalan, hak akses diuji |
| 3 | Impor/ekspor vektor multi-CRS | Satu file klien dalam UTM masuk dan menumpuk tepat |
| 4 | Impor ortho jadi, COG, tampil | Ortho satu kebun percontohan sejajar dengan blok |
| 5 | Pengukuran dan luas geodesik | Luas blok dibandingkan dengan hitungan QGIS, selisih tercatat |
| 6 (1b) | Swipe tanggal dan perencanaan misi | Jalur zigzag dari satu blok bisa diekspor |

## 10. Format ortho yang diterima dan standar COG

- GeoTIFF dengan CRS tertanam. Sumber bisa DJI Terra, Metashape, Pix4D, atau OpenDroneMap.
- Pengguna mengonfirmasi CRS saat impor.
- **Standar Pipeline COG otomatis (wajib saat impor):**
  - **Struktur Piramida (*Overviews*):** Dibangun otomatis (level 2, 4, 8, 16, dst.) dengan metode *resampling* `AVERAGE` agar tampilan *zoom-out* cepat dan ringan di koneksi internet lambat.
  - **Ukuran Ubin Internal (*Blocksize*):** `512 x 512` piksel.
  - **Kompresi:** `WEBP` atau `JPEG` (kualitas 85–90%, ruang warna `YCbCr`) untuk citra RGB agar ukuran file menyusut hingga 70–85% tanpa kehilangan ketajaman tajuk pohon. Untuk data DSM/DEM elevasi, gunakan kompresi *lossless* `DEFLATE` atau `LERC`.
- Opsional: DSM/DEM dan laporan kualitas dari software pengolah.
- Setiap ortho tertaut ke blok, misi (bila ada), dan tanggal terbang.

## 11. Hal yang masih terbuka

- Basemap apa yang dipakai dan apakah lisensinya mengizinkan pemakaian komersial.
- Tempat hosting (server kantor atau sewa), terkait ukuran penyimpanan ortho.
- Ketersediaan satu kebun percontohan dan data nyata untuk pengujian sejak langkah 1.
- Bahasa server: Python atau Node.js.

## 12. Gambaran tahap berikutnya (bukan bagian tahap 1)

1. Pemrosesan lokal: foto mentah dibaca langsung dari folder di PC pemroses, diolah (Metashape atau OpenDroneMap), hasilnya masuk ke WebGIS.
2. Pemicu pemrosesan lewat web dengan antrean tugas. PC pemroses yang menarik tugas dari server, bukan sebaliknya.
3. Analisis AI di atas ortho: hitung pohon, NDVI, pengukuran jalan dan parit, deteksi genangan dan titik panas.

Tabel tugas (job) dan status hasil sebaiknya dirancang sejak awal agar tahap ini tidak membongkar skema.