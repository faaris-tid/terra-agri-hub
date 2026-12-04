import { create } from 'zustand';
import { authApi, kebunApi } from '../../../api/geoApi';
import { geoApi, kelompokkanBerkas, namaBerkasEkspor, unduhBlob } from '../../../api/geoApi';
import { UNAUTHORIZED_EVENT, errorMessage, getToken, isAbortError, setToken } from '../../../api/axiosClient';
import { ensureCrs, initProjections, normalizeEpsg } from '../utils/crsProj4';
import type {
  Bbox,
  CogJobEntry,
  CrsCode,
  CrsUnit,
  EditTarget,
  EditorTool,
  EstateItem,
  FormatEkspor,
  GeoJsonFeatureCollection,
  GeoJsonGeometry,
  GeomKind,
  GisLayer,
  HierarchyKey,
  HistoryItem,
  ImportWizardState,
  InspeksiResponse,
  JenisRaster,
  JobCOG,
  LayerStyle,
  MapTool,
  OrthoMeta,
  Pengukuran,
  RasterCogLayer,
  RasterStyle,
  RegisterPayload,
  SelectMode,
  SelectedFeatureRef,
  SnapType,
  ToastItem,
  ToastType,
  UserProfile,
  VectorImportLayer,
} from '../types/gis.types';

// ---------------------------------------------------------------------------
// Kebijakan akses
// ---------------------------------------------------------------------------

/**
 * Bawaan: semua pengguna boleh mengedit (Tahap 3 tidak memakai pembatasan per estate).
 * Set VITE_ENFORCE_ROLES=true untuk mengunci Editor Tools berdasarkan peran.
 */
const ENFORCE_ROLES = import.meta.env.VITE_ENFORCE_ROLES === 'true';
/** Asumsi: hanya admin dan manager yang boleh mengubah batas blok saat pengunci peran aktif. */
export const ROLES_BOLEH_EDIT: readonly string[] = ['admin', 'manager'];

export const canEditBoundaries = (user: UserProfile | null): boolean =>
  !ENFORCE_ROLES || (user !== null && ROLES_BOLEH_EDIT.includes(user.role));

// ---------------------------------------------------------------------------
// Utilitas
// ---------------------------------------------------------------------------

let seq = 0;
/** crypto.randomUUID hanya ada di konteks aman; aplikasi juga diakses lewat HTTP di LAN. */
const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

const PALETTE = ['#16a34a', '#2563eb', '#f97316', '#9333ea', '#dc2626', '#0891b2', '#ca8a04'];
let paletteIdx = 0;

const defaultStyle = (): LayerStyle => {
  const color = PALETTE[paletteIdx++ % PALETTE.length];
  return {
    mode: 'single',
    color,
    noFill: false,
    outlineColor: color,
    noOutline: false,
    fillOpacity: 0.25,
    strokeWidth: 2,
    pointRadius: 6,
    showLabels: false,
    labelField: null,
  };
};

const baseName = (nama: string) => nama.replace(/\.[^.]+$/, '');

function detectGeomKind(fc: GeoJsonFeatureCollection): GeomKind {
  const kinds = new Set<GeomKind>();
  for (const f of fc.features) {
    const t = f.geometry?.type;
    if (!t) continue;
    kinds.add(t.endsWith('Point') ? 'point' : t.endsWith('LineString') ? 'line' : 'polygon');
  }
  if (kinds.size === 0) return 'polygon';
  return kinds.size === 1 ? [...kinds][0] : 'mixed';
}

function bboxOf(fc: GeoJsonFeatureCollection): Bbox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const walk = (c: unknown): void => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      const [x, y] = c as [number, number];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      return;
    }
    c.forEach(walk);
  };
  const walkGeom = (g: GeoJsonGeometry | null): void => {
    if (!g) return;
    if (g.type === 'GeometryCollection') g.geometries?.forEach(walkGeom);
    else walk(g.coordinates);
  };
  fc.features.forEach((f) => walkGeom(f.geometry));
  return Number.isFinite(minX) ? [minX, minY, maxX, maxY] : null;
}

/** Tebakan jenis raster dari nama berkas saat drag-and-drop tanpa dialog Upload Ortho. */
const guessRasterKind = (nama: string): JenisRaster =>
  /(^|[^a-z])(dsm|dem|dtm)([^a-z]|$)/i.test(nama) ? 'dsm' : 'ortho';

const clock = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// ---------------------------------------------------------------------------
// Bentuk state
// ---------------------------------------------------------------------------

interface DataFrameState {
  crs: CrsCode;
  name: string;
  unit: CrsUnit;
  status: 'ready' | 'loading';
  /** Galat perubahan CRS terakhir; CRS lama tetap dipakai. */
  error: string | null;
}

