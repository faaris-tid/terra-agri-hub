import "ol/ol.css";
import proj4 from "proj4";
import { register } from "ol/proj/proj4";
import { get as getProjection, transform, transformExtent, getPointResolution } from "ol/proj";
import Map from "ol/Map";
import View from "ol/View";
import Feature from "ol/Feature";
import TileLayer from "ol/layer/Tile";
import OSM from "ol/source/OSM";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import WebGLTileLayer from "ol/layer/WebGLTile";
import GeoTIFFSource from "ol/source/GeoTIFF";
import GeoJSON from "ol/format/GeoJSON";
import { Point, LineString } from "ol/geom";
import type Geometry from "ol/geom/Geometry";
import { fromExtent } from "ol/geom/Polygon";
import { Style, Fill, Stroke, Circle as CircleStyle } from "ol/style";
import DragBox from "ol/interaction/DragBox";
import Draw from "ol/interaction/Draw";
import DragPan from "ol/interaction/DragPan";
import { defaults as defaultControls } from "ol/control/defaults";
import { createEmpty, extend, isEmpty, type Extent } from "ol/extent";
import booleanIntersects from "@turf/boolean-intersects";
import { ukurGeometri } from "./api";
import { setupImport } from "./import";

// ---------------------------------------------------------------- CRS
// UTM zona 46-54, utara (326xx) dan selatan (327xx). Tambah definisi lain di sini.
for (let z = 46; z <= 54; z++) {
  proj4.defs(`EPSG:327${z}`, `+proj=utm +zone=${z} +south +datum=WGS84 +units=m +no_defs +type=crs`);
  proj4.defs(`EPSG:326${z}`, `+proj=utm +zone=${z} +datum=WGS84 +units=m +no_defs +type=crs`);
}
register(proj4);
for (let z = 46; z <= 54; z++) {
  const lon: [number, number] = [(z - 1) * 6 - 180, z * 6 - 180];
  const s = getProjection(`EPSG:327${z}`)!;
  s.setExtent([166021, 1116915, 833978, 10000000]);
  s.setWorldExtent([lon[0], -80, lon[1], 0]);
  const n = getProjection(`EPSG:326${z}`)!;
  n.setExtent([166021, 0, 833978, 9329005]);
  n.setWorldExtent([lon[0], 0, lon[1], 84]);
}

const DEFAULT_NAMES: Record<string, string> = {
  "EPSG:3857": "WGS 84 / Web Mercator",
  "EPSG:4326": "WGS 84 Geographic",
};
function crsName(code: string): string {
  if (DEFAULT_NAMES[code]) return DEFAULT_NAMES[code];
  const m = code.match(/^EPSG:32([67])(\d\d)$/);
  return m ? `WGS 84 / UTM Zone ${m[2]}${m[1] === "7" ? "S" : "N"}` : code;
}

// ---------------------------------------------------------------- Peta
const $ = (id: string) => document.getElementById(id)!;
const geojson = new GeoJSON();
const initialProj = "EPSG:3857";

const osmLayer = new TileLayer({ source: new OSM(), zIndex: 0 });
const rulerSource = new VectorSource();
const overlaySource = new VectorSource();
const selected = new Set<Feature>();

const selStyle = (type: string) =>
  new Style({
    fill: new Fill({ color: "rgba(34,211,238,0.45)" }),
    stroke: new Stroke({ color: "#06b6d4", width: 4 }),
    image: new CircleStyle({ radius: 8, fill: new Fill({ color: "#22d3ee" }), stroke: new Stroke({ color: "#0891b2", width: 2 }) }),
  });

const overlayLayer = new VectorLayer({
  source: overlaySource,
  zIndex: 1000,
  style: (f) =>
    f.get("kind") === "pin"
      ? new Style({ image: new CircleStyle({ radius: 7, fill: new Fill({ color: "#dc2626" }), stroke: new Stroke({ color: "#fff", width: 2 }) }) })
      : new Style({ stroke: new Stroke({ color: "#4f46e5", width: 2, lineDash: [4, 4] }), fill: new Fill({ color: "rgba(79,70,229,0.15)" }) }),
});
const rulerLayer = new VectorLayer({
  source: rulerSource,
  zIndex: 1001,
  style: (f) =>
    f.getGeometry() instanceof Point
      ? new Style({ image: new CircleStyle({ radius: 4.5, fill: new Fill({ color: f.get("last") ? "#dc2626" : "#d97706" }), stroke: new Stroke({ color: "#fff", width: 1.5 }) }) })
      : new Style({ stroke: new Stroke({ color: "#d97706", width: 3, lineDash: [6, 4] }) }),
});

const map = new Map({
  target: "map",
  controls: defaultControls({ zoom: false, rotate: false }),
  layers: [osmLayer, overlayLayer, rulerLayer],
  view: new View({
    projection: initialProj,
    center: transform([106.885, -6.215], "EPSG:4326", initialProj),
    zoom: 11,
  }),
});

