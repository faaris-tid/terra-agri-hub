import json

import pytest

pytest.importorskip("pyproj")
pytest.importorskip("shapely")
pytest.importorskip("pyogrio")
gpd = pytest.importorskip("geopandas")

from pyproj import Transformer  # noqa: E402

from terra_geo.inspeksi import OK, PERLU_KONFIRMASI, inspeksi_file  # noqa: E402
from terra_geo.measure import luas_geodesik  # noqa: E402
from terra_geo.vector import ekspor_vektor, reproyeksi_vektor  # noqa: E402

# Kotak 1 km x 1 km pada UTM 48S (sekitar Jakarta).
KOTAK_UTM = [[700000, 9310000], [701000, 9310000], [701000, 9311000],
             [700000, 9311000], [700000, 9310000]]
BOWTIE_DERAJAT = [[106.9, -6.2], [106.91, -6.19], [106.91, -6.2],
                  [106.9, -6.19], [106.9, -6.2]]


def _fitur(koordinat, properti=None, tipe="Polygon"):
    geom_koordinat = [koordinat] if tipe == "Polygon" else koordinat
    return {
        "type": "Feature",
        "properties": properti or {"nama": "B1"},
        "geometry": {"type": tipe, "coordinates": geom_koordinat},
    }


def _tulis_geojson(tmp_path, fitur, nama="masuk.geojson", tambahan=None):
    isi = {"type": "FeatureCollection", "features": fitur}
    if tambahan:
        isi.update(tambahan)
    p = tmp_path / nama
    p.write_text(json.dumps(isi), encoding="utf-8")
    return p


def _hasil_4326(tmp_path):
    """GeoJSON EPSG:4326 hasil G2 dari kotak UTM, dipakai sebagai masukan G5."""
    masuk = _tulis_geojson(tmp_path, [_fitur(KOTAK_UTM)])
    keluar = tmp_path / "blok_4326.geojson"
    reproyeksi_vektor(masuk, "EPSG:32748", keluar)
    return keluar


# ---------------------------------------------------------------- G2

def test_g2_posisi_dan_luas_setelah_reproyeksi(tmp_path):
    masuk = _tulis_geojson(tmp_path, [_fitur(KOTAK_UTM)])
    keluar = tmp_path / "keluar.geojson"
    ringkasan = reproyeksi_vektor(masuk, "EPSG:32748", keluar)

    data = json.loads(keluar.read_text(encoding="utf-8"))
    geom = data["features"][0]["geometry"]
    lon, lat = geom["coordinates"][0][0][:2]

    tf = Transformer.from_crs("EPSG:32748", "EPSG:4326", always_xy=True)
    lon_acuan, lat_acuan = tf.transform(700000, 9310000)
    assert lon == pytest.approx(lon_acuan, abs=1e-6)
    assert lat == pytest.approx(lat_acuan, abs=1e-6)

    # Luas tanah kotak 1 km UTM mendekati 100 ha.
    assert luas_geodesik(geom).hektar == pytest.approx(100.0, rel=0.002)
    assert ringkasan.crs_tujuan == "EPSG:4326"
    assert ringkasan.jumlah_fitur == 1


def test_g2_ringkasan_siap_untuk_import_log(tmp_path):
    masuk = _tulis_geojson(tmp_path, [_fitur(KOTAK_UTM)])
    r = reproyeksi_vektor(masuk, "EPSG:32748", tmp_path / "keluar.geojson")
    assert r.crs_sumber == "EPSG:32748"
    assert r.transformasi and "tanpa transformasi" not in r.transformasi
    assert r.jumlah_geometri_diperbaiki == 0
    assert r.jumlah_geometri_kosong == 0


def test_g2_crs_bentrok_dengan_deklarasi_file_ditolak(tmp_path):
    masuk = _tulis_geojson(
        tmp_path, [_fitur(KOTAK_UTM)],
        tambahan={"crs": {"type": "name",
                          "properties": {"name": "urn:ogc:def:crs:EPSG::32748"}}},
    )
    with pytest.raises(ValueError, match="berbeda"):
        reproyeksi_vektor(masuk, "EPSG:32749", tmp_path / "keluar.geojson")


def test_g2_file_keluaran_tidak_boleh_sama_dengan_masukan(tmp_path):
    masuk = _tulis_geojson(tmp_path, [_fitur(KOTAK_UTM)])
    with pytest.raises(ValueError, match="sama"):
        reproyeksi_vektor(masuk, "EPSG:32748", masuk)


