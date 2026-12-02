import numpy as np
import pytest
import rasterio
from rasterio.transform import from_origin
from terra_geo.cog import buat_cog


def _buat_geotiff_dummy(path, bands=3, dtype="uint8", crs="EPSG:32748", lebar=1024, tinggi=1024):
    transform = from_origin(700000.0, 9300000.0, 0.5, 0.5)
    data = np.random.randint(1, 255, size=(bands, tinggi, lebar), dtype=dtype) if dtype == "uint8" else np.random.uniform(10.0, 50.0, size=(bands, tinggi, lebar)).astype(dtype)
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        height=tinggi,
        width=lebar,
        count=bands,
        dtype=dtype,
        crs=crs,
        transform=transform,
    ) as dst:
        dst.write(data)


def test_g3_buat_cog_ortho(tmp_path):
    src = tmp_path / "ortho_mentah.tif"
    dst = tmp_path / "ortho_cog.tif"
    _buat_geotiff_dummy(src, bands=3, dtype="uint8", lebar=1024, tinggi=1024)

    meta = buat_cog(src, jenis="ortho", crs_sumber="EPSG:32748", path_keluar=dst, kompresi="DEFLATE" if False else None)

    assert dst.exists()
    assert meta.jenis == "ortho"
    assert meta.jumlah_overview >= 1
    assert meta.ukuran_sesudah_bytes > 0


def test_g3_buat_cog_dsm(tmp_path):
    src = tmp_path / "dsm_mentah.tif"
    dst = tmp_path / "dsm_cog.tif"
    _buat_geotiff_dummy(src, bands=1, dtype="float32", lebar=1024, tinggi=1024)

    meta = buat_cog(src, jenis="dsm", crs_sumber="EPSG:32748", path_keluar=dst)

    assert dst.exists()
    assert meta.kompresi == "DEFLATE"
    assert meta.jumlah_band == 1


def test_g3_tolak_crs_berbeda(tmp_path):
    src = tmp_path / "ortho_utm48.tif"
    dst = tmp_path / "out.tif"
    _buat_geotiff_dummy(src, crs="EPSG:32748")

    with pytest.raises(ValueError, match="berbeda dari crs_sumber"):
        buat_cog(src, jenis="ortho", crs_sumber="EPSG:32749", path_keluar=dst)