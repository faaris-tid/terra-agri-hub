/**
 * Tipe data modul WebGIS TDAHUB.
 *
 * Sumber kebenaran:
 *  - Kontrak G1-G5      : kontrak-geoprocessing.md + terra_geo/*.py
 *  - Endpoint nyata     : backend/main.py (/api/geo/*) dan backend/app/main.py (PR #3: auth, hierarki)
 *  - Aturan CRS         : spesifikasi_webgis_tahap_1.md bagian 5 (tiga lapis CRS)
 *
 * Nama field backend (snake_case, Bahasa Indonesia) dipertahankan apa adanya pada tipe respons
 * agar tidak perlu lapisan pemetaan. Tipe khusus UI memakai camelCase.
 */

// ---------------------------------------------------------------------------
// CRS
// ---------------------------------------------------------------------------

/** Kode CRS dengan format 'EPSG:<kode>'. Backend menolak format lain. */
export type CrsCode = `EPSG:${number}`;

export type CrsUnit = 'degrees' | 'm';

export interface CrsInfo {
  code: CrsCode;
  name: string;
  unit: CrsUnit;
  isGeographic: boolean;
  /** 'builtin' = preset (3857, 4326, UTM 46-54). 'server' = definisi PROJ dari backend. */
  source: 'builtin' | 'server';
}

export interface CrsPreset {
  code: CrsCode;
  name: string;
  group: 'Global' | 'UTM Selatan' | 'UTM Utara';
}

/** Respons GET /api/geo/crs/{kode} (endpoint BARU, lihat CATATAN_KONTRAK_BACKEND.md). */
export interface CrsLookupResponse {
  code: CrsCode;
  name: string;
  proj4: string;
  unit: CrsUnit;
  is_geographic: boolean;
}

// ---------------------------------------------------------------------------
// GeoJSON minimal (tanpa dependensi @types/geojson)
// ---------------------------------------------------------------------------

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

/** [minX, minY, maxX, maxY] */
export type Bbox = [number, number, number, number];

export type GeomKind = 'point' | 'line' | 'polygon' | 'mixed';

// ---------------------------------------------------------------------------
// G1: inspeksi file
// ---------------------------------------------------------------------------

export type StatusInspeksi = 'ok' | 'perlu_konfirmasi' | 'ditolak';
export type JenisBerkas = 'vektor' | 'raster' | 'tidak_dikenal';

export interface HasilInspeksi {
  path: string;
  jenis: JenisBerkas;
  /** Contoh: 'GeoJSON', 'Shapefile', 'GeoPackage', 'KML', 'GeoTIFF'. */
  format: string;
  status: StatusInspeksi;
  /** Null selama CRS belum pasti. Backend menjamin terisi bila status 'ok'. */
  crs: CrsCode | null;
  crs_wkt: string | null;
  /** Pesan untuk ditampilkan apa adanya ke pengguna. */
  masalah: string[];
}

/** Respons /geo/inspeksi dan /geo/konfirmasi-crs: HasilInspeksi + id folder kerja di server. */
export interface InspeksiResponse extends HasilInspeksi {
  file_id: string;
}

// ---------------------------------------------------------------------------
// G2: reproyeksi vektor
// ---------------------------------------------------------------------------

export interface RingkasanTransformasi {
  path_keluar: string;
  crs_sumber: CrsCode;
  crs_tujuan: 'EPSG:4326';
  /** Nama dan akurasi transformasi dari PROJ. Isinya masuk ke import_log. */
  transformasi: string;
  jumlah_fitur: number;
  jumlah_geometri_diperbaiki: number;
  jumlah_geometri_kosong: number;
}

/** Respons mentah /geo/impor-vektor. `geojson` berupa STRING JSON, bukan objek. */
export interface ImporVektorResponse {
  file_id: string;
  ringkasan: RingkasanTransformasi;
  geojson: string;
}

// ---------------------------------------------------------------------------
// G3: ortho/DSM ke COG
// ---------------------------------------------------------------------------

export type JenisRaster = 'ortho' | 'dsm';
export type StatusJob = 'antri' | 'berjalan' | 'selesai' | 'gagal';
/** Label akurasi ortho (spesifikasi bagian 8, aturan 3). */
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
}

/** Metadata ortho dari UploadOrthoModal. */
export interface OrthoMeta {
  jenis: JenisRaster;
  /** Tautan ke blok (spesifikasi bagian 10). */
  blok_id?: number;
  estate_id?: number;
  /** Format ISO 'YYYY-MM-DD'. */
  tanggal_terbang?: string;
  akurasi?: AkurasiOrtho;
}

/**
 * Body POST /geo/impor-raster.
 * CATATAN: backend saat ini hanya membaca file_id, jenis, crs_sumber, crs_tujuan.
 * blok_id, estate_id, tanggal_terbang, akurasi diabaikan Pydantic (tidak error)
 * dan belum disimpan ke tabel layer_raster. Lihat CATATAN_KONTRAK_BACKEND.md.
 */