def test_g2_geometri_tidak_valid_diperbaiki_dan_dihitung(tmp_path):
    masuk = _tulis_geojson(tmp_path, [_fitur(BOWTIE_DERAJAT)])
    r = reproyeksi_vektor(masuk, "EPSG:4326", tmp_path / "keluar.geojson")
    assert r.jumlah_geometri_diperbaiki == 1


def test_g2_file_tidak_ada_ditolak(tmp_path):
    with pytest.raises(ValueError, match="tidak bisa diimpor"):
        reproyeksi_vektor(tmp_path / "tidak_ada.geojson", "EPSG:32748",
                          tmp_path / "keluar.geojson")


def test_g2_format_crs_salah(tmp_path):
    masuk = _tulis_geojson(tmp_path, [_fitur(KOTAK_UTM)])
    with pytest.raises(ValueError, match="CRS sumber"):
        reproyeksi_vektor(masuk, "UTM 48S", tmp_path / "keluar.geojson")


# ---------------------------------------------------------------- G5

def test_g5_geopackage_terbaca_g1_dengan_crs_benar(tmp_path):
    sumber = _hasil_4326(tmp_path)
    keluar = tmp_path / "blok.gpkg"
    r = ekspor_vektor(sumber, "gpkg", "EPSG:32748", keluar)

    assert r.crs_tujuan == "EPSG:32748" and r.jumlah_fitur == 1
    h = inspeksi_file(keluar)
    assert h.status == OK
    assert h.crs == "EPSG:32748"


def test_g5_shapefile_kembali_ke_koordinat_utm_semula(tmp_path):
    sumber = _hasil_4326(tmp_path)
    keluar = tmp_path / "blok.shp"
    ekspor_vektor(sumber, "shapefile", "EPSG:32748", keluar)

    assert keluar.with_suffix(".prj").exists()
    gdf = gpd.read_file(keluar, engine="pyogrio")
    xmin, ymin, xmax, ymax = gdf.total_bounds
    # Pergi-pulang 32748 -> 4326 -> 32748 harus kembali ke titik semula.
    assert xmin == pytest.approx(700000, abs=0.05)
    assert ymin == pytest.approx(9310000, abs=0.05)
    assert xmax == pytest.approx(701000, abs=0.05)
    assert ymax == pytest.approx(9311000, abs=0.05)


def test_g5_shapefile_hasil_dibaca_g1_tanpa_kode_salah(tmp_path):
    sumber = _hasil_4326(tmp_path)
    keluar = tmp_path / "blok.shp"
    ekspor_vektor(sumber, "shapefile", "EPSG:32748", keluar)

    h = inspeksi_file(keluar)
    # .prj buatan GDAL bergaya Esri; boleh dikenali atau diminta konfirmasi,
    # tetapi tidak boleh salah kode.
    assert h.status in (OK, PERLU_KONFIRMASI)
    if h.status == OK:
        assert h.crs == "EPSG:32748"


def test_g5_shapefile_geometri_campuran_ditolak(tmp_path):
    sumber = _tulis_geojson(tmp_path, [
        _fitur(BOWTIE_DERAJAT[:3] + [BOWTIE_DERAJAT[0]]),
        {"type": "Feature", "properties": {"nama": "jalan"},
         "geometry": {"type": "LineString",
                      "coordinates": [[106.9, -6.2], [106.91, -6.2]]}},
    ])
    with pytest.raises(ValueError, match="satu jenis geometri"):
        ekspor_vektor(sumber, "shapefile", "EPSG:4326", tmp_path / "campur.shp")


def test_g5_nama_kolom_panjang_dicatat_untuk_shapefile(tmp_path):
    sumber = _tulis_geojson(tmp_path, [
        _fitur(BOWTIE_DERAJAT[:3] + [BOWTIE_DERAJAT[0]],
               properti={"nama_blok_lengkap": "B1"}),
    ])
    r = ekspor_vektor(sumber, "shapefile", "EPSG:4326", tmp_path / "blok.shp")
    assert any("nama_blok_lengkap" in c for c in r.catatan)


def test_g5_format_tidak_dikenal(tmp_path):
    sumber = _hasil_4326(tmp_path)
    with pytest.raises(ValueError, match="tidak didukung"):
        ekspor_vektor(sumber, "dxf", "EPSG:4326", tmp_path / "blok.dxf")


def test_g5_masukan_bukan_4326_ditolak(tmp_path):
    sumber = _hasil_4326(tmp_path)
    gpkg = tmp_path / "utm.gpkg"
    ekspor_vektor(sumber, "gpkg", "EPSG:32748", gpkg)
    with pytest.raises(ValueError, match="EPSG:4326"):
        ekspor_vektor(gpkg, "geojson", "EPSG:4326", tmp_path / "balik.geojson")
