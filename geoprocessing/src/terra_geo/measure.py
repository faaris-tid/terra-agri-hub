"""G4: pengukuran luas dan panjang.

Metode utama: geodesik pada elipsoid WGS84 (``pyproj.Geod``). Metode
pembanding: luas pada proyeksi UTM zona lokal. Setiap hasil membawa
metode dan CRS yang dipakai (spesifikasi, aturan kualitas 2).

Masukan geometri berupa dict gaya GeoJSON dalam EPSG:4326 dengan urutan
[lon, lat]. Jenis yang didukung: Polygon, MultiPolygon, LineString,
MultiLineString. Satuan hasil: meter persegi dan meter.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

Belahan = Literal["N", "S"]

ZONA_UTM_DIDUKUNG = range(46, 55)  # 46 sampai 54, sesuai spesifikasi tahap 1
_M2_PER_HA = 10_000.0


@dataclass(frozen=True)
class HasilUkur:
    nilai: float
    satuan: str  # "m2" atau "m"
    metode: str  # "geodesik_wgs84" atau "utm_planar"
    crs: str  # CRS tempat hitungan dilakukan
    catatan: str = ""

    @property
    def hektar(self) -> float:
        if self.satuan != "m2":
            raise ValueError("Konversi hektar hanya untuk luas.")
        return self.nilai / _M2_PER_HA


# --------------------------------------------------------------------------
# Utilitas
# --------------------------------------------------------------------------

def _geod():
    try:
        from pyproj import Geod
    except ImportError as e:
        raise RuntimeError("Pengukuran membutuhkan 'pyproj'.") from e
    return Geod(ellps="WGS84")


def _periksa_posisi(lon: float, lat: float) -> None:
    if not (-180 <= lon <= 180 and -90 <= lat <= 90):
        raise ValueError(
            f"Koordinat ({lon}, {lat}) di luar rentang derajat. "
            "Geometri harus dalam EPSG:4326 dengan urutan [lon, lat]."
        )


def _cincin(koordinat) -> tuple[list[float], list[float]]:
    lons, lats = [], []
    for posisi in koordinat:
        lon, lat = float(posisi[0]), float(posisi[1])
        _periksa_posisi(lon, lat)
        lons.append(lon)
        lats.append(lat)
    if len(lons) < 4:
        raise ValueError("Cincin poligon butuh sedikitnya 4 titik (termasuk penutup).")
    return lons, lats


def _poligon_list(geometri: dict) -> list[list]:
    """Daftar poligon; tiap poligon = [cincin_luar, *lubang]."""
    tipe = geometri.get("type")
    if tipe == "Polygon":
        return [geometri["coordinates"]]
    if tipe == "MultiPolygon":
        return list(geometri["coordinates"])
    raise ValueError(f"Luas hanya untuk Polygon/MultiPolygon, bukan {tipe!r}.")


def _garis_list(geometri: dict) -> list[list]:
    tipe = geometri.get("type")
    if tipe == "LineString":
        return [geometri["coordinates"]]
    if tipe == "MultiLineString":
        return list(geometri["coordinates"])
    raise ValueError(f"Panjang hanya untuk LineString/MultiLineString, bukan {tipe!r}.")


def _semua_posisi(geometri: dict):
    def telusur(c):
        if c and isinstance(c[0], (int, float)):
            yield c
        else:
            for bagian in c:
                yield from telusur(bagian)

    yield from telusur(geometri["coordinates"])


def _luas_planar(lons: list[float], lats: list[float]) -> float:
    """Luas cincin dengan rumus tali sepatu (shoelace), selalu positif."""
    n = len(lons)
    s = 0.0
    for i in range(n - 1):
        s += lons[i] * lats[i + 1] - lons[i + 1] * lats[i]
    return abs(s) / 2.0


# --------------------------------------------------------------------------
# Zona UTM
# --------------------------------------------------------------------------

def epsg_utm(zona: int, belahan: Belahan) -> str:
    """Kode EPSG UTM WGS84: 326xx untuk utara, 327xx untuk selatan."""
    if zona not in ZONA_UTM_DIDUKUNG:
        raise ValueError(
            f"Zona UTM {zona} di luar zona yang didukung ({ZONA_UTM_DIDUKUNG.start}"
            f"-{ZONA_UTM_DIDUKUNG.stop - 1})."
        )
    if belahan not in ("N", "S"):
        raise ValueError("Belahan harus 'N' atau 'S'.")
    return f"EPSG:{(32600 if belahan == 'N' else 32700) + zona}"


def zona_utm_dari_geometri(geometri: dict) -> tuple[int, Belahan, str]:
    """Zona dan belahan dari titik tengah kotak batas geometri.

    Mengembalikan (zona, belahan, catatan). Catatan terisi bila geometri
    melintasi batas zona, sehingga luas UTM kurang bisa dipercaya.
    """
    posisi = list(_semua_posisi(geometri))
    lons = [float(x[0]) for x in posisi]
    lats = [float(x[1]) for x in posisi]
    for lon, lat in zip(lons, lats):
        _periksa_posisi(lon, lat)

    def zona_dari(lon: float) -> int:
        return int((lon + 180.0) // 6.0) + 1

    pusat_lon = (min(lons) + max(lons)) / 2.0
    pusat_lat = (min(lats) + max(lats)) / 2.0
    zona = zona_dari(pusat_lon)
    belahan: Belahan = "N" if pusat_lat >= 0 else "S"

    catatan = ""
    if zona_dari(min(lons)) != zona_dari(max(lons)):
        catatan = "Geometri melintasi batas zona UTM; luas UTM kurang akurat."
    return zona, belahan, catatan


# --------------------------------------------------------------------------
# Luas
# --------------------------------------------------------------------------

def luas_geodesik(geometri: dict) -> HasilUkur:
    """Luas geodesik pada elipsoid WGS84, lubang poligon dikurangkan."""
    geod = _geod()
    total = 0.0
    for poligon in _poligon_list(geometri):
        luar, *lubang = poligon
        lons, lats = _cincin(luar)
        luas = abs(geod.polygon_area_perimeter(lons, lats)[0])
        for l in lubang:
            ll, la = _cincin(l)
            luas -= abs(geod.polygon_area_perimeter(ll, la)[0])
        total += luas
    return HasilUkur(total, "m2", "geodesik_wgs84", "EPSG:4326 (elipsoid WGS84)")


def luas_utm(geometri: dict, zona: int, belahan: Belahan) -> HasilUkur:
    """Luas pada proyeksi UTM zona tertentu (luas planar pada bidang proyeksi)."""
    try:
        from pyproj import Transformer
    except ImportError as e:
        raise RuntimeError("Pengukuran membutuhkan 'pyproj'.") from e

    kode = epsg_utm(zona, belahan)
    tf = Transformer.from_crs("EPSG:4326", kode, always_xy=True)

    def proyeksi(cincin_koordinat) -> float:
        lons, lats = _cincin(cincin_koordinat)
        xs, ys = tf.transform(lons, lats)
        return _luas_planar(list(xs), list(ys))

    total = 0.0
    for poligon in _poligon_list(geometri):
        luar, *lubang = poligon
        luas = proyeksi(luar) - sum(proyeksi(l) for l in lubang)
        total += luas
    return HasilUkur(total, "m2", "utm_planar", kode)


def bandingkan_luas(geometri: dict) -> dict:
    """Luas geodesik dan UTM (zona otomatis) beserta selisih relatifnya."""
    zona, belahan, catatan = zona_utm_dari_geometri(geometri)
    geodesik = luas_geodesik(geometri)
    utm = luas_utm(geometri, zona, belahan)
    selisih = (utm.nilai - geodesik.nilai) / geodesik.nilai * 100.0 if geodesik.nilai else 0.0
    return {
        "geodesik_ha": geodesik.hektar,
        "utm_ha": utm.hektar,
        "selisih_persen": selisih,
        "crs_utm": utm.crs,
        "catatan": catatan,
    }


# --------------------------------------------------------------------------
# Panjang
# --------------------------------------------------------------------------

def panjang_geodesik(geometri: dict) -> HasilUkur:
    """Panjang garis geodesik pada elipsoid WGS84, dalam meter."""
    geod = _geod()
    total = 0.0
    for garis in _garis_list(geometri):
        lons, lats = [], []
        for posisi in garis:
            lon, lat = float(posisi[0]), float(posisi[1])
            _periksa_posisi(lon, lat)
            lons.append(lon)
            lats.append(lat)
        if len(lons) < 2:
            raise ValueError("Garis butuh sedikitnya 2 titik.")
        total += geod.line_length(lons, lats)
    return HasilUkur(total, "m", "geodesik_wgs84", "EPSG:4326 (elipsoid WGS84)")
