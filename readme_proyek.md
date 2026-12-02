# Terra Agri Hub

Platform manajemen operasi dan pemetaan drone perkebunan terpadu yang mencakup enam klaster utama: Geospasial (WebGIS, perencanaan misi, AI), Operasi & Vendor, Perawatan & Alert, Reporting, Aplikasi Mobile, serta Akun & Administrasi.

## Fokus Pengembangan Saat Ini: Tahap 1 (Fondasi WebGIS)

Tahap 1 berfokus membangun inti **Klaster 1 (Geospasial)** dan dasar **Klaster 6 (Akun)** dengan arsitektur *hybrid* (PC Server Lokal sebagai pengolah raster & basis data, disajikan ke browser melalui standar ringan).

### Fitur Utama Tahap 1
- **Data Frame CRS (*On-the-Fly Reprojection*):** Pengguna dapat mengganti sistem koordinat tampilan peta (Web Mercator `EPSG:3857`, WGS84 `EPSG:4326`, maupun UTM Zona 46–54 N/S) layaknya ArcMap tanpa mengubah bentuk maupun luas asli data.
- **Hierarki & Manajemen Blok Kebun:** Pengelolaan struktur *Estate → Divisi → Blok* lengkap dengan perhitungan luas geodesik/UTM akurat dan riwayat audit perubahan geometri (`blok_riwayat`).
- **Impor & Ekspor Multi-CRS:** Mendukung format Shapefile, GeoJSON, KML/KMZ, dan GeoPackage dengan konfirmasi CRS eksplisit.
- **Pipeline Orthomosaic COG:** Unggah GeoTIFF hasil olahan drone melalui web yang otomatis dikonversi di PC server menjadi **Cloud Optimized GeoTIFF (COG)** berpiramida dan terkompresi agar dapat dimuat instan di browser via *HTTP Range Requests*.

## Tumpukan Teknologi

- **Frontend:** TypeScript, OpenLayers, `proj4js`
- **Backend & Raster Worker:** Python (FastAPI), GDAL, `rio-cogeo`, GeoPandas
- **Basis Data:** PostgreSQL + PostGIS
- **Penyimpanan Raster:** Penyimpanan lokal pada PC Server dengan dukungan *Byte-Range*

## Dokumentasi Perancangan

- [Spesifikasi WebGIS Tahap 1](docs/spesifikasi-webgis-tahap1.md) — Ruang lingkup fitur, skema data awal, standar COG, dan urutan pengerjaan langkah 1–6.
- [Catatan Keputusan Perancangan](docs/keputusan.md) — Log keputusan teknis (K1–K9) beserta alasan dan konsekuensinya.
- [Changelog](CHANGELOG.md) — Catatan riwayat perubahan proyek.