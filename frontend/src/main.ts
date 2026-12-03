import "./style.css";
import "ol/ol.css";

import proj4 from "proj4";
import { register } from "ol/proj/proj4";
import { get as getProjection } from "ol/proj";
import Map from "ol/Map";
import View from "ol/View";
import TileLayer from "ol/layer/Tile";
import OSM from "ol/source/OSM";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import GeoJSON from "ol/format/GeoJSON";
import WebGLTileLayer from "ol/layer/WebGLTile";
import GeoTIFFSource from "ol/source/GeoTIFF";
import { Style, Fill, Stroke } from "ol/style";
import Geometry from "ol/geom/Geometry";

// --- BAGIAN 1: KONEKSI API BACKEND (FASTAPI) ---
const API_URL = "http://127.0.0.1:8000/api/geo";
const FILE_ORIGIN = "http://127.0.0.1:8000";

interface HasilInspeksi {
  file_id: string;
  jenis: "vektor" | "raster" | "tidak_dikenal";
  format: string;
  status: "ok" | "perlu_konfirmasi" | "ditolak";
  crs: string;
  masalah: string[];
}

async function inspeksiFile(file: File): Promise<HasilInspeksi> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_URL}/inspeksi`, { method: "POST", body: fd });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

async function konfirmasiCRS(fileId: string, crs: string): Promise<HasilInspeksi> {
  const res = await fetch(`${API_URL}/konfirmasi-crs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId, crs }),
  });
  if (!res.ok) throw new Error((await res.json()).detail);
  return res.json();
}

async function imporVektor(fileId: string, crsSumber: string) {
  const res = await fetch(`${API_URL}/impor-vektor`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId, crs_sumber: crsSumber }),
  });
  if (!res.ok) throw new Error((await res.json()).detail);
  return res.json();
}

async function mulaiCOG(fileId: string, jenis: "ortho" | "dsm", crsSumber: string) {
  const res = await fetch(`${API_URL}/impor-raster`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId, jenis, crs_sumber: crsSumber }),
  });
  if (!res.ok) throw new Error((await res.json()).detail);
  return res.json();
}

async function cekStatusCOG(jobId: string) {
  const res = await fetch(`${API_URL}/impor-raster/${jobId}`);
  if (!res.ok) throw new Error((await res.json()).detail);
  return res.json();
}

async function ukurGeometri(geometri: object) {
  const res = await fetch(`${API_URL}/ukur`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ geometri }),
  });
  if (!res.ok) throw new Error((await res.json()).detail);
  return res.json();
}

async function eksporVektor(
  fileId: string,
  format: "geojson" | "shapefile" | "gpkg",
  crsTujuan: string
) {
  const res = await fetch(`${API_URL}/ekspor`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId, format, crs_tujuan: crsTujuan }),
  });
  if (!res.ok) throw new Error((await res.json()).detail);

  const catatan = res.headers.get("X-Catatan-Ekspor") ?? "";
  const blob = await res.blob();
  const ext = format === "shapefile" ? "zip" : format;
  return { blob, filename: `ekspor_blok.${ext}`, catatan };
}

// --- BAGIAN 2: PETA OPENLAYERS & DATA FRAME CRS ---
for (let z = 46; z <= 54; z++) {
  proj4.defs(`EPSG:327${z}`, `+proj=utm +zone=${z} +south +datum=WGS84 +units=m +no_defs +type=crs`);
  proj4.defs(`EPSG:326${z}`, `+proj=utm +zone=${z} +datum=WGS84 +units=m +no_defs +type=crs`);
}
register(proj4);

const map = new Map({
  target: "map",
  layers: [
    new TileLayer({
      source: new OSM(),
    }),
  ],
  view: new View({
    projection: "EPSG:3857",
    center: proj4("EPSG:4326", "EPSG:3857", [117.5, -1.5]),
    zoom: 5,
  }),
});

const crsSelect = document.getElementById("crs-select") as HTMLSelectElement;
const customEpsgInput = document.getElementById("custom-epsg-input") as HTMLInputElement;
const applyEpsgBtn = document.getElementById("apply-epsg-btn") as HTMLButtonElement;
const activeCrsLabel = document.getElementById("active-crs-label")!;
const mouseCoordsLabel = document.getElementById("mouse-coords")!;
const statusMsg = document.getElementById("status-msg")!;

function gantiCRS(kodeRaw: string) {
  const kode = kodeRaw.trim().toUpperCase().startsWith("EPSG:")
    ? kodeRaw.trim().toUpperCase()
    : `EPSG:${kodeRaw.trim()}`;

  const projBaru = getProjection(kode);
  if (!projBaru) {
    statusMsg.textContent = `Kode ${kode} belum terdaftar.`;
    return;
  }

  const viewLama = map.getView();
  const centerLama = viewLama.getCenter();
  const zoomLama = viewLama.getZoom();

  map.setView(
    new View({
      projection: projBaru,
      center: centerLama ? proj4(viewLama.getProjection().getCode(), kode, centerLama) : undefined,
      zoom: zoomLama ?? 5,
    })
  );

  activeCrsLabel.textContent = `CRS Aktif: ${kode}`;
  statusMsg.textContent = "";
}

