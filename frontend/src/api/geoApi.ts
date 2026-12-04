import { http, FILE_ORIGIN, setToken, isAbortError, ApiError } from './axiosClient';
import type {
  BerkasDitolak,
  BerkasGroup,
  BlokCreate,
  CrsLookupResponse,
  DivisiCreate,
  EstateCreate,
  EstateItem,
  FormatEkspor,
  GeoJsonGeometry,
  HasilEkspor,
  HasilUkur,
  ImporRasterRequest,
  ImporVektorResponse,
  InspeksiResponse,
  JobCOG,
  RegisterPayload,
  UserProfile,
} from '../modules/webgis/types/gis.types';

const GEO = '/geo';

// ---------------------------------------------------------------------------
// Pengelompokan berkas (drag-and-drop dan Add Data)
// ---------------------------------------------------------------------------

/** Pendamping Shapefile. .shp adalah berkas utama; .shx dan .dbf wajib, .prj menentukan CRS. */
const SHP_PENDAMPING = new Set(['shx', 'dbf', 'prj', 'cpg', 'sbn', 'sbx', 'qix', 'qpj', 'xml']);
const UTAMA_SATU_FILE = new Set(['geojson', 'json', 'kml', 'kmz', 'gpkg', 'tif', 'tiff']);

const ekstensi = (nama: string) => (nama.includes('.') ? nama.split('.').pop()!.toLowerCase() : '');
const tanpaEkstensi = (nama: string) => nama.replace(/\.[^.]+$/, '');

/**
 * Kelompokkan File menjadi dataset. Beberapa berkas Shapefile dengan nama dasar sama
 * dijadikan satu kelompok; format lain masing-masing satu kelompok.
 *
 * ZIP ditolak karena G1 (inspeksi_file) membaca satu path berkas dan tidak membuka arsip.
 */
export function kelompokkanBerkas(files: File[]): {
  groups: BerkasGroup[];
  ditolak: BerkasDitolak[];
} {
  const groups: BerkasGroup[] = [];
  const ditolak: BerkasDitolak[] = [];
  const shpByStem = new Map<string, BerkasGroup>();
  const pendampingYatim: File[] = [];

  // Berkas .shp didaftarkan lebih dulu agar pendampingnya bisa dipasangkan apa pun urutan drop-nya.
  for (const f of files) {
    if (ekstensi(f.name) === 'shp') {
      const g: BerkasGroup = { nama: f.name, utama: f, pendamping: [] };
      shpByStem.set(tanpaEkstensi(f.name).toLowerCase(), g);
      groups.push(g);
    }
  }

  for (const f of files) {
    const ext = ekstensi(f.name);
    if (ext === 'shp') continue;
    if (SHP_PENDAMPING.has(ext)) {
      const g = shpByStem.get(tanpaEkstensi(f.name).toLowerCase());
      if (g) g.pendamping.push(f);
      else pendampingYatim.push(f);
    } else if (UTAMA_SATU_FILE.has(ext)) {
      groups.push({ nama: f.name, utama: f, pendamping: [] });
    } else if (ext === 'zip' || ext === 'rar' || ext === '7z') {
      ditolak.push({
        nama: f.name,
        alasan: 'Arsip belum didukung. Unggah berkas Shapefile (.shp, .shx, .dbf, .prj) langsung.',
      });
    } else {
      ditolak.push({ nama: f.name, alasan: `Format ".${ext || '?'}" belum didukung.` });
    }
  }

  // .prj/.dbf tanpa .shp pasangannya bukan dataset; laporkan agar tidak hilang diam-diam.
  for (const f of pendampingYatim) {
    ditolak.push({ nama: f.name, alasan: 'Berkas pendamping tanpa .shp pasangannya.' });
  }

  return { groups, ditolak };
}

// ---------------------------------------------------------------------------
// Geoprocessing G1-G5 (backend/main.py, prefix /api/geo)
// ---------------------------------------------------------------------------

export interface UploadOptions {
  signal?: AbortSignal;
  /** Persentase 0..100. */
  onProgress?: (persen: number) => void;
}