export interface ImporRasterRequest extends Partial<Omit<OrthoMeta, 'jenis'>> {
  file_id: string;
  jenis: JenisRaster;
  crs_sumber: CrsCode;
  /** Bawaan server: 'EPSG:3857'. */
  crs_tujuan?: CrsCode;
}

export interface JobCOG {
  job_id: string;
  status: StatusJob;
  metadata: MetadataCOG | null;
  error: string | null;
  /** Path relatif terhadap origin server, mis. '/files/<file_id>/out_ortho_cog.tif'. */
  cog_url?: string;
}

// ---------------------------------------------------------------------------
// G4: pengukuran
// ---------------------------------------------------------------------------

export interface HasilUkur {
  nilai: number;
  satuan: 'm2' | 'm';
  /** 'geodesik_wgs84' | 'utm_planar'. Wajib ditampilkan bersama hasil (aturan kualitas 2). */
  metode: string;
  /** CRS tempat hitungan dilakukan, mis. 'EPSG:4326 (elipsoid WGS84)'. */
  crs: string;
  catatan?: string;
  /** Hanya ada pada hasil luas. */
  hektar?: number;
}

export interface Pengukuran extends HasilUkur {
  label: string;
  at: number;
}

// ---------------------------------------------------------------------------
// G5: ekspor
// ---------------------------------------------------------------------------

export type FormatEkspor = 'geojson' | 'shapefile' | 'gpkg';

export interface HasilEkspor {
  blob: Blob;
  /** Isi header X-Catatan-Ekspor (mis. kolom Shapefile yang dipotong). Bisa kosong. */
  catatan: string;
}

// ---------------------------------------------------------------------------
// Akun dan hierarki kebun (PR #3, backend/app/main.py)
// ---------------------------------------------------------------------------

export type Peran = 'admin' | 'manager' | 'surveyor';

export interface UserProfile {
  id: number;
  username: string;
  full_name: string;
  /** Backend menerima string bebas; tipe dilonggarkan agar peran baru tidak memecah tipe. */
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
  /** String JSON geometri EPSG:4326 (hasil ST_AsGeoJSON). Null bila belum digambar. */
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
  /** Zona UTM bawaan estate, mis. 32748. Dipakai sebagai saran CRS, bukan dipaksakan. */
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
/** Kunci visibilitas/seleksi pohon hierarki, mis. 'blok:12'. */
export type HierarchyKey = `${HierarchyLevel}:${number}`;

// ---------------------------------------------------------------------------
// Layer di peta
// ---------------------------------------------------------------------------

export interface LayerStyle {
  color: string;
  /** 0..1 */
  fillOpacity: number;
  strokeWidth: number;
  pointRadius: number;
  showLabels: boolean;
  labelField: string | null;
}

interface LayerBase {
  id: string;
  name: string;
  visible: boolean;
  /** 0 (transparan) .. 1 (pekat). */
  opacity: number;
}

/** Layer vektor hasil impor G1/G2. `geojson` selalu EPSG:4326 (CRS penyimpanan). */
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

/** Layer raster COG hasil G3. */
export interface RasterCogLayer extends LayerBase {
  kind: 'raster-cog';
  fileId: string;
  jobId: string;
  /** Path relatif origin server; ubah dengan geoApi.fileUrl() sebelum diberikan ke ol/source/GeoTIFF. */
  cogUrl: string;
  jenis: JenisRaster;
  crsAsli: CrsCode;
  crsKeluar: CrsCode;
  meta: OrthoMeta;
  metadata: MetadataCOG | null;
  /** Diisi MapCanvas setelah header COG terbaca. */
  extent4326: Bbox | null;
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

/** Target sesi edit: batas blok di database, atau layer hasil impor. */
export type EditTarget = { type: 'blok'; blokId: number } | { type: 'layer'; layerId: string };

export interface SelectedFeatureRef {
  /** Id layer, atau HierarchyKey untuk fitur hierarki. */
  source: string;
  featureId: string | number;
}

// ---------------------------------------------------------------------------
// Alur impor dan antrean job
// ---------------------------------------------------------------------------

/** Kelompok file yang diperlakukan sebagai satu dataset (mis. .shp + .shx + .dbf + .prj). */
export interface BerkasGroup {
  /** Nama tampilan, mis. 'blok_a.shp'. */
  nama: string;
  /** Berkas utama yang dibaca G1: .shp, .gpkg, .geojson, .kml, .tif, dst. */
  utama: File;
  /** Berkas pendamping, kosong untuk format satu-file. */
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
  /** Antrean dataset berikutnya (drag-and-drop beberapa file sekaligus). */
  queue: BerkasGroup[];
  inspeksi: InspeksiResponse | null;
  masalah: string[];
  error: string | null;
  /** Persentase unggah 0..100. */
  uploadProgress: number;
  /** Metadata ortho dari UploadOrthoModal; null untuk impor biasa. */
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

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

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
