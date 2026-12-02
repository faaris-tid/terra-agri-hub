# geoprocessing

Modul geoprocessing Terra Agri Hub (paket Python `terra_geo`). Kontrak antarmuka dengan WebGIS dan server ada di `../docs/kontrak-geoprocessing.md`.

## Status modul

| Kode | Modul | File | Status |
|---|---|---|---|
| G1 | Inspeksi dan validasi file | `inspeksi.py` | Ditulis, tes lulus (tanpa jalur pyproj dan rasterio) |
| G2 | Reproyeksi vektor | `vector.py` | Ditulis, tes belum pernah dijalankan |
| G3 | Ortho ke COG | `cog.py` | Belum |
| G4 | Luas dan panjang | `measure.py` | Ditulis, tes belum pernah dijalankan |
| G5 | Ekspor | `vector.py` | Ditulis, tes belum pernah dijalankan |
| G6 | Jalur zigzag (tahap 1b) | `mission.py` | Belum |

## Pemasangan

Python 3.10 atau lebih baru.

```bash
cd geoprocessing
python -m venv .venv
.venv\Scripts\activate          # Windows
pip install -e ".[dev]"         # pyproj + pytest
pip install -e ".[vektor]"      # geopandas + pyogrio + shapely (G2 dan G5)
pip install -e ".[raster]"      # rasterio + rio-cogeo (untuk GeoTIFF dan COG)
```

`rasterio` dan GDAL kadang merepotkan di Windows. Bila pemasangan lewat pip gagal, catat pesan galatnya, karena versi GDAL yang terpasang ikut menentukan pilihan kompresi COG (WEBP atau JPEG) di G3.

## Menjalankan tes

```bash
pytest
```

Tes `test_measure.py` dilewati otomatis bila `pyproj` belum terpasang.

## Aturan

- Tes memakai data fiktif kecil yang dibuat di dalam tes. Data kebun nyata tidak masuk repositori.
- CRS tidak pernah ditebak. Hasil yang tidak pasti berstatus `perlu_konfirmasi`.
- Setiap hasil ukur membawa metode dan CRS yang dipakai.
