# geoprocessing

Paket Python `terra_geo`. Kontrak antarmuka: [../docs/kontrak-geoprocessing.md](../docs/kontrak-geoprocessing.md).

## Status modul

| Kode | Modul | File | Status |
|---|---|---|---|
| G1 | Inspeksi dan validasi file | `inspeksi.py` | Ditulis |
| G2 | Reproyeksi vektor | `vector.py` | Ditulis |
| G3 | Ortho/DSM ke COG | `cog.py` | Ditulis |
| G4 | Luas dan panjang | `measure.py` | Ditulis |
| G5 | Ekspor | `vector.py` | Ditulis |
| G6 | Jalur zigzag (tahap 1b) | `mission.py` | Belum |

Hasil tes pada 4 Desember 2026: `test_inspeksi.py` 18 lulus. `test_measure.py`, `test_vector.py`, dan `test_cog.py` belum dijalankan pada pemeriksaan ini karena `pyproj` dan `rasterio` tidak tersedia.

## Pemasangan

Python 3.10 atau lebih baru.

```bash
cd geoprocessing
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev,raster]"
pip install geopandas pyogrio shapely
```

`geoprocessing/pyproject.toml` belum punya grup `vektor`, sehingga pustaka vektor dipasang terpisah.

## Menjalankan tes

```bash
pytest
```

## Aturan

- Tes memakai data fiktif kecil yang dibuat di dalam tes. Data kebun nyata tidak masuk repositori.
- CRS tidak pernah ditebak. Hasil yang tidak pasti berstatus `perlu_konfirmasi`.
- Setiap hasil ukur membawa metode dan CRS yang dipakai.