crsSelect.addEventListener("change", () => gantiCRS(crsSelect.value));
applyEpsgBtn.addEventListener("click", () => gantiCRS(customEpsgInput.value));

map.on("pointermove", (evt) => {
  const projKode = map.getView().getProjection().getCode();
  const [x, y] = evt.coordinate;
  if (projKode === "EPSG:4326") {
    mouseCoordsLabel.textContent = `Lon: ${x.toFixed(6)}°, Lat: ${y.toFixed(6)}°`;
  } else {
    mouseCoordsLabel.textContent = `E: ${x.toFixed(2)} m, N: ${y.toFixed(2)} m`;
  }
});

// Klik poligon di peta untuk menghitung luas geodesik (G4)
map.on("singleclick", async (evt) => {
  map.forEachFeatureAtPixel(evt.pixel, async (feature) => {
    const geom = feature.getGeometry();
    if (!(geom instanceof Geometry)) return;

    const geom4326 = geom.clone();
    geom4326.transform(map.getView().getProjection(), "EPSG:4326");
    const geojsonGeom = new GeoJSON().writeGeometryObject(geom4326);

    try {
      const hasilUkur = await ukurGeometri(geojsonGeom);
      if (hasilUkur.hektar !== undefined) {
        statusMsg.textContent = `Luas Blok (G4): ${hasilUkur.hektar.toFixed(2)} ha (${hasilUkur.metode}, ${hasilUkur.crs})`;
      } else {
        statusMsg.textContent = `Panjang (G4): ${hasilUkur.nilai.toFixed(2)} m (${hasilUkur.metode})`;
      }
    } catch (err) {
      statusMsg.textContent = `Gagal ukur: ${(err as Error).message}`;
    }
    return true;
  });
});

// --- BAGIAN 3: PANEL DRAWER GEOPROCESSING (G1 - G5) ---
const navWebgis = document.getElementById("nav-webgis")!;
const navGeoprocess = document.getElementById("nav-geoprocess")!;
const gpDrawer = document.getElementById("geoprocess-drawer")!;
const closeGpBtn = document.getElementById("close-gp-btn")!;

const gpFileInput = document.getElementById("gp-file") as HTMLInputElement;
const gpInfo = document.getElementById("gp-info")!;
const gpOpsiBox = document.getElementById("gp-opsi-box")!;
const gpCrsSelect = document.getElementById("gp-crs") as HTMLSelectElement;
const gpRasterTypeBox = document.getElementById("gp-raster-type-box")!;
const gpRasterTypeSelect = document.getElementById("gp-raster-type") as HTMLSelectElement;
const gpRunBtn = document.getElementById("gp-run-btn") as HTMLButtonElement;

const gpEksporBox = document.getElementById("gp-ekspor-box")!;
const gpEksporFormat = document.getElementById("gp-ekspor-format") as HTMLSelectElement;
const gpEksporCrs = document.getElementById("gp-ekspor-crs") as HTMLSelectElement;
const gpEksporBtn = document.getElementById("gp-ekspor-btn") as HTMLButtonElement;
const gpEksporCatatan = document.getElementById("gp-ekspor-catatan")!;

let inspeksiAktif: HasilInspeksi | null = null;
let lastVektorFileId: string | null = null;

const webgisFrame = document.getElementById("webgis-frame") as HTMLElement;
const mapFrame = document.querySelector(".map-frame") as HTMLElement;

function bukaDrawerGP(buka: boolean) {
  webgisFrame.style.display = buka ? "none" : "block";
  mapFrame.style.display = buka ? "block" : "none";
  gpDrawer.style.display = buka ? "block" : "none";
  navGeoprocess.classList.toggle("active", buka);
  navWebgis.classList.toggle("active", !buka);
  if (buka) map.updateSize();
}

navGeoprocess.addEventListener("click", (e) => {
  e.preventDefault();
  bukaDrawerGP(gpDrawer.style.display === "none");
});

navWebgis.addEventListener("click", (e) => {
  e.preventDefault();
  bukaDrawerGP(false);
});

closeGpBtn.addEventListener("click", () => bukaDrawerGP(false));

