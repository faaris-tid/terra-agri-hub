export interface UserProfile {
  id: number;
  username: string;
  full_name: string;
  role: 'admin' | 'manager' | 'surveyor' | string;
  is_active: boolean;
}

export interface BlokItem {
  id: number;
  divisi_id: number;
  kode_blok: string;
  tahun_tanam?: number | null;
  luas_ha?: number | null;
  jumlah_pokok?: number | null;
  geom_geojson?: string | null;
}

export interface DivisiItem {
  id: number;
  estate_id: number;
  kode_divisi: string;
  nama_divisi: string;
  geom_geojson?: string | null;
  blok_list: BlokItem[];
}

export interface EstateItem {
  id: number;
  kode_estate: string;
  nama_estate: string;
  default_utm_epsg: number;
  geom_geojson?: string | null;
  divisi_list: DivisiItem[];
}
