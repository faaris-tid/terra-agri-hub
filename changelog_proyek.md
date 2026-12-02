# Changelog

Semua perubahan penting pada proyek ini dicatat di file ini.

Formatnya mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/), dan proyek ini berencana memakai [Semantic Versioning](https://semver.org/lang/id/).

## [Belum dirilis]

### Ditambahkan
- Dokumen spesifikasi WebGIS tahap 1 (`docs/spesifikasi-webgis-tahap1.md`).
- Catatan keputusan perancangan (`docs/keputusan.md`).
- Aturan `.gitignore` untuk data geospasial dan foto drone.
- Keputusan perancangan K1–K9 yang dikunci (arsitektur Data Frame CRS, Python FastAPI, basemap OSM, PC server lokal, standar kompresi piramida COG, dan evaluasi RustGIS).
- Dokumentasi awal proyek pada `README.md`.

### Diubah
- Penyesuaian ruang lingkup CRS Tahap 1 di `docs/spesifikasi-webgis-tahap1.md` dengan menunda DGN95 / TM-3 ke tahap lanjutan agar fokus pada WGS84 dan UTM.