const viewProj = () => map.getView().getProjection();
const viewCode = () => viewProj().getCode();

function readFeatures(gj: object): Feature[] {
  return geojson.readFeatures(gj, { dataProjection: "EPSG:4326", featureProjection: viewProj() }) as Feature[];
}

// ---------------------------------------------------------------- Layer
const PALETTE = ["#10b981", "#8b5cf6", "#ef4444", "#f59e0b", "#06b6d4", "#ec4899", "#84cc16"];
let nVec = 0;
let nRas = 0;

function baseStyle(type: string, color: string) {
  if (type === "point")
    return new Style({ image: new CircleStyle({ radius: 6, fill: new Fill({ color }), stroke: new Stroke({ color: "#fff", width: 2 }) }) });
  if (type === "line") return new Style({ stroke: new Stroke({ color, width: 3 }) });
  return new Style({ fill: new Fill({ color: color + "40" }), stroke: new Stroke({ color, width: 2 }) });
}

function detectType(gj: any): "point" | "line" | "polygon" {
  const g = gj?.features?.[0]?.geometry?.type ?? gj?.type ?? "";
  if (/Point/.test(g)) return "point";
  if (/Line/.test(g)) return "line";
  return "polygon";
}

function addVectorLayer(name: string, gj: any, fileId?: string): any {
  const type = detectType(gj);
  const color = PALETTE[nVec % PALETTE.length];
  const feats = readFeatures(gj);
  const source = new VectorSource({ features: feats });
  const style = baseStyle(type, color);
  const sel = selStyle(type);
  const layer = new VectorLayer({ source, zIndex: 10 + nVec, style: (f) => (selected.has(f as Feature) ? sel : style) });
  nVec++;
  map.addLayer(layer);
  const rec = { id: `lyr-${Date.now()}-${nVec}`, name, type, color, count: feats.length, visible: true, ol: layer, geojson: gj, fileId };
  layersRegistry.unshift(rec);
  renderLayersList();
  recordHistory(`Tambah Layer: ${name}`);
  const ext = source.getExtent();
  if (!isEmpty(ext)) map.getView().fit(ext, { padding: [50, 50, 50, 50], duration: 500, maxZoom: 19 });
  return rec;
}

function addCOGLayer(name: string, url: string): any {
  const source = new GeoTIFFSource({ sources: [{ url }] });
  const layer = new WebGLTileLayer({ source, zIndex: 1 + nRas * 0.01 });
  nRas++;
  map.addLayer(layer);
  const rec: any = { id: `lyr-${Date.now()}-r${nRas}`, name, type: "raster", color: "#94a3b8", count: 1, visible: true, ol: layer };
  layersRegistry.unshift(rec);
  renderLayersList();
  recordHistory(`Tambah Layer Raster: ${name}`);
  source.getView().then((v) => {
    if (v.extent) {
      rec.extent4326 = transformExtent(v.extent, v.projection ?? "EPSG:4326", "EPSG:4326");
      map.getView().fit(transformExtent(rec.extent4326, "EPSG:4326", viewProj()), { duration: 500 });
    }
  });
  return rec;
}

function rebuildVectors() {
  selected.clear();
  for (const rec of layersRegistry) {
    if (!rec.geojson) continue;
    const src = rec.ol.getSource() as VectorSource;
    src.clear();
    src.addFeatures(readFeatures(rec.geojson));
  }
  updateSelectionCounter();
}

function setDataFrameCRS(code: string, name?: string): boolean {
  const proj = getProjection(code);
  if (!proj) {
    showToast(`CRS ${code} belum terdaftar di proj4`, "error");
    return false;
  }
  const old = map.getView();
  const oldProj = old.getProjection();
  const size = map.getSize();
  const ext = old.calculateExtent(size);
  const view = new View({ projection: proj, center: transform(old.getCenter()!, oldProj, proj), zoom: 5 });
  map.setView(view);
  try {
    view.fit(transformExtent(ext, oldProj, proj), { size });
  } catch { /* extent di luar domain proyeksi: biarkan di center */ }
  rebuildVectors(); // geometri disimpan di 4326, bangun ulang ke CRS baru
  const label = name ?? crsName(code);
  state.crsCode = code;
  state.crsName = label;
  $("dataframe-crs-subtitle").textContent = `${code} • ${label}`;
  $("status-crs").textContent = `${label} (${code})`;
  document.querySelectorAll<HTMLInputElement>('input[name="crs-choice"]').forEach((r) => {
    r.checked = r.value.startsWith(code + "|");
  });
  updateStatus();
  return true;
}

