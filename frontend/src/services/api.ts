import type { EstateItem, UserProfile } from '../types/agri';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

const TOKEN_KEY = 'terra_agri_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function authFetch(path: string, options: RequestInit = {}) {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!headers.has('Content-Type') && !(options.body instanceof URLSearchParams)) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || 'Permintaan API gagal');
  }
  return res.json();
}

export const api = {
  async login(username: string, password: string): Promise<UserProfile> {
    const body = new URLSearchParams();
    body.append('username', username);
    body.append('password', password);

    const data = await authFetch('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    setToken(data.access_token);
    return this.getMe();
  },

  async register(payload: {
    username: string;
    full_name: string;
    password: string;
    role: string;
  }): Promise<UserProfile> {
    return authFetch('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getMe(): Promise<UserProfile> {
    return authFetch('/auth/me');
  },

  async getEstates(): Promise<EstateItem[]> {
    return authFetch('/estates');
  },

  async createEstate(payload: {
    kode_estate: string;
    nama_estate: string;
    default_utm_epsg: number;
    geojson?: string;
  }): Promise<EstateItem> {
    return authFetch('/estates', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async createDivisi(payload: {
    estate_id: number;
    kode_divisi: string;
    nama_divisi: string;
    geojson?: string;
  }) {
    return authFetch('/divisi', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async createBlok(payload: {
    divisi_id: number;
    kode_blok: string;
    tahun_tanam?: number;
    luas_ha?: number;
    jumlah_pokok?: number;
    geojson?: string;
  }) {
    return authFetch('/blok', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
