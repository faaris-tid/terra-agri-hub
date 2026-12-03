import axios, { type AxiosInstance } from 'axios';

/**
 * Klien HTTP bersama untuk seluruh API Terra Agri Hub.
 *
 * VITE_API_URL mengikuti konvensi PR #3 dan BERAKHIR dengan '/api', mis.
 *   VITE_API_URL=http://localhost:8000/api
 * Endpoint geoprocessing ada di `${API_URL}/geo`, berkas COG disajikan dari origin server.
 */
export const API_URL: string =
  (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:8000/api';

/** Origin server tanpa '/api', untuk URL berkas statis (/files/...). */
export const FILE_ORIGIN: string = API_URL.replace(/\/api\/?$/, '');

export const TOKEN_KEY = 'terra_agri_token';
/** Dipancarkan di window saat server membalas 401 padahal token ada (sesi habis). */
export const UNAUTHORIZED_EVENT = 'terra:unauthorized';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null; // mode privat atau penyimpanan diblokir
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* penyimpanan tidak tersedia: sesi hanya bertahan selama tab terbuka */
  }
}

/** Galat API dengan pesan yang sudah siap ditampilkan ke pengguna. */
export class ApiError extends Error {
  readonly status: number | null;
  readonly detail: unknown;

  constructor(message: string, status: number | null = null, detail?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

/** FastAPI: `detail` bisa string (HTTPException) atau daftar galat validasi Pydantic. */
function detailToMessage(detail: unknown, fallback: string): string {
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const pesan = detail
      .map((d): string | null => {
        if (typeof d === 'string') return d;
        if (d && typeof d === 'object') {
          const o = d as Record<string, unknown>;
          if (typeof o.msg === 'string') {
            const lokasi = Array.isArray(o.loc) ? o.loc.slice(1).join('.') : '';
            return lokasi ? `${lokasi}: ${o.msg}` : o.msg;
          }
        }
        return null;
      })
      .filter((m): m is string => m !== null);
    if (pesan.length) return pesan.join('; ');
  }
  return fallback;
}

export function isAbortError(e: unknown): boolean {
  return axios.isCancel(e) || (e instanceof DOMException && e.name === 'AbortError');
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  return 'Terjadi kesalahan yang tidak diketahui.';
}

export const http: AxiosInstance = axios.create({
  baseURL: API_URL,
  // Unggahan ortho bisa berukuran GB: panggil dengan { timeout: 0 } (lihat geoApi.inspeksi).
  timeout: 60_000,
});

http.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

http.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (axios.isCancel(error)) throw error;
    if (!axios.isAxiosError(error)) throw error;

    const res = error.response;
    if (!res) {
      throw new ApiError(
        error.code === 'ECONNABORTED'
          ? 'Permintaan melewati batas waktu.'
          : 'Server tidak bisa dihubungi. Periksa koneksi dan pastikan backend berjalan.',
      );
    }

    // Unduhan memakai responseType 'blob': badan galat juga berupa Blob, uraikan dulu.
    let data: unknown = res.data;
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      try {
        data = JSON.parse(await data.text());
      } catch {
        data = undefined;
      }
    }
    const detail =
      data && typeof data === 'object' ? (data as Record<string, unknown>).detail : undefined;

    if (res.status === 401 && getToken()) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));

    throw new ApiError(
      detailToMessage(detail, `${res.status} ${res.statusText || 'Permintaan gagal'}`),
      res.status,
      detail,
    );
  },
);