// ---------------------------------------------------------------- Status bar
function formatDistance(m: number) {
  return m < 1000 ? `${m.toFixed(1)} m` : `${(m / 1000).toFixed(2)} km`;
}

function updateStatus() {
  const v = map.getView();
  const res = v.getResolution();
  const center = v.getCenter();
  if (!res || !center) return;
  const mpp = getPointResolution(viewProj(), res, center, "m");
  $("status-scale").textContent = `1:${Math.round((mpp * 96) / 0.0254).toLocaleString("en-US")}`;
  $("status-zoom").textContent = (v.getZoom() ?? 0).toFixed(1);
  const barM = mpp * 96;
  $("scale-bar-label").textContent = barM >= 1000 ? `${(barM / 1000).toFixed(1)} km` : `${Math.round(barM)} m`;
}
map.on("moveend", updateStatus);

map.on("pointermove", (e) => {
  const c = e.coordinate;
  const [lon, lat] = transform(c, viewProj(), "EPSG:4326");
  $("status-coords-dd").textContent = `${Math.abs(lat).toFixed(5)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(5)}° ${lon >= 0 ? "E" : "W"}`;
  $("status-coords-m").textContent =
    viewCode() === "EPSG:4326" ? `(${viewCode()})` : `(${c[0].toFixed(0)} mE, ${c[1].toFixed(0)} mN — ${viewCode()})`;
});

// ---------------------------------------------------------------- Seleksi
function selectByGeometry(geom: Geometry) {
  const g = geojson.writeGeometryObject(geom) as any; // satu CRS (CRS Data Frame): tanpa transformasi
  let n = 0;
  for (const rec of layersRegistry) {
    if (!rec.geojson || !rec.visible) continue;
    for (const f of (rec.ol.getSource() as VectorSource).getFeatures() as Feature[]) {
      const fg = f.getGeometry();
      if (!fg || selected.has(f)) continue;
      if (booleanIntersects(g, geojson.writeGeometryObject(fg) as any)) {
        selected.add(f);
        n++;
      }
    }
  }
  refreshSelection();
  if (n > 0) {
    showToast(`${n} fitur terpilih`, "success");
    recordHistory(`Select (${n} fitur)`);
  }
}

function refreshSelection() {
  for (const rec of layersRegistry) rec.ol?.changed?.();
  updateSelectionCounter();
}

const dragPan = () => map.getInteractions().getArray().find((i) => i instanceof DragPan) as DragPan | undefined;

const box = new DragBox({
  condition: (e) => (state.activeTool === "zoom-in" || state.activeTool === "select-rect") && (e.originalEvent as MouseEvent).button === 0,
});
box.on("boxend", () => {
  const ext = box.getGeometry().getExtent();
  if (state.activeTool === "zoom-in") map.getView().fit(ext, { duration: 250 });
  else if (state.activeTool === "select-rect") selectByGeometry(fromExtent(ext));
});
map.addInteraction(box);

let polyDraw: Draw | null = null;

// ---------------------------------------------------------------- Ruler (geodesik via backend G4)
let ruler: number[][] = [];
let rulerToken = 0;

async function updateRuler() {
  rulerSource.clear();
  ruler.forEach((c, i) => {
    const p = new Feature(new Point(c));
    p.set("last", i === ruler.length - 1);
    rulerSource.addFeature(p);
  });
  if (ruler.length >= 2) rulerSource.addFeature(new Feature(new LineString(ruler)));
  const token = ++rulerToken;
  const set = (seg: string, tot: string, note: string) => {
    $("ruler-segment-dist").textContent = seg;
    $("ruler-total-dist").textContent = tot;
    let el = document.getElementById("ruler-method");
    if (!el) {
      el = document.createElement("div");
      el.id = "ruler-method";
      el.className = "mt-1 text-[10px] text-slate-500";
      $("ruler-overlay-card").appendChild(el);
    }
    el.textContent = note;
  };
  if (ruler.length < 2) return set("0.00 km", "0.00 km", "");
  const to4326 = (c: number[]) => transform(c, viewProj(), "EPSG:4326");
  try {
    const tot = await ukurGeometri({ type: "LineString", coordinates: ruler.map(to4326) });
    const last = await ukurGeometri({ type: "LineString", coordinates: ruler.slice(-2).map(to4326) });
    if (token !== rulerToken) return;
    set(formatDistance(last.nilai), formatDistance(tot.nilai), `Metode: ${tot.metode}${tot.crs ? " • " + tot.crs : ""}`);
  } catch (err) {
    if (token === rulerToken) set("—", "—", `Gagal ukur: ${(err as Error).message}`);
  }
}