gpFileInput.addEventListener("change", async () => {
  const file = gpFileInput.files?.[0];
  if (!file) return;

  gpInfo.textContent = "Memeriksa file & membaca metadata CRS...";
  gpOpsiBox.style.display = "none";

  try {
    const hasil = await inspeksiFile(file);
    inspeksiAktif = hasil;

    if (hasil.status === "ditolak") {
      gpInfo.innerHTML = `<span style="color:#dc2626;">Ditolak: ${hasil.masalah.join("; ")}</span>`;
      return;
    }

    if (hasil.status === "perlu_konfirmasi") {
      gpInfo.innerHTML = `<span style="color:#d97706;">Perlu konfirmasi CRS (${hasil.format}): pilih CRS sumber di bawah.</span>`;
    } else {
      gpInfo.innerHTML = `<span style="color:#15803d;">Valid (${hasil.format}): CRS terdeteksi <b>${hasil.crs}</b></span>`;
      if (hasil.crs) {
        if (![...gpCrsSelect.options].some((o) => o.value === hasil.crs)) {
          gpCrsSelect.add(new Option(hasil.crs, hasil.crs));
        }
        gpCrsSelect.value = hasil.crs;
      }
    }

    gpRasterTypeBox.style.display = hasil.jenis === "raster" ? "block" : "none";
    gpOpsiBox.style.display = "block";
  } catch (err) {
    gpInfo.innerHTML = `<span style="color:#dc2626;">Error: ${(err as Error).message}</span>`;
  }
});

gpRunBtn.addEventListener("click", async () => {
  if (!inspeksiAktif) return;
  const crsDipilih = gpCrsSelect.value;

  try {
    if (inspeksiAktif.status === "perlu_konfirmasi") {
      inspeksiAktif = await konfirmasiCRS(inspeksiAktif.file_id, crsDipilih);
    }

    if (inspeksiAktif.jenis === "vektor") {
      gpInfo.textContent = "Mereproyeksikan vektor ke EPSG:4326...";
      const hasilG2 = await imporVektor(inspeksiAktif.file_id, crsDipilih);

      const fitur = new GeoJSON().readFeatures(hasilG2.geojson, {
        dataProjection: "EPSG:4326",
        featureProjection: map.getView().getProjection(),
      });

      const layerVektor = new VectorLayer({
        source: new VectorSource({ features: fitur }),
        style: new Style({
          fill: new Fill({ color: "rgba(34, 197, 94, 0.25)" }),
          stroke: new Stroke({ color: "#15803d", width: 2 }),
        }),
      });

      map.addLayer(layerVektor);
      const extent = layerVektor.getSource()?.getExtent();
      if (extent && extent[0] !== Infinity) {
        map.getView().fit(extent, { padding: [50, 50, 50, 50], duration: 500 });
      }

      lastVektorFileId = inspeksiAktif.file_id;
      gpEksporBox.style.display = "block";
      gpInfo.innerHTML = `<span style="color:#15803d;">Selesai! ${hasilG2.ringkasan.jumlah_fitur} fitur tampil di peta. Klik poligon untuk ukur luas.</span>`;
    } else if (inspeksiAktif.jenis === "raster") {
      const jenis = gpRasterTypeSelect.value as "ortho" | "dsm";
      gpInfo.textContent = "Mengonversi GeoTIFF ke COG...";
      const job = await mulaiCOG(inspeksiAktif.file_id, jenis, crsDipilih);

      const timer = window.setInterval(async () => {
        const st = await cekStatusCOG(job.job_id);
        gpInfo.textContent = `Status COG: ${st.status.toUpperCase()}...`;

        if (st.status === "selesai" && st.cog_url) {
          window.clearInterval(timer);
          const cogSource = new GeoTIFFSource({
            sources: [{ url: `${FILE_ORIGIN}${st.cog_url}` }],
          });
          const cogLayer = new WebGLTileLayer({ source: cogSource });
          map.addLayer(cogLayer);

          cogSource.getView().then((v) => {
            if (v.extent) map.getView().fit(v.extent, { duration: 500 });
          });

          gpInfo.innerHTML = `<span style="color:#15803d;">Ortho/DSM COG selesai & dimuat ke peta!</span>`;
        } else if (st.status === "gagal") {
          window.clearInterval(timer);
          gpInfo.innerHTML = `<span style="color:#dc2626;">Gagal COG: ${st.error}</span>`;
        }
      }, 1500);
    }
  } catch (err) {
    gpInfo.innerHTML = `<span style="color:#dc2626;">Error: ${(err as Error).message}</span>`;
  }
});

gpEksporBtn.addEventListener("click", async () => {
  if (!lastVektorFileId) return;
  const format = gpEksporFormat.value as "geojson" | "shapefile" | "gpkg";
  const crsTujuan = gpEksporCrs.value;

  try {
    const { blob, filename, catatan } = await eksporVektor(lastVektorFileId, format, crsTujuan);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    gpEksporCatatan.textContent = catatan ? `Catatan: ${catatan}` : "Berhasil diunduh.";
  } catch (err) {
    gpEksporCatatan.textContent = `Gagal ekspor: ${(err as Error).message}`;
  }
});
