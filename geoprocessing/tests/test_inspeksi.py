import json
import sqlite3

import pytest

from terra_geo.inspeksi import (
    DITOLAK,
    OK,
    PERLU_KONFIRMASI,
    inspeksi_file,
    terapkan_konfirmasi,
)

POLIGON_DERAJAT = {
    "type": "Polygon",
    "coordinates": [[[106.9, -6.2], [106.91, -6.2], [106.91, -6.19], [106.9, -6.2]]],
}
POLIGON_UTM = {
    "type": "Polygon",
    "coordinates": [[[700000, 9310000], [700100, 9310000], [700100, 9310100], [700000, 9310000]]],
}


def _tulis_geojson(tmp_path, isi, nama="blok.geojson"):
    p = tmp_path / nama
    p.write_text(json.dumps(isi), encoding="utf-8")
    return p


def test_file_tidak_ada(tmp_path):
    h = inspeksi_file(tmp_path / "tidak_ada.geojson")
    assert h.status == DITOLAK


def test_format_tidak_dikenal(tmp_path):
    p = tmp_path / "data.xyz"
    p.write_text("x")
    assert inspeksi_file(p).status == DITOLAK


def test_geojson_derajat_tanpa_crs_dianggap_4326(tmp_path):
    h = inspeksi_file(_tulis_geojson(tmp_path, POLIGON_DERAJAT))
    assert h.status == OK
    assert h.crs == "EPSG:4326"


def test_geojson_koordinat_utm_tanpa_crs_perlu_konfirmasi(tmp_path):
    h = inspeksi_file(_tulis_geojson(tmp_path, POLIGON_UTM))
    assert h.status == PERLU_KONFIRMASI
    assert h.crs is None


def test_geojson_dengan_deklarasi_crs_utm(tmp_path):
    isi = {
        "type": "FeatureCollection",
        "crs": {"type": "name", "properties": {"name": "urn:ogc:def:crs:EPSG::32748"}},
        "features": [{"type": "Feature", "properties": {}, "geometry": POLIGON_UTM}],
    }
    h = inspeksi_file(_tulis_geojson(tmp_path, isi))
    assert h.status == OK
    assert h.crs == "EPSG:32748"


def test_geojson_rusak(tmp_path):
    p = tmp_path / "rusak.geojson"
    p.write_text("{bukan json", encoding="utf-8")
    assert inspeksi_file(p).status == DITOLAK


def test_geojson_tanpa_geometri(tmp_path):
    h = inspeksi_file(_tulis_geojson(tmp_path, {"type": "FeatureCollection", "features": []}))
    assert h.status == DITOLAK


def _buat_shapefile(tmp_path, dengan_prj, wkt=""):
    for ekstensi in (".shp", ".shx", ".dbf"):
        (tmp_path / f"blok{ekstensi}").write_bytes(b"")
    if dengan_prj:
        (tmp_path / "blok.prj").write_text(wkt, encoding="utf-8")
    return tmp_path / "blok.shp"


def test_shapefile_tanpa_prj(tmp_path):
    h = inspeksi_file(_buat_shapefile(tmp_path, dengan_prj=False))
    assert h.status == PERLU_KONFIRMASI


def test_shapefile_file_pendamping_hilang(tmp_path):
    (tmp_path / "blok.shp").write_bytes(b"")
    assert inspeksi_file(tmp_path / "blok.shp").status == DITOLAK


def test_shapefile_prj_dengan_authority_epsg(tmp_path):
    wkt = (
        'PROJCS["WGS 84 / UTM zone 48S",GEOGCS["WGS 84",'
        'DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],'
        'PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],'
        'PROJECTION["Transverse_Mercator"],UNIT["metre",1],'
        'AUTHORITY["EPSG","32748"]]'
    )
    h = inspeksi_file(_buat_shapefile(tmp_path, dengan_prj=True, wkt=wkt))
    assert h.status == OK
    assert h.crs == "EPSG:32748"


def test_shapefile_kode_elemen_dalam_tidak_dianggap_crs(tmp_path):
    # Tanpa kode di tingkat atas; satuan "metre" membawa EPSG:9001.
    wkt = (
        'PROJCS["Kustom",GEOGCS["GCS",DATUM["D",SPHEROID["S",6378137,298.25]],'
        'PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],'
        'PROJECTION["Transverse_Mercator"],'
        'UNIT["metre",1,AUTHORITY["EPSG","9001"]]]'
    )
    h = inspeksi_file(_buat_shapefile(tmp_path, dengan_prj=True, wkt=wkt))
    assert h.crs != "EPSG:9001"


def test_shapefile_prj_wkt2_dengan_id(tmp_path):
    wkt = 'PROJCRS["WGS 84 / UTM zone 49S",BASEGEOGCRS["WGS 84"],ID["EPSG",32749]]'
    h = inspeksi_file(_buat_shapefile(tmp_path, dengan_prj=True, wkt=wkt))
    assert h.status == OK
    assert h.crs == "EPSG:32749"


def _buat_gpkg(tmp_path, srs_id, organisasi, kode):
    p = tmp_path / "blok.gpkg"
    db = sqlite3.connect(p)
    db.execute(
        "CREATE TABLE gpkg_spatial_ref_sys (srs_id INTEGER, organization TEXT, "
        "organization_coordsys_id INTEGER)"
    )
    db.execute(
        "CREATE TABLE gpkg_geometry_columns (table_name TEXT, column_name TEXT, "
        "geometry_type_name TEXT, srs_id INTEGER, z INTEGER, m INTEGER)"
    )
    db.execute("INSERT INTO gpkg_spatial_ref_sys VALUES (?, ?, ?)", (srs_id, organisasi, kode))
    db.execute(
        "INSERT INTO gpkg_geometry_columns VALUES ('blok', 'geom', 'POLYGON', ?, 0, 0)",
        (srs_id,),
    )
    db.commit()
    db.close()
    return p


def test_gpkg_dengan_epsg(tmp_path):
    h = inspeksi_file(_buat_gpkg(tmp_path, 32749, "EPSG", 32749))
    assert h.status == OK
    assert h.crs == "EPSG:32749"


def test_gpkg_crs_tidak_terdefinisi(tmp_path):
    h = inspeksi_file(_buat_gpkg(tmp_path, -1, "NONE", -1))
    assert h.status == PERLU_KONFIRMASI


def test_kml_selalu_4326(tmp_path):
    p = tmp_path / "blok.kml"
    p.write_text("<kml/>")
    h = inspeksi_file(p)
    assert h.status == OK and h.crs == "EPSG:4326"


def test_konfirmasi_pengguna(tmp_path):
    h = inspeksi_file(_tulis_geojson(tmp_path, POLIGON_UTM))
    ok = terapkan_konfirmasi(h, "EPSG:32748")
    assert ok.status == OK and ok.crs == "EPSG:32748"


def test_konfirmasi_format_salah(tmp_path):
    h = inspeksi_file(_tulis_geojson(tmp_path, POLIGON_UTM))
    with pytest.raises(ValueError):
        terapkan_konfirmasi(h, "UTM 48S")


def test_file_ditolak_tidak_bisa_dikonfirmasi(tmp_path):
    h = inspeksi_file(tmp_path / "tidak_ada.geojson")
    with pytest.raises(ValueError):
        terapkan_konfirmasi(h, "EPSG:4326")
