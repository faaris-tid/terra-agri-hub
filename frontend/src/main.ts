import './style.css';
import Map from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import OSM from 'ol/source/OSM';
import { get as getProjection, transform, transformExtent } from 'ol/proj';
import { register } from 'ol/proj/proj4';
import proj4 from 'proj4';
import { ScaleLine, defaults as defaultControls } from 'ol/control';

// 1. Daftarkan definisi UTM WGS84 Zona 46-54 (Utara & Selatan) ke proj4
for (let zone = 46; zone <= 54; zone++) {
  // Selatan (EPSG:32746 - 32754)
  proj4.defs(
    `EPSG:327${zone}`,
    `+proj=utm +zone=${zone} +south +datum=WGS84 +units=m +no_defs`
  );
  // Utara (EPSG:32646 - 32654)
  proj4.defs(
    `EPSG:326${zone}`,
    `+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs`
  );
}
register(proj4);

// 2. Inisialisasi Basemap OSM (otomatis mendukung reproyeksi on-the-fly di OpenLayers)
const osmLayer = new TileLayer({
  source: new OSM(),
});

// Posisi awal: Wilayah Indonesia (Kalimantan / Sumatra tengah)
const initialCenter4326 = [113.9, -1.5];

const map = new Map({
  target: 'map',
  layers: [osmLayer],
  controls: defaultControls().extend([
    new ScaleLine({ units: 'metric' }),
  ]),
  view: new View({
    projection: 'EPSG:3857',
    center: transform(initialCenter4326, 'EPSG:4326', 'EPSG:3857'),
    zoom: 5,
  }),
});

// Elemen UI
const crsSelect = document.getElementById('crs-select') as HTMLSelectElement;
const customInput = document.getElementById('custom-epsg-input') as HTMLInputElement;
const applyBtn = document.getElementById('apply-epsg-btn') as HTMLButtonElement;
const statusMsg = document.getElementById('status-msg') as HTMLDivElement;
const activeCrsLabel = document.getElementById('active-crs-label') as HTMLSpanElement;
const mouseCoords = document.getElementById('mouse-coords') as HTMLSpanElement;

// 3. Fungsi Ganti Data Frame CRS (ala ArcMap) tanpa kehilangan posisi pandang
function changeDataFrameCRS(targetEpsg: string) {
  statusMsg.textContent = '';
  const targetProj = getProjection(targetEpsg);

  if (!targetProj) {
    statusMsg.textContent = `Kode ${targetEpsg} belum terdaftar.`;
    return;
  }

  const currentView = map.getView();
  const currentProj = currentView.getProjection();
  const currentExtent = currentView.calculateExtent(map.getSize());

  // Transformasi area pandang saat ini ke CRS baru
  const newExtent = transformExtent(currentExtent, currentProj, targetProj);

  const newView = new View({
    projection: targetProj,
  });

  map.setView(newView);
  newView.fit(newExtent, { size: map.getSize() });

  activeCrsLabel.textContent = `CRS Aktif: ${targetEpsg} (${targetProj.getUnits()})`;
}

// Event dropdown CRS
crsSelect.addEventListener('change', () => {
  changeDataFrameCRS(crsSelect.value);
});

// Event input kode EPSG manual (mengambil definisi dari epsg.io bila belum ada)
applyBtn.addEventListener('click', async () => {
  const raw = customInput.value.trim().toUpperCase();
  if (!raw) return;
  const code = raw.startsWith('EPSG:') ? raw : `EPSG:${raw}`;
  const numericCode = code.replace('EPSG:', '');

  if (getProjection(code)) {
    changeDataFrameCRS(code);
    return;
  }

  statusMsg.style.color = '#2563eb';
  statusMsg.textContent = `Mencari definisi ${code}...`;

  try {
    const res = await fetch(`https://epsg.io/${numericCode}.proj4`);
    if (!res.ok) throw new Error('Tidak ditemukan');
    const proj4Def = await res.text();
    if (!proj4Def.startsWith('+proj')) throw new Error('Format tidak valid');

    proj4.defs(code, proj4Def);
    register(proj4);
    statusMsg.style.color = '#166534';
    statusMsg.textContent = `${code} berhasil dimuat.`;
    changeDataFrameCRS(code);
  } catch {
    statusMsg.style.color = '#dc2626';
    statusMsg.textContent = `Gagal memuat ${code}. Periksa nomor EPSG.`;
  }
});

// 4. Pembacaan Koordinat Kursor Real-time sesuai Data Frame CRS aktif
map.on('pointermove', (evt) => {
  if (evt.dragging) return;
  const activeProj = map.getView().getProjection();
  const units = activeProj.getUnits();
  const [x, y] = evt.coordinate;

  if (units === 'degrees') {
    mouseCoords.textContent = `Lon: ${x.toFixed(6)}°, Lat: ${y.toFixed(6)}°`;
  } else {
    mouseCoords.textContent = `E: ${x.toFixed(2)} m, N: ${y.toFixed(2)} m`;
  }
});