interface SnappingState {
  enabled: boolean;
  types: Record<SnapType, boolean>;
}

interface EditorState {
  active: boolean;
  tool: EditorTool | null;
  target: EditTarget | null;
}

interface MeasureState {
  busy: boolean;
  error: string | null;
  result: Pengukuran | null;
}

interface HistoryEntry extends HistoryItem {
  undo: () => void;
  redo: () => void;
}

export interface LocalLoad {
  path: string;
  nama: string;
  tahap: string;
}

export interface GisState {
  // --- Data Frame CRS ---
  dataFrame: DataFrameState;
  crsRevision: number;
  setDataFrameCrs: (input: string) => Promise<boolean>;

  // --- Alat peta ---
  activeTool: MapTool;
  selectMode: SelectMode;
  setActiveTool: (tool: MapTool) => void;
  setSelectMode: (mode: SelectMode) => void;
  snapping: SnappingState;
  toggleSnapping: () => void;
  toggleSnapType: (type: SnapType) => void;
  editor: EditorState;
  startEditing: (target: EditTarget) => boolean;
  stopEditing: () => void;
  setEditorTool: (tool: EditorTool | null) => void;
  selection: SelectedFeatureRef[];
  setSelection: (items: SelectedFeatureRef[]) => void;
  clearSelection: () => void;

  // --- Layer ---
  /** Indeks 0 = paling atas. */
  layers: GisLayer[];
  activeLayerId: string | null;
  basemapVisible: boolean;
  hierarchyVisibility: Record<string, boolean>;
  addLayer: (layer: GisLayer) => void;
  removeLayer: (id: string) => void;
  moveLayer: (id: string, delta: -1 | 1) => void;
  setLayerVisible: (id: string, visible: boolean) => void;
  setLayerOpacity: (id: string, opacity: number) => void;
  setLayerStyle: (id: string, patch: Partial<LayerStyle>) => void;
  setRasterStyle: (id: string, patch: Partial<RasterStyle>) => void;
  updateLayerGeojson: (id: string, geojson: GeoJsonFeatureCollection, actionLabel?: string) => void;
  renameLayer: (id: string, nama: string) => void;
  setActiveLayer: (id: string | null) => void;
  setRasterExtent: (id: string, extent4326: Bbox) => void;
  setBasemapVisible: (visible: boolean) => void;
  setHierarchyVisible: (key: HierarchyKey, visible: boolean) => void;

  // --- Impor (G1, G2, G3) ---
  importWizard: ImportWizardState;
  importFiles: (files: File[], ortho?: OrthoMeta) => Promise<void>;
  /** Dataset dari tab Browser yang sedang dimuat di latar belakang. */
  localLoads: LocalLoad[];
  loadLocalDataset: (path: string) => Promise<void>;
  confirmImportCrs: (crs: string, jenis?: JenisRaster) => Promise<void>;
  skipCurrentImport: () => Promise<void>;
  closeImportWizard: () => void;
  cogJobs: CogJobEntry[];
  dismissCogJob: (jobId: string) => void;

  // --- Pengukuran (G4) dan ekspor (G5) ---
  measure: MeasureState;
  measureGeometry: (geometri: GeoJsonGeometry, label: string) => Promise<void>;
  clearMeasurement: () => void;
  exportLayer: (layerId: string, format: FormatEkspor, crs: string) => Promise<boolean>;

  // --- Riwayat ---
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  undo: () => void;
  redo: () => void;

  // --- Akun dan hierarki ---
  user: UserProfile | null;
  authStatus: 'unknown' | 'anon' | 'authed';
  hydrateSession: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  registerAndLogin: (payload: RegisterPayload) => Promise<void>;
  logout: () => void;
  estates: EstateItem[];
  estatesStatus: 'idle' | 'loading' | 'ready' | 'error';
  estatesError: string | null;
  selectedEstateId: number | null;
  loadEstates: () => Promise<void>;
  selectEstate: (id: number | null) => void;
  /** Menyetel Data Frame ke zona UTM bawaan estate terpilih. Tidak dipanggil otomatis. */
  applyEstateCrs: () => Promise<boolean>;

  // --- UI ---
  toasts: ToastItem[];
  notify: (message: string, type?: ToastType) => void;
  dismissToast: (id: string) => void;
}

// ---------------------------------------------------------------------------
// Nilai non-serializable di luar state
// ---------------------------------------------------------------------------

const MAX_HISTORY = 50;
const pollers = new Map<string, AbortController>();
let dfSeq = 0;
let measureSeq = 0;