export interface PollOptions {
  signal?: AbortSignal;
  onUpdate?: (job: JobCOG) => void;
  intervalMs?: number;
  /** Batas total polling. Bawaan 30 menit; ortho besar bisa lama. */
  maxMs?: number;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Dibatalkan', 'AbortError'));
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new DOMException('Dibatalkan', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export const geoApi = {
  /**
   * G1. Berkas utama dikirim di field `file` (yang dibaca backend saat ini) dan pendampingnya
   * di field `files`. Backend lama mengabaikan `files`, sehingga Shapefile baru lolos setelah
   * backend menyimpan semua berkas ke satu folder (lihat CATATAN_KONTRAK_BACKEND.md).
   */
  async inspeksi(group: BerkasGroup, opts: UploadOptions = {}): Promise<InspeksiResponse> {
    const fd = new FormData();
    fd.append('file', group.utama, group.utama.name);
    group.pendamping.forEach((f) => fd.append('files', f, f.name));
    const { data } = await http.post<InspeksiResponse>(`${GEO}/inspeksi`, fd, {
      signal: opts.signal,
      timeout: 0,
      onUploadProgress: (e) => {
        if (e.total) opts.onProgress?.(Math.round((e.loaded / e.total) * 100));
      },
    });
    return data;
  },

  /** G1. Inspeksi file langsung dari disk komputer backend (tanpa unggah). */
  async inspeksiLokal(pathLokal: string): Promise<InspeksiResponse> {
    const { data } = await http.post<InspeksiResponse>(
      `${GEO}/inspeksi-lokal`,
      { path_lokal: pathLokal },
      { timeout: 0 },
    );
    return data;
  },

  /** G1. Konfirmasi CRS oleh pengguna. Server membalas HasilInspeksi berstatus 'ok'. */
  async konfirmasiCrs(fileId: string, crs: string): Promise<InspeksiResponse> {
    const { data } = await http.post<InspeksiResponse>(`${GEO}/konfirmasi-crs`, {
      file_id: fileId,
      crs,
    });
    return data;
  },

  /** G2. Reproyeksi ke EPSG:4326. Hasilnya `geojson` string; urai dengan JSON.parse. */
  async imporVektor(fileId: string, crsSumber: string, signal?: AbortSignal) {
    const { data } = await http.post<ImporVektorResponse>(
      `${GEO}/impor-vektor`,
      { file_id: fileId, crs_sumber: crsSumber },
      { signal, timeout: 5 * 60_000 },
    );
    return data;
  },

  /** G3. Memulai konversi COG sebagai tugas latar belakang. */
  async mulaiCog(req: ImporRasterRequest): Promise<JobCOG> {
    const { data } = await http.post<JobCOG>(`${GEO}/impor-raster`, req);
    return data;
  },

  async statusCog(jobId: string, signal?: AbortSignal): Promise<JobCOG> {
    const { data } = await http.get<JobCOG>(`${GEO}/impor-raster/${encodeURIComponent(jobId)}`, {
      signal,
    });
    return data;
  },

  /**
   * Polling status G3 sampai 'selesai' atau 'gagal'. Dapat dibatalkan lewat `signal`.
   * Galat jaringan sesaat ditoleransi 3 kali beruntun. 404 berarti job hilang (daftar job
   * di backend disimpan di memori, hilang saat server restart), langsung dilaporkan.
   */
  async pollCog(jobId: string, opts: PollOptions = {}): Promise<JobCOG> {
    const { signal, onUpdate, intervalMs = 1500, maxMs = 30 * 60_000 } = opts;
    const mulai = Date.now();
    let gagalBeruntun = 0;

    for (;;) {
      if (signal?.aborted) throw new DOMException('Dibatalkan', 'AbortError');
      try {
        const job = await geoApi.statusCog(jobId, signal);
        gagalBeruntun = 0;
        onUpdate?.(job);
        if (job.status === 'selesai' || job.status === 'gagal') return job;
      } catch (e) {
        if (isAbortError(e)) throw e;
        if (e instanceof ApiError && e.status === 404) {
          throw new ApiError(
            'Job konversi tidak ditemukan di server (server mungkin dimulai ulang). Unggah ulang berkasnya.',
            404,
          );
        }
        if (++gagalBeruntun >= 3) throw e;
      }
      if (Date.now() - mulai > maxMs) {
        throw new ApiError('Konversi melewati batas waktu pemantauan. Periksa status di server.');
      }
      await sleep(intervalMs, signal);
    }
  },

  /** G4. Luas atau panjang geodesik. `geometri` GeoJSON dalam EPSG:4326, urutan [lon, lat]. */
  async ukur(geometri: GeoJsonGeometry, signal?: AbortSignal): Promise<HasilUkur> {
    const { data } = await http.post<HasilUkur>(`${GEO}/ukur`, { geometri }, { signal });
    return data;
  },

  /**
   * G5. Hanya untuk dataset yang sudah lewat imporVektor (server membaca out_4326.geojson
   * milik file_id tersebut).
   */
  async ekspor(fileId: string, format: FormatEkspor, crsTujuan: string): Promise<HasilEkspor> {
    const res = await http.post<Blob>(
      `${GEO}/ekspor`,
      { file_id: fileId, format, crs_tujuan: crsTujuan },
      { responseType: 'blob', timeout: 5 * 60_000 },
    );
    return { blob: res.data, catatan: String(res.headers['x-catatan-ekspor'] ?? '') };
  },

  /**
   * Pencarian kode EPSG bebas lewat database PROJ di server (endpoint BARU, belum ada di
   * backend; lihat CATATAN_KONTRAK_BACKEND.md). 404 berarti kode tidak dikenal PROJ.
   */
  async cariCrs(kode: number | string, signal?: AbortSignal): Promise<CrsLookupResponse> {
    const { data } = await http.get<CrsLookupResponse>(`${GEO}/crs/${encodeURIComponent(String(kode))}`, {
      signal,
    });
    return data;
  },

  /** URL absolut untuk berkas statis server (COG). Masukkan ini ke `ol/source/GeoTIFF`. */
  fileUrl(path: string): string {
    return /^https?:\/\//i.test(path) ? path : `${FILE_ORIGIN}${path.startsWith('/') ? '' : '/'}${path}`;
  },
};

export function namaBerkasEkspor(nama: string, format: FormatEkspor, crs: string): string {
  const dasar = tanpaEkstensi(nama).replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'ekspor';
  const ext = format === 'shapefile' ? 'zip' : format === 'gpkg' ? 'gpkg' : 'geojson';
  return `${dasar}_${crs.replace(':', '')}.${ext}`;
}

/** Mengunduh Blob lewat tautan sementara. */
export function unduhBlob(blob: Blob, namaBerkas: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = namaBerkas;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ---------------------------------------------------------------------------
// Akun dan hierarki kebun (backend/app/main.py, PR #3, prefix /api)
// ---------------------------------------------------------------------------

export const authApi = {
  async login(username: string, password: string): Promise<UserProfile> {
    const body = new URLSearchParams({ username, password });
    const { data } = await http.post<{ access_token: string }>('/auth/login', body);
    setToken(data.access_token);
    return authApi.me();
  },

  async register(payload: RegisterPayload): Promise<UserProfile> {
    const { data } = await http.post<UserProfile>('/auth/register', payload);
    return data;
  },

  async me(): Promise<UserProfile> {
    const { data } = await http.get<UserProfile>('/auth/me');
    return data;
  },

  logout(): void {
    setToken(null);
  },
};

export const kebunApi = {
  async listEstates(): Promise<EstateItem[]> {
    const { data } = await http.get<EstateItem[]>('/estates');
    return data;
  },
  async createEstate(payload: EstateCreate): Promise<EstateItem> {
    const { data } = await http.post<EstateItem>('/estates', payload);
    return data;
  },
  async createDivisi(payload: DivisiCreate): Promise<{ id: number; kode_divisi: string; nama_divisi: string }> {
    const { data } = await http.post('/divisi', payload);
    return data;
  },
  async createBlok(payload: BlokCreate): Promise<{ id: number; kode_blok: string }> {
    const { data } = await http.post('/blok', payload);
    return data;
  },
  // Belum ada di backend: PUT /blok/{id} (ubah geometri dan atribut dari Editor Tools) dan
  // DELETE. PR #3 hanya menyediakan POST. Ditambahkan setelah endpoint tersedia.
};
