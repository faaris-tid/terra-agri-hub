/**
 * Tipe data modul WebGIS TDAHUB.
 */

export type CrsCode = `EPSG:${number}`;
export type CrsUnit = 'degrees' | 'm';

export interface CrsInfo {
  code: CrsCode;
  name: string;
  unit: CrsUnit;
  isGeographic: boolean;
  source: 'builtin' | 'server';
}

export interface CrsPreset {
  code: CrsCode;
  name: string;
  group: 'Global' | 'UTM Selatan' | 'UTM Utara';
}

export interface CrsLookupResponse {
  code: CrsCode;
  name: string;
  proj4: string;
  unit: CrsUnit;
  is_geographic: boolean;
}

export type GeoJsonGeometryType =
  | 'Point'
  | 'MultiPoint'
  | 'LineString'
  | 'MultiLineString'
  | 'Polygon'
  | 'MultiPolygon'
  | 'GeometryCollection';

export interface GeoJsonGeometry {
  type: GeoJsonGeometryType;
  coordinates?: unknown;
  geometries?: GeoJsonGeometry[];
}

export interface GeoJsonFeature {
  type: 'Feature';
  id?: string | number;
  geometry: GeoJsonGeometry | null;
  properties: Record<string, unknown> | null;
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

export type Bbox = [number, number, number, number];
export type GeomKind = 'point' | 'line' | 'polygon' | 'mixed';

export type StatusInspeksi = 'ok' | 'perlu_konfirmasi' | 'ditolak';
export type JenisBerkas = 'vektor' | 'raster' | 'tidak_dikenal';

export interface HasilInspeksi {
  path: string;
  jenis: JenisBerkas;
  format: string;
  status: StatusInspeksi;
  crs: CrsCode | null;
  crs_wkt: string | null;
  masalah: string[];
}

export interface InspeksiResponse extends HasilInspeksi {
  file_id: string;
}

export interface RingkasanTransformasi {
  path_keluar: string;
  crs_sumber: CrsCode;
  crs_tujuan: 'EPSG:4326';
  transformasi: string;
  jumlah_fitur: number;
  jumlah_geometri_diperbaiki: number;
  jumlah_geometri_kosong: number;
}

export interface ImporVektorResponse {
  file_id: string;
  ringkasan: RingkasanTransformasi;
  geojson: string;
}

export type JenisRaster = 'ortho' | 'dsm';
export type StatusJob = 'antri' | 'berjalan' | 'selesai' | 'gagal';
export type AkurasiOrtho = 'relatif' | 'rtk' | 'gcp';

export interface MetadataCOG {
  path_keluar: string;
  jenis: JenisRaster;
  crs_asli: CrsCode;
  crs_keluar: CrsCode;
  lebar: number;
  tinggi: number;
  jumlah_band: number;
  jumlah_overview: number;
  ukuran_sebelum_bytes: number;
  ukuran_sesudah_bytes: number;
  kompresi: string;
  catatan: string[];
  min_nilai?: number | null;
  max_nilai?: number | null;
}

export interface OrthoMeta {
  jenis: JenisRaster;
  blok_id?: number;
  estate_id?: number;
  tanggal_terbang?: string;
  akurasi?: AkurasiOrtho;
}

export interface ImporRasterRequest extends Partial<Omit<OrthoMeta, 'jenis'>> {
  file_id: string;
  jenis: JenisRaster;
  crs_sumber: CrsCode;
  crs_tujuan?: CrsCode;
}

export interface JobCOG {
  job_id: string;
  status: StatusJob;
  metadata: MetadataCOG | null;
  error: string | null;
  cog_url?: string;
}

export interface HasilUkur {
  nilai: number;
  satuan: 'm2' | 'm';
  metode: string;
  crs: string;
  catatan?: string;
  hektar?: number;
}

export interface Pengukuran extends HasilUkur {
  label: string;
  at: number;
}

export type FormatEkspor = 'geojson' | 'shapefile' | 'gpkg';

export interface HasilEkspor {
  blob: Blob;
  catatan: string;
}

export type Peran = 'admin' | 'manager' | 'surveyor';

export interface UserProfile {
  id: number;
  username: string;
  full_name: string;
  role: Peran | (string & {});
  is_active: boolean;
}

export interface RegisterPayload {
  username: string;
  full_name: string;
  password: string;
  role: string;
}

export interface BlokItem {
  id: number;
  divisi_id: number;
  kode_blok: string;
  tahun_tanam: number | null;
  luas_ha: number | null;
  jumlah_pokok: number | null;
  geom_geojson: string | null;
}

export interface DivisiItem {
  id: number;
  estate_id: number;
  kode_divisi: string;
  nama_divisi: string;
  geom_geojson: string | null;
  blok_list: BlokItem[];
}

export interface EstateItem {
  id: number;
  kode_estate: string;
  nama_estate: string;
  default_utm_epsg: number;
  geom_geojson: string | null;
  divisi_list: DivisiItem[];
}

export interface EstateCreate {
  kode_estate: string;
  nama_estate: string;
  default_utm_epsg: number;
  geojson?: string;
}

export interface DivisiCreate {
  estate_id: number;
  kode_divisi: string;
  nama_divisi: string;
  geojson?: string;
}

export interface BlokCreate {
  divisi_id: number;
  kode_blok: string;
  tahun_tanam?: number;
  luas_ha?: number;
  jumlah_pokok?: number;
  geojson?: string;
}

export type HierarchyLevel = 'estate' | 'divisi' | 'blok';
export type HierarchyKey = `${HierarchyLevel}:${number}`;

// ---------------------------------------------------------------------------
// Simbologi Vektor & Raster
// ---------------------------------------------------------------------------

export type SymbologyMode = 'single' | 'categorized' | 'graduated';

export interface CategoryRule {
  value: string;
  label: string;
  color: string;
}

export interface GraduatedBreak {
  min: number;
  max: number;
  label: string;
  color: string;
}

export type ColorRampId = 'terrain' | 'viridis' | 'spectral' | 'inferno' | 'blues' | 'greens' | 'grayscale';

export interface LayerStyle {
  /** Mode simbologi vektor: Single, Category (Unique), atau Quantity (Graduated) */
  mode?: SymbologyMode;
  /** Warna isi utama (Single) atau fallback */
  color: string;
  /** Tanpa warna isi pada polygon */
  noFill?: boolean;
  /** Warna garis tepi (outline) */
  outlineColor?: string;
  /** Tanpa garis tepi pada polygon */
  noOutline?: boolean;
  /** 0..1 */
  fillOpacity: number;
  strokeWidth: number;
  pointRadius: number;
  showLabels: boolean;
  labelField: string | null;
  /** Kolom atribut aktif untuk mode categorized / graduated */
  field?: string | null;
  /** Daftar aturan nilai unik untuk mode categorized */
  categories?: CategoryRule[];
  /** Pengaturan rentang kelas untuk mode graduated (quantity) */
  graduated?: {
    method: 'equal' | 'quantile';
    classes: number;
    ramp: ColorRampId;
    breaks: GraduatedBreak[];
  };
}

export interface RasterStyle {
  /** Untuk DSM/DEM: nama palet gradasi warna */
  palette: ColorRampId;
  /** Batas bawah nilai elevasi/piksel untuk color ramp */
  minVal: number;
  /** Batas atas nilai elevasi/piksel untuk color ramp */
  maxVal: number;
  /** Untuk Ortho/Multispektral: pemetaan kanal RGB ke nomor band (1-based) */
  bands: {
    r: number;
    g: number;
    b: number;
  };
  /** Rentang kontras 0..255 (opsional untuk band stretch) */
  stretchMin?: number;
  stretchMax?: number;
}

interface LayerBase {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
}

export interface VectorImportLayer extends LayerBase {
  kind: 'vector-import';
  fileId: string;
  crsAsli: CrsCode;
  geojson: GeoJsonFeatureCollection;
  geomKind: GeomKind;
  featureCount: number;
  bbox4326: Bbox | null;
  style: LayerStyle;
  ringkasan: RingkasanTransformasi;
}

export interface RasterCogLayer extends LayerBase {
  kind: 'raster-cog';
  fileId: string;
  jobId: string;
  cogUrl: string;
  jenis: JenisRaster;
  crsAsli: CrsCode;
  crsKeluar: CrsCode;
  meta: OrthoMeta;
  metadata: MetadataCOG | null;
  extent4326: Bbox | null;
  style: RasterStyle;
}

export type GisLayer = VectorImportLayer | RasterCogLayer;

// ---------------------------------------------------------------------------
// Alat, snapping, editor
// ---------------------------------------------------------------------------

export type MapTool = 'pan' | 'zoom-in' | 'zoom-out' | 'select-rect' | 'select-poly' | 'ruler';
export type SelectMode = 'select-rect' | 'select-poly';
export type SnapType = 'point' | 'end' | 'vertex' | 'edge';

export type EditorTool =
  | 'edit-select'
  | 'edit-vertex'
  | 'add-vertex'
  | 'del-vertex'
  | 'draw-polygon'
  | 'continue-edit'
  | 'cut-polygon'
  | 'reshape'
  | 'explode';

export type EditTarget = { type: 'blok'; blokId: number } | { type: 'layer'; layerId: string };

export interface SelectedFeatureRef {
  source: string;
  featureId: string | number;
}

export interface BerkasGroup {
  nama: string;
  utama: File;
  pendamping: File[];
}

export interface BerkasDitolak {
  nama: string;
  alasan: string;
}

export type ImportStep =
  | 'idle'
  | 'inspecting'
  | 'confirm-crs'
  | 'rejected'
  | 'importing'
  | 'error';

export interface ImportWizardState {
  open: boolean;
  step: ImportStep;
  current: BerkasGroup | null;
  queue: BerkasGroup[];
  inspeksi: InspeksiResponse | null;
  masalah: string[];
  error: string | null;
  uploadProgress: number;
  ortho: OrthoMeta | null;
}

export interface CogJobEntry {
  jobId: string;
  fileId: string;
  nama: string;
  status: StatusJob;
  error: string | null;
  metadata: MetadataCOG | null;
  crsAsli: CrsCode;
  meta: OrthoMeta;
  startedAt: number;
  finishedAt: number | null;
}

export type ToastType = 'info' | 'success' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
  createdAt: number;
}

export interface HistoryItem {
  label: string;
  time: string;
}