const emptyWizard = (): ImportWizardState => ({
  open: false,
  step: 'idle',
  current: null,
  queue: [],
  inspeksi: null,
  masalah: [],
  error: null,
  uploadProgress: 0,
  ortho: null,
});

const BUSY_STEPS = new Set<ImportWizardState['step']>([
  'inspecting',
  'confirm-crs',
  'rejected',
  'importing',
  'error',
]);

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useGisStore = create<GisState>()((set, get) => {
  // ---- riwayat ----
  const record = (label: string, undo: () => void, redo: () => void) =>
    set((s) => ({
      undoStack: [...s.undoStack, { label, time: clock(), undo, redo }].slice(-MAX_HISTORY),
      redoStack: [],
    }));

  // ---- layer (tanpa riwayat; dipakai ulang oleh undo/redo) ----
  const insertLayer = (layer: GisLayer, index = 0) =>
    set((s) => {
      const layers = [...s.layers];
      layers.splice(Math.max(0, Math.min(index, layers.length)), 0, layer);
      return { layers, activeLayerId: layer.id };
    });

  const detachLayer = (id: string): number => {
    const index = get().layers.findIndex((l) => l.id === id);
    if (index < 0) return -1;
    set((s) => {
      const layers = s.layers.filter((l) => l.id !== id);
      return {
        layers,
        activeLayerId: s.activeLayerId === id ? (layers[0]?.id ?? null) : s.activeLayerId,
        selection: s.selection.filter((r) => r.source !== id),
        editor:
          s.editor.target?.type === 'layer' && s.editor.target.layerId === id
            ? { active: false, tool: null, target: null }
            : s.editor,
      };
    });
    return index;
  };

  const swapLayer = (id: string, delta: -1 | 1): boolean => {
    const layers = [...get().layers];
    const i = layers.findIndex((l) => l.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= layers.length) return false;
    [layers[i], layers[j]] = [layers[j], layers[i]];
    set({ layers });
    return true;
  };

  const patchLayer = (id: string, patch: Partial<GisLayer>) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as GisLayer) : l)),
    }));

  const setVisibleRaw = (id: string, visible: boolean) => patchLayer(id, { visible });

  // Layer baru masuk tanpa mengubah CRS Data Frame aktif (tetap di EPSG:4326 kecuali diubah manual)
  const addWithHistory = (layer: GisLayer) => {
    insertLayer(layer, 0);
    record(
      `Tambah layer: ${layer.name}`,
      () => void detachLayer(layer.id),
      () => insertLayer(layer, 0),
    );
  };

  // ---- toast ----
  const notify = (message: string, type: ToastType = 'info') => {
    const id = uid('toast');
    set((s) => ({ toasts: [...s.toasts, { id, message, type, createdAt: Date.now() }].slice(-5) }));
    setTimeout(() => get().dismissToast(id), type === 'error' ? 7000 : 3500);
  };

  // ---- wizard impor ----
  const patchWizard = (patch: Partial<ImportWizardState>) =>
    set((s) => ({ importWizard: { ...s.importWizard, ...patch } }));

  const finishWizardIfIdle = () => {
    if (get().importWizard.queue.length === 0) set({ importWizard: emptyWizard() });
  };

  const trackCog = (job: JobCOG, nama: string, fileId: string, crsAsli: CrsCode, meta: OrthoMeta) => {
    const entry: CogJobEntry = {
      jobId: job.job_id,
      fileId,
      nama,
      status: job.status,
      error: job.error,
      metadata: job.metadata,
      crsAsli,
      meta,
      startedAt: Date.now(),
      finishedAt: null,
    };
    set((s) => ({ cogJobs: [...s.cogJobs, entry] }));

    const updateJob = (patch: Partial<CogJobEntry>) =>
      set((s) => ({
        cogJobs: s.cogJobs.map((j) => (j.jobId === job.job_id ? { ...j, ...patch } : j)),
      }));

    const ac = new AbortController();
    pollers.set(job.job_id, ac);

    geoApi
      .pollCog(job.job_id, {
        signal: ac.signal,
        onUpdate: (j) => updateJob({ status: j.status, error: j.error, metadata: j.metadata }),
      })
      .then((final) => {
        if (final.status === 'selesai' && final.cog_url) {
                  updateJob({ status: 'selesai', metadata: final.metadata, finishedAt: Date.now() });
                  const minV = final.metadata?.min_nilai ?? 0;
                  const maxV =
                    final.metadata?.max_nilai !== undefined &&
                    final.metadata?.max_nilai !== null &&
                    final.metadata.max_nilai > minV
                      ? final.metadata.max_nilai
                      : minV + 100;

                  const layer: RasterCogLayer = {
                    kind: 'raster-cog',
                    id: uid('lyr'),
                    name: baseName(nama),
                    visible: true,
                    opacity: 1,
                    fileId,
                    jobId: job.job_id,
                    cogUrl: final.cog_url,
                    jenis: meta.jenis,
                    crsAsli,
                    crsKeluar: final.metadata?.crs_keluar ?? 'EPSG:3857',
                    meta,
                    metadata: final.metadata,
                    extent4326: null,
                    style: {
                      palette: 'terrain',
                      minVal: Number(minV.toFixed(2)),
                      maxVal: Number(maxV.toFixed(2)),
                      bands: { r: 1, g: 2, b: 3 },
                      stretchMin: 0,
                      stretchMax: 255,
                    },
                  };
                  addWithHistory(layer);
          notify(`${nama}: konversi COG selesai.`, 'success');
        } else {
          const pesan = final.error ?? 'Konversi COG gagal tanpa pesan dari server.';
          updateJob({ status: 'gagal', error: pesan, finishedAt: Date.now() });
          notify(`${nama}: ${pesan}`, 'error');
        }
      })
      .catch((e: unknown) => {
        if (isAbortError(e)) return;
        updateJob({ status: 'gagal', error: errorMessage(e), finishedAt: Date.now() });
        notify(`${nama}: ${errorMessage(e)}`, 'error');
      })
      .finally(() => pollers.delete(job.job_id));
  };

  /** G2: reproyeksi vektor lalu tambahkan sebagai layer. */
  const imporVektorKeLayer = async (insp: InspeksiResponse, crs: CrsCode, nama: string) => {
    const r = await geoApi.imporVektor(insp.file_id, crs);
    const fc = JSON.parse(r.geojson) as GeoJsonFeatureCollection;
    const layer: VectorImportLayer = {
      kind: 'vector-import',
      id: uid('lyr'),
      name: baseName(nama),
      visible: true,
      opacity: 1,
      fileId: insp.file_id,
      crsAsli: crs,
      geojson: fc,
      geomKind: detectGeomKind(fc),
      featureCount: r.ringkasan.jumlah_fitur,
      bbox4326: bboxOf(fc),
      style: defaultStyle(),
      ringkasan: r.ringkasan,
    };
    addWithHistory(layer);
    const info = [`${r.ringkasan.jumlah_fitur} fitur`];
    if (r.ringkasan.jumlah_geometri_diperbaiki)
      info.push(`${r.ringkasan.jumlah_geometri_diperbaiki} geometri diperbaiki`);
    if (r.ringkasan.jumlah_geometri_kosong)
      info.push(`${r.ringkasan.jumlah_geometri_kosong} geometri kosong`);
    notify(`${nama}: ${info.join(', ')} (${r.ringkasan.crs_sumber} ke EPSG:4326).`, 'success');
  };

  // ---- Muat dari Browser: seluruhnya di latar belakang, tanpa dialog yang menutupi peta
  /** file_id yang menunggu konfirmasi CRS -> data pemuatannya. */
  const menungguCrs = new Map<string, { path: string; nama: string }>();

  const setTahap = (path: string, nama: string, tahap: string) =>
    set((s) => ({
      localLoads: [...s.localLoads.filter((l) => l.path !== path), { path, nama, tahap }],
    }));

  const selesaiMuat = (path: string) =>
    set((s) => ({ localLoads: s.localLoads.filter((l) => l.path !== path) }));

  const imporDiLatar = async (
    insp: InspeksiResponse,
    crs: CrsCode,
    path: string,
    nama: string,
    jenisRaster: JenisRaster,
  ) => {
    if (insp.jenis === 'vektor') {
      setTahap(path, nama, 'Mengimpor vektor...');
      await imporVektorKeLayer(insp, crs, nama);
    } else if (insp.jenis === 'raster') {
      setTahap(path, nama, 'Memulai konversi COG...');
      const meta: OrthoMeta = { jenis: jenisRaster };
      const job = await geoApi.mulaiCog({
        file_id: insp.file_id,
        jenis: jenisRaster,
        crs_sumber: crs,
      });
      trackCog(job, nama, insp.file_id, crs, meta);
      notify(`${nama}: konversi COG berjalan di latar belakang.`, 'info');
    } else {
      throw new Error('Jenis berkas tidak dikenal.');
    }
  };

  /** Mengimpor dataset yang CRS-nya sudah pasti, lalu lanjut ke dataset antrean berikutnya. */
  const runImport = async (
    insp: InspeksiResponse,
    crs: CrsCode,
    jenisOverride: JenisRaster | undefined,
    fromConfirm: boolean,
  ) => {
    const w = get().importWizard;
    const nama = w.current?.nama ?? insp.path;

    // Jika raster dan tidak ada antrean berikutnya, tutup modal langsung agar user bebas bekerja
    if (insp.jenis === 'raster' && w.queue.length === 0) {
      set({ importWizard: emptyWizard() });
    } else {
      patchWizard({ step: 'importing', error: null });
    }

    try {
      if (insp.jenis === 'vektor') {
        await imporVektorKeLayer(insp, crs, nama);
      } else if (insp.jenis === 'raster') {
        const meta: OrthoMeta = { ...(w.ortho ?? { jenis: guessRasterKind(nama) }) };
        if (jenisOverride) meta.jenis = jenisOverride;
        const job = await geoApi.mulaiCog({
          ...meta,
          file_id: insp.file_id,
          jenis: meta.jenis,
          crs_sumber: crs,
        });
        trackCog(job, nama, insp.file_id, crs, meta);
        notify(`${nama}: konversi COG berjalan di latar belakang.`, 'info');
      } else {
        throw new Error('Jenis berkas tidak dikenal.');
      }
    } catch (e) {
      patchWizard(
        fromConfirm
          ? { open: true, step: 'confirm-crs', error: errorMessage(e) }
          : { open: true, step: 'error', error: errorMessage(e) },
      );
      return;
    }
    await nextImport();
  };

  const nextImport = async (): Promise<void> => {
    const [group, ...rest] = get().importWizard.queue;
    if (!group) {
      finishWizardIfIdle();
      return;
    }
    patchWizard({
      queue: rest,
      current: group,
      step: 'inspecting',
      inspeksi: null,
      masalah: [],
      error: null,
      uploadProgress: 0,
    });
    try {
      const insp = await geoApi.inspeksi(group, {
        onProgress: (p) => patchWizard({ uploadProgress: p }),
      });
      patchWizard({ inspeksi: insp, masalah: insp.masalah });
      if (insp.status === 'ditolak') {
        patchWizard({ step: 'rejected' });
      } else if (insp.status === 'perlu_konfirmasi' || !insp.crs) {
        patchWizard({ step: 'confirm-crs' });
      } else {
        await runImport(insp, insp.crs, undefined, false);
      }
    } catch (e) {
      patchWizard({ step: 'error', error: errorMessage(e) });
    }
  };

  return {
    // ---------------------------------------------------------------- Data Frame (Default tetap EPSG:4326)
    dataFrame: {
      crs: 'EPSG:4326',
      name: 'WGS 84 (Geographic)',
      unit: 'degrees',
      status: 'ready',
      error: null,
    },
    crsRevision: 0,

    setDataFrameCrs: async (input) => {
      const code = normalizeEpsg(input);
      const prev = get().dataFrame;
      if (!code) {
        set({
          dataFrame: {
            ...prev,
            error: `Kode CRS tidak valid: "${input}". Contoh: 32748 atau EPSG:32748.`,
          },
        });
        return false;
      }
      if (code === prev.crs && prev.status === 'ready') {
        set({ dataFrame: { ...prev, error: null } });
        return true;
      }
      const mySeq = ++dfSeq;
      set({ dataFrame: { ...prev, status: 'loading', error: null } });
      try {
        const info = await ensureCrs(code);
        if (mySeq !== dfSeq) return false;
        set((s) => ({
          dataFrame: {
            crs: info.code,
            name: info.name,
            unit: info.unit,
            status: 'ready',
            error: null,
          },
          crsRevision: s.crsRevision + 1,
        }));
        return true;
      } catch (e) {
        if (mySeq === dfSeq)
          set({ dataFrame: { ...prev, status: 'ready', error: errorMessage(e) } });
        return false;
      }
    },

    // ---------------------------------------------------------------- Alat
    activeTool: 'pan',
    selectMode: 'select-rect',
    setActiveTool: (tool) => set({ activeTool: tool }),
    setSelectMode: (mode) => set({ selectMode: mode, activeTool: mode }),

    snapping: { enabled: true, types: { point: true, end: true, vertex: true, edge: false } },
    toggleSnapping: () =>
      set((s) => ({ snapping: { ...s.snapping, enabled: !s.snapping.enabled } })),
    toggleSnapType: (type) =>
      set((s) => ({
        snapping: { ...s.snapping, types: { ...s.snapping.types, [type]: !s.snapping.types[type] } },
      })),

    editor: { active: false, tool: null, target: null },
    startEditing: (target) => {
      if (!canEditBoundaries(get().user)) {
        notify('Peran Anda tidak diizinkan mengedit batas.', 'error');
        return false;
      }
      set({ editor: { active: true, tool: 'edit-select', target } });
      return true;
    },
    stopEditing: () => set({ editor: { active: false, tool: null, target: null } }),
    setEditorTool: (tool) => {
      if (!get().editor.active) return;
      set((s) => ({ editor: { ...s.editor, tool } }));
    },

    selection: [],
    setSelection: (items) => set({ selection: items }),
    clearSelection: () => set({ selection: [] }),

    // ---------------------------------------------------------------- Layer
    layers: [],
    activeLayerId: null,
    basemapVisible: true,
    hierarchyVisibility: {},

    addLayer: (layer) => addWithHistory(layer),

    removeLayer: (id) => {
      const layer = get().layers.find((l) => l.id === id);
      if (!layer) return;
      const index = detachLayer(id);
      record(
        `Hapus layer: ${layer.name}`,
        () => insertLayer(layer, index),
        () => void detachLayer(id),
      );
    },

    moveLayer: (id, delta) => {
      if (!swapLayer(id, delta)) return;
      const nama = get().layers.find((l) => l.id === id)?.name ?? '';
      record(
        `Ubah urutan layer: ${nama}`,
        () => void swapLayer(id, (-delta) as -1 | 1),
        () => void swapLayer(id, delta),
      );
    },

    setLayerVisible: (id, visible) => {
      const layer = get().layers.find((l) => l.id === id);
      if (!layer || layer.visible === visible) return;
      setVisibleRaw(id, visible);
      record(
        `${visible ? 'Tampilkan' : 'Sembunyikan'} layer: ${layer.name}`,
        () => setVisibleRaw(id, !visible),
        () => setVisibleRaw(id, visible),
      );
    },

    setLayerOpacity: (id, opacity) =>
      patchLayer(id, { opacity: Math.min(1, Math.max(0, opacity)) }),

    setLayerStyle: (id, patch) =>
          set((s) => ({
            layers: s.layers.map((l) =>
              l.id === id && l.kind === 'vector-import' ? { ...l, style: { ...l.style, ...patch } } : l,
            ),
          })),

    setRasterStyle: (id, patch) =>
      set((s) => ({
        layers: s.layers.map((l) =>
          l.id === id && l.kind === 'raster-cog' ? { ...l, style: { ...l.style, ...patch } } : l,
        ),
      })),

    updateLayerGeojson: (id, geojson, actionLabel = 'Edit Geometri') => {
      const prev = get().layers.find((l) => l.id === id);
      if (!prev || prev.kind !== 'vector-import') return;
      const prevGeojson = prev.geojson;
      const applyFc = (fc: GeoJsonFeatureCollection) =>
        set((s) => ({
          layers: s.layers.map((l) =>
            l.id === id && l.kind === 'vector-import'
              ? {
                  ...l,
                  geojson: fc,
                  featureCount: fc.features.length,
                  bbox4326: bboxOf(fc),
                  geomKind: detectGeomKind(fc),
                }
              : l,
          ),
        }));

      applyFc(geojson);
      record(
        `${actionLabel}: ${prev.name}`,
        () => applyFc(prevGeojson),
        () => applyFc(geojson),
      );
    },

    renameLayer: (id, nama) => {
      const trimmed = nama.trim();
      if (trimmed) patchLayer(id, { name: trimmed });
    },
    setActiveLayer: (id) => set({ activeLayerId: id }),
    setRasterExtent: (id, extent4326) =>
      set((s) => ({
        layers: s.layers.map((l) =>
          l.id === id && l.kind === 'raster-cog' ? { ...l, extent4326 } : l,
        ),
      })),
    setBasemapVisible: (visible) => set({ basemapVisible: visible }),
    setHierarchyVisible: (key, visible) =>
      set((s) => ({ hierarchyVisibility: { ...s.hierarchyVisibility, [key]: visible } })),

    // ---------------------------------------------------------------- Impor
    importWizard: emptyWizard(),
    cogJobs: [],

    localLoads: [],

    loadLocalDataset: async (path) => {
      if (get().localLoads.some((l) => l.path === path)) return;
      const nama = path.split(/[\\/]/).pop() || 'Dataset Lokal';
      const jenisRaster: JenisRaster = guessRasterKind(nama);
      setTahap(path, nama, 'Memeriksa file...');
      try {
        const insp = await geoApi.inspeksiLokal(path);
        if (insp.status === 'ditolak') {
          notify(`${nama}: ${insp.masalah.join('; ') || 'file ditolak.'}`, 'error');
        } else if (insp.status === 'perlu_konfirmasi' || !insp.crs) {
          const w = get().importWizard;
          if (w.open || BUSY_STEPS.has(w.step)) {
            notify(`${nama}: perlu konfirmasi CRS. Tutup dialog impor lalu muat lagi.`, 'info');
          } else {
            menungguCrs.set(insp.file_id, { path, nama });
            set({
              importWizard: {
                ...emptyWizard(),
                open: true,
                step: 'confirm-crs',
                current: { nama, utama: new File([], nama), pendamping: [] },
                inspeksi: insp,
                masalah: insp.masalah,
                ortho: { jenis: jenisRaster },
              },
            });
          }
        } else {
          await imporDiLatar(insp, insp.crs, path, nama, jenisRaster);
        }
      } catch (e) {
        notify(`${nama}: ${errorMessage(e)}`, 'error');
      } finally {
        selesaiMuat(path);
      }
    },

    importFiles: async (files, ortho) => {
      const { groups, ditolak } = kelompokkanBerkas(files);
      ditolak.forEach((d) => notify(`${d.nama}: ${d.alasan}`, 'error'));
      if (groups.length === 0) return;

      const w = get().importWizard;
      const sibuk = BUSY_STEPS.has(w.step);
      patchWizard({
        open: true,
        queue: [...w.queue, ...groups],
        ortho: sibuk ? w.ortho : (ortho ?? null),
      });
      if (!sibuk) await nextImport();
    },

    confirmImportCrs: async (input, jenis) => {
      const w = get().importWizard;
      if (!w.inspeksi) return;
      const crs = normalizeEpsg(input);
      if (!crs) {
        patchWizard({ error: `Kode CRS tidak valid: "${input}". Contoh: 32748 atau EPSG:32748.` });
        return;
      }
      // Dataset dari Browser: tutup dialog, lanjutkan di latar belakang
      const lokal = menungguCrs.get(w.inspeksi.file_id);
      if (lokal) {
        const fileId = w.inspeksi.file_id;
        const jenisRaster = jenis ?? w.ortho?.jenis ?? guessRasterKind(lokal.nama);
        menungguCrs.delete(fileId);
        set({ importWizard: emptyWizard() });
        setTahap(lokal.path, lokal.nama, 'Menerapkan CRS...');
        try {
          const insp = await geoApi.konfirmasiCrs(fileId, crs);
          await imporDiLatar(insp, crs, lokal.path, lokal.nama, jenisRaster);
        } catch (e) {
          notify(`${lokal.nama}: ${errorMessage(e)}`, 'error');
        } finally {
          selesaiMuat(lokal.path);
        }
        return;
      }

      const isRaster = w.inspeksi.jenis === 'raster';
      if (isRaster && w.queue.length === 0) {
        set({ importWizard: emptyWizard() });
      } else {
        patchWizard({ step: 'importing', error: null });
      }

      try {
        const insp = await geoApi.konfirmasiCrs(w.inspeksi.file_id, crs);
        await runImport(insp, crs, jenis, true);
      } catch (e) {
        patchWizard({ open: true, step: 'confirm-crs', error: errorMessage(e) });
      }
    },

    skipCurrentImport: async () => {
      patchWizard({ step: 'idle', current: null, inspeksi: null, error: null, masalah: [] });
      await nextImport();
    },

    closeImportWizard: () => set({ importWizard: emptyWizard() }),

    dismissCogJob: (jobId) => {
      pollers.get(jobId)?.abort();
      pollers.delete(jobId);
      set((s) => ({ cogJobs: s.cogJobs.filter((j) => j.jobId !== jobId) }));
    },

    // ---------------------------------------------------------------- G4 dan G5
    measure: { busy: false, error: null, result: null },

    measureGeometry: async (geometri, label) => {
      const mySeq = ++measureSeq;
      set((s) => ({ measure: { ...s.measure, busy: true, error: null } }));
      try {
        const hasil = await geoApi.ukur(geometri);
        if (mySeq !== measureSeq) return;
        set({ measure: { busy: false, error: null, result: { ...hasil, label, at: Date.now() } } });
      } catch (e) {
        if (mySeq !== measureSeq) return;
        set((s) => ({ measure: { ...s.measure, busy: false, error: errorMessage(e) } }));
      }
    },

    clearMeasurement: () => {
      measureSeq++;
      set({ measure: { busy: false, error: null, result: null } });
    },

    exportLayer: async (layerId, format, crs) => {
      const layer = get().layers.find((l) => l.id === layerId);
      if (!layer || layer.kind !== 'vector-import') {
        notify('Ekspor hanya tersedia untuk layer vektor hasil impor.', 'error');
        return false;
      }
      const code = normalizeEpsg(crs);
      if (!code) {
        notify(`Kode CRS tujuan tidak valid: "${crs}".`, 'error');
        return false;
      }
      try {
        const { blob, catatan } = await geoApi.ekspor(layer.fileId, format, code);
        unduhBlob(blob, namaBerkasEkspor(layer.name, format, code));
        notify(catatan ? `Ekspor selesai. Catatan: ${catatan}` : 'Ekspor selesai.', 'success');
        return true;
      } catch (e) {
        notify(`Ekspor gagal: ${errorMessage(e)}`, 'error');
        return false;
      }
    },

    // ---------------------------------------------------------------- Riwayat
    undoStack: [],
    redoStack: [],

    undo: () => {
      const entry = get().undoStack.at(-1);
      if (!entry) return notify('Tidak ada aksi untuk di-Undo.');
      set((s) => ({ undoStack: s.undoStack.slice(0, -1) }));
      try {
        entry.undo();
        set((s) => ({ redoStack: [...s.redoStack, entry] }));
        notify(`Undo: ${entry.label}`);
      } catch (e) {
        set((s) => ({ undoStack: [...s.undoStack, entry] }));
        notify(`Undo gagal: ${errorMessage(e)}`, 'error');
      }
    },

    redo: () => {
      const entry = get().redoStack.at(-1);
      if (!entry) return notify('Tidak ada aksi untuk di-Redo.');
      set((s) => ({ redoStack: s.redoStack.slice(0, -1) }));
      try {
        entry.redo();
        set((s) => ({ undoStack: [...s.undoStack, entry] }));
        notify(`Redo: ${entry.label}`);
      } catch (e) {
        set((s) => ({ redoStack: [...s.redoStack, entry] }));
        notify(`Redo gagal: ${errorMessage(e)}`, 'error');
      }
    },

    // ---------------------------------------------------------------- Akun
    user: null,
    authStatus: 'unknown',

    hydrateSession: async () => {
      if (!getToken()) {
        set({ user: null, authStatus: 'anon' });
        return;
      }
      try {
        const user = await authApi.me();
        set({ user, authStatus: 'authed' });
        void get().loadEstates();
      } catch {
        setToken(null);
        set({ user: null, authStatus: 'anon' });
      }
    },

    login: async (username, password) => {
      const user = await authApi.login(username.trim(), password);
      set({ user, authStatus: 'authed' });
      void get().loadEstates();
    },

    registerAndLogin: async (payload) => {
      await authApi.register({
        ...payload,
        username: payload.username.trim(),
        full_name: payload.full_name.trim(),
      });
      await get().login(payload.username, payload.password);
    },

    logout: () => {
      authApi.logout();
      get().stopEditing();
      set({
        user: null,
        authStatus: 'anon',
        estates: [],
        estatesStatus: 'idle',
        estatesError: null,
        selectedEstateId: null,
      });
    },

    // ---------------------------------------------------------------- Hierarki
    estates: [],
    estatesStatus: 'idle',
    estatesError: null,
    selectedEstateId: null,

    loadEstates: async () => {
      set({ estatesStatus: 'loading', estatesError: null });
      try {
        const estates = await kebunApi.listEstates();
        set((s) => ({
          estates,
          estatesStatus: 'ready',
          selectedEstateId:
            s.selectedEstateId !== null && estates.some((e) => e.id === s.selectedEstateId)
              ? s.selectedEstateId
              : (estates[0]?.id ?? null),
        }));
      } catch (e) {
        set({ estatesStatus: 'error', estatesError: errorMessage(e) });
      }
    },

    selectEstate: (id) => set({ selectedEstateId: id }),

    applyEstateCrs: async () => {
      const { estates, selectedEstateId } = get();
      const estate = estates.find((e) => e.id === selectedEstateId);
      if (!estate) return false;
      return get().setDataFrameCrs(`EPSG:${estate.default_utm_epsg}`);
    },

    // ---------------------------------------------------------------- UI
    toasts: [],
    notify,
    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  };
});

export function initGisStore(): () => void {
  initProjections();
  const onUnauthorized = () => {
    if (useGisStore.getState().user) {
      useGisStore.getState().logout();
      useGisStore.getState().notify('Sesi berakhir. Silakan masuk kembali.', 'error');
    }
  };
  window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  void useGisStore.getState().hydrateSession();
  return () => {
    window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    pollers.forEach((ac) => ac.abort());
    pollers.clear();
  };
}

export const selectCanEdit = (s: GisState) => canEditBoundaries(s.user);
export const selectActiveLayer = (s: GisState) => s.layers.find((l) => l.id === s.activeLayerId);