map.on("singleclick", (e) => {
  const tool: string = state.activeTool;
  if (tool === "zoom-in") {
    map.getView().animate({ zoom: (map.getView().getZoom() ?? 0) + 1, center: e.coordinate, duration: 200 });
  } else if (tool === "zoom-out") {
    map.getView().animate({ zoom: (map.getView().getZoom() ?? 1) - 1, center: e.coordinate, duration: 200 });
  } else if (tool === "ruler") {
    ruler.push(e.coordinate);
    updateRuler();
  } else if (tool.startsWith("select") && tool !== "select-poly") {
    map.forEachFeatureAtPixel(e.pixel, (f) => {
      if (f instanceof Feature && !selected.has(f)) {
        selected.add(f);
        showToast(`Terpilih: ${f.get("name") ?? f.get("NAMA") ?? "fitur"}`, "success");
      }
      return true;
    }, { layerFilter: (l) => l !== overlayLayer && l !== rulerLayer });
    refreshSelection();
  }
});

// ---------------------------------------------------------------- Find XY
let pin: Feature | null = null;
function jumpTo(fmt: string, a: number, b: number, addMarker: boolean) {
  // dd: a = lat, b = lon.  utm: a = Northing, b = Easting (zona UTM Data Frame, default 48S)
  const utmNow = /^EPSG:32[67]\d\d$/.test(viewCode()) ? viewCode() : "EPSG:32748"; // ikut zona Data Frame bila UTM
  const src = fmt === "utm" ? utmNow : "EPSG:4326";
  const xy = [b, a];
  const c = transform(xy, src, viewProj());
  if (!c.every(Number.isFinite)) return showToast("Koordinat di luar domain proyeksi", "error");
  const mppPerUnit = getPointResolution(viewProj(), 1, c, "m");
  map.getView().animate({ center: c, resolution: 5 / mppPerUnit, duration: 600 });
  if (pin) overlaySource.removeFeature(pin);
  pin = null;
  if (addMarker) {
    pin = new Feature(new Point(c));
    pin.set("kind", "pin");
    overlaySource.addFeature(pin);
  }
}

// ---------------------------------------------------------------- API untuk legacy-ui.js
const engine = {
  map,
  setDragPan: (on: boolean) => dragPan()?.setActive(on),
  onToolChange(tool: string) {
    if (polyDraw) map.removeInteraction(polyDraw);
    polyDraw = null;
    if (tool === "select-poly") {
      polyDraw = new Draw({ source: overlaySource, type: "Polygon" });
      polyDraw.on("drawstart", () => overlaySource.getFeatures().filter((f) => f.get("kind") !== "pin").forEach((f) => overlaySource.removeFeature(f)));
      polyDraw.on("drawend", (e) => selectByGeometry(e.feature.getGeometry()!));
      map.addInteraction(polyDraw);
    }
  },
  setVisible(rec: any) {
    rec.ol?.setVisible(rec.visible);
  },
  setBasemap(key: string) {
    const rec = layersRegistry.find((l) => l.id === "lyr-basemap");
    if (rec) rec.visible = key !== "none";
    osmLayer.setVisible(key !== "none");
    renderLayersList();
  },
  clearOverlay: () => overlaySource.getFeatures().filter((f) => f.get("kind") !== "pin").forEach((f) => overlaySource.removeFeature(f)),
  clearSelection() {
    selected.clear();
    engine.clearOverlay();
    refreshSelection();
  },
  selectionCount: () => selected.size,
  clearRuler() {
    ruler = [];
    updateRuler();
  },
  fullExtent() {
    const all = createEmpty();
    for (const rec of layersRegistry) {
      if (!rec.visible || rec.id === "lyr-basemap") continue;
      if (rec.geojson) extend(all, (rec.ol.getSource() as VectorSource).getExtent());
      else if (rec.extent4326) extend(all, transformExtent(rec.extent4326, "EPSG:4326", viewProj()));
    }
    if (isEmpty(all)) return showToast("Belum ada layer data untuk di-zoom", "info");
    map.getView().fit(all, { padding: [30, 30, 30, 30], duration: 600 });
  },
  zoomBy: (d: number) => map.getView().animate({ zoom: (map.getView().getZoom() ?? 0) + d, duration: 200 }),
  resetNorth: () => map.getView().animate({ rotation: 0, duration: 200 }),
  updateSize: () => map.updateSize(),
  jumpTo,
  setDataFrameCRS,
  addVectorLayer,
  addCOGLayer,
  dataLayerCount: () => layersRegistry.filter((l) => l.id !== "lyr-basemap").length,
  hasCRS: (code: string) => !!getProjection(code),
};
(window as any).engine = engine;
export type Engine = typeof engine;

// Registri awal: hanya basemap. Layer data datang dari Add Data / drag-drop.
layersRegistry.push({ id: "lyr-basemap", name: "Basemap OpenStreetMap", type: "raster", color: "#94a3b8", count: 1, visible: true, ol: osmLayer });
renderLayersList();
updateStatus();
setupImport(engine);
