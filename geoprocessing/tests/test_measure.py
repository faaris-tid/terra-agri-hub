import pytest

pytest.importorskip("pyproj")

from pyproj import Transformer  # noqa: E402

from terra_geo.measure import (  # noqa: E402
    bandingkan_luas,
    epsg_utm,
    luas_geodesik,
    luas_utm,
    panjang_geodesik,
    zona_utm_dari_geometri,
)


def _kotak_utm(x0, y0, sisi, kode_epsg):
    """Kotak sisi x sisi meter pada UTM, diubah ke [lon, lat]."""
    tf = Transformer.from_crs(kode_epsg, "EPSG:4326", always_xy=True)
    sudut = [(x0, y0), (x0 + sisi, y0), (x0 + sisi, y0 + sisi), (x0, y0 + sisi), (x0, y0)]
    return {
        "type": "Polygon",
        "coordinates": [[list(tf.transform(x, y)) for x, y in sudut]],
    }


def test_epsg_utm():
    assert epsg_utm(48, "S") == "EPSG:32748"
    assert epsg_utm(49, "N") == "EPSG:32649"


def test_zona_di_luar_dukungan():
    with pytest.raises(ValueError):
        epsg_utm(33, "S")


def test_zona_dari_geometri_jakarta():
    g = _kotak_utm(700000, 9310000, 1000, "EPSG:32748")
    zona, belahan, catatan = zona_utm_dari_geometri(g)
    assert (zona, belahan) == (48, "S")
    assert catatan == ""


def test_luas_kotak_1_km_mendekati_100_ha():
    g = _kotak_utm(700000, 9310000, 1000, "EPSG:32748")
    ha = luas_geodesik(g).hektar
    # Faktor skala UTM membuat luas tanah sedikit berbeda dari luas grid.
    assert ha == pytest.approx(100.0, rel=0.002)


def test_geodesik_dan_utm_sepakat_untuk_blok_kecil():
    g = _kotak_utm(700000, 9310000, 1000, "EPSG:32748")
    hasil = bandingkan_luas(g)
    assert abs(hasil["selisih_persen"]) < 0.2
    assert hasil["crs_utm"] == "EPSG:32748"


def test_lubang_dikurangkan():
    luar = _kotak_utm(700000, 9310000, 1000, "EPSG:32748")["coordinates"][0]
    lubang = _kotak_utm(700400, 9310400, 200, "EPSG:32748")["coordinates"][0]
    penuh = luas_geodesik({"type": "Polygon", "coordinates": [luar]}).nilai
    berlubang = luas_geodesik({"type": "Polygon", "coordinates": [luar, lubang]}).nilai
    assert penuh - berlubang == pytest.approx(200 * 200, rel=0.01)


def test_multipolygon_dijumlahkan():
    a = _kotak_utm(700000, 9310000, 500, "EPSG:32748")["coordinates"]
    b = _kotak_utm(701000, 9310000, 500, "EPSG:32748")["coordinates"]
    gabungan = {"type": "MultiPolygon", "coordinates": [a, b]}
    satu = luas_geodesik({"type": "Polygon", "coordinates": a}).nilai
    assert luas_geodesik(gabungan).nilai == pytest.approx(2 * satu, rel=0.001)


def test_luas_utm_mengembalikan_metode_dan_crs():
    g = _kotak_utm(700000, 9310000, 1000, "EPSG:32748")
    h = luas_utm(g, 48, "S")
    assert h.metode == "utm_planar" and h.crs == "EPSG:32748"
    assert h.hektar == pytest.approx(100.0, rel=0.001)


def test_koordinat_utm_ditolak_sebagai_masukan_derajat():
    g = {"type": "Polygon", "coordinates": [[[700000, 9310000], [700100, 9310000],
                                              [700100, 9310100], [700000, 9310000]]]}
    with pytest.raises(ValueError):
        luas_geodesik(g)


def test_jenis_geometri_salah():
    with pytest.raises(ValueError):
        luas_geodesik({"type": "LineString", "coordinates": [[106, -6], [107, -6]]})


def test_panjang_satu_derajat_lintang_sekitar_111_km():
    garis = {"type": "LineString", "coordinates": [[106.0, -6.0], [106.0, -5.0]]}
    h = panjang_geodesik(garis)
    assert h.satuan == "m" and h.metode == "geodesik_wgs84"
    assert h.nilai == pytest.approx(110_600, rel=0.01)
