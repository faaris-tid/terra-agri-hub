import proj4 from 'proj4';
import { register } from 'ol/proj/proj4';
import { get as getProjection, transform } from 'ol/proj';
import { geoApi } from '../../../api/geoApi';
import type { CrsCode, CrsInfo, CrsLookupResponse, CrsPreset, CrsUnit } from '../types/gis.types';

/**
 * Registrasi CRS untuk OpenLayers + proj4js dan pencarian kode EPSG.
 *
 * Tiga lapis CRS (spesifikasi bagian 5):
 *  - Tampilan (Data Frame): bebas diganti pengguna, hanya memengaruhi proyeksi View.
 *  - Data: selalu EPSG:4326, asli dicatat di import_log.
 *  - Hitung/ekspor: dikerjakan server (geodesik), tidak bergantung CRS layar.
 * Modul ini hanya mengurus lapis tampilan.
 */

export const UTM_ZONE_MIN = 46;
export const UTM_ZONE_MAX = 54;
export type Hemisphere = 'N' | 'S';

export const utmEpsg = (zone: number, hemi: Hemisphere): CrsCode =>
  `EPSG:${(hemi === 'N' ? 32600 : 32700) + zone}` as CrsCode;

/** 'EPSG:32748' -> { zone: 48, hemi: 'S' }; null bila bukan UTM WGS84 zona 46-54. */
export function parseUtmEpsg(code: string): { zone: number; hemi: Hemisphere } | null {
  const m = /^EPSG:(326|327)(\d{2})$/.exec(code);
  if (!m) return null;
  const zone = Number(m[2]);
  if (zone < UTM_ZONE_MIN || zone > UTM_ZONE_MAX) return null;
  return { zone, hemi: m[1] === '326' ? 'N' : 'S' };
}

/** Preset Data Frame (spesifikasi bagian 6). DGN95/TM-3 sengaja belum ada (tahap lanjutan). */
export const DATA_FRAME_PRESETS: CrsPreset[] = (() => {
  const list: CrsPreset[] = [
    { code: 'EPSG:3857', name: 'WGS 84 / Pseudo-Mercator', group: 'Global' },
    { code: 'EPSG:4326', name: 'WGS 84', group: 'Global' },
  ];
  for (let z = UTM_ZONE_MIN; z <= UTM_ZONE_MAX; z++) {
    list.push({ code: utmEpsg(z, 'S'), name: `WGS 84 / UTM zona ${z}S`, group: 'UTM Selatan' });
  }
  for (let z = UTM_ZONE_MIN; z <= UTM_ZONE_MAX; z++) {
    list.push({ code: utmEpsg(z, 'N'), name: `WGS 84 / UTM zona ${z}N`, group: 'UTM Utara' });
  }
  return list;
})();

const presetByCode = new Map<string, CrsPreset>(DATA_FRAME_PRESETS.map((p) => [p.code, p]));

let initialized = false;

/** Mendaftarkan UTM 46-54 N/S ke proj4 lalu ke OpenLayers. Aman dipanggil berulang. */
export function initProjections(): void {
  if (initialized) return;
  for (let z = UTM_ZONE_MIN; z <= UTM_ZONE_MAX; z++) {
    proj4.defs(utmEpsg(z, 'S'), `+proj=utm +zone=${z} +south +datum=WGS84 +units=m +no_defs +type=crs`);
    proj4.defs(utmEpsg(z, 'N'), `+proj=utm +zone=${z} +datum=WGS84 +units=m +no_defs +type=crs`);
  }
  register(proj4); // EPSG:3857 dan EPSG:4326 sudah dikenal OpenLayers sejak awal
  initialized = true;
}

/** '32748', 'epsg:32748', ' EPSG:32748 ' -> 'EPSG:32748'. Selain itu null. */
export function normalizeEpsg(input: string): CrsCode | null {
  const m = /^(?:EPSG:)?(\d{4,6})$/i.exec(input.trim());
  return m ? (`EPSG:${Number(m[1])}` as CrsCode) : null;
}

const isGeographicCode = (code: string) => code === 'EPSG:4326';

function builtinInfo(code: CrsCode): CrsInfo | null {
  const preset = presetByCode.get(code);
  if (!preset) return null;
  const geo = isGeographicCode(code);
  return { code, name: preset.name, unit: geo ? 'degrees' : 'm', isGeographic: geo, source: 'builtin' };
}

const serverInfo = new Map<CrsCode, CrsInfo>();
const inflight = new Map<CrsCode, Promise<CrsInfo>>();

/** Info CRS yang sudah diketahui tanpa permintaan jaringan; undefined bila belum terdaftar. */
export function getKnownCrs(code: CrsCode): CrsInfo | undefined {
  return builtinInfo(code) ?? serverInfo.get(code);
}

export type CrsLoader = (kode: number) => Promise<CrsLookupResponse>;

/**
 * Pastikan `code` dikenal OpenLayers sehingga bisa dipakai sebagai proyeksi View.
 * Preset langsung siap. Kode lain diminta ke server (database PROJ yang sama dengan
 * hitungan di backend), didaftarkan ke proj4 lalu ke OpenLayers. Melempar Error berpesan
 * jelas bila kode tidak dikenal. Permintaan bersamaan untuk kode yang sama digabung.
 */
export async function ensureCrs(
  code: CrsCode,
  loader: CrsLoader = (k) => geoApi.cariCrs(k),
): Promise<CrsInfo> {
  initProjections();

  const known = getKnownCrs(code);
  if (known && getProjection(code)) return known;

  const pending = inflight.get(code);
  if (pending) return pending;

  const job = (async (): Promise<CrsInfo> => {
    const kode = Number(code.slice('EPSG:'.length));
    let res: CrsLookupResponse;
    try {
      res = await loader(kode);
    } catch (e) {
      const pesan = e instanceof Error ? e.message : String(e);
      throw new Error(`CRS ${code} tidak bisa dimuat: ${pesan}`);
    }
    if (!res.proj4) throw new Error(`CRS ${code} tidak punya definisi PROJ yang bisa dipakai di peta.`);

    proj4.defs(code, res.proj4);
    register(proj4);
    if (!getProjection(code)) throw new Error(`CRS ${code} tidak bisa didaftarkan ke peta.`);

    const info: CrsInfo = {
      code,
      name: res.name || code,
      unit: res.unit,
      isGeographic: res.is_geographic,
      source: 'server',
    };
    serverInfo.set(code, info);
    return info;
  })();

  inflight.set(code, job);
  try {
    return await job;
  } finally {
    inflight.delete(code);
  }
}

// ---------------------------------------------------------------------------
// Koordinat dan zona
// ---------------------------------------------------------------------------

/** Transformasi satu koordinat [x, y] antar CRS yang sudah terdaftar. */
export function transformCoordinate(
  coord: [number, number],
  dari: string,
  ke: string,
): [number, number] {
  const [x, y] = transform(coord, dari, ke);
  return [x, y];
}

export interface CursorText {
  /** Selalu derajat desimal WGS84, mis. '1.23456° S, 117.50000° E'. */
  lonLat: string;
  /** Koordinat dalam CRS Data Frame; null bila CRS-nya sudah berupa derajat. */
  projected: string | null;
}

/** Teks koordinat kursor untuk StatusBar. `coord` dalam proyeksi View (CRS Data Frame). */
export function formatCursor(coord: [number, number], crs: string, unit: CrsUnit): CursorText | null {
  const [lon, lat] = crs === 'EPSG:4326' ? coord : transformCoordinate(coord, crs, 'EPSG:4326');
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  const lonLat = `${Math.abs(lat).toFixed(5)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(5)}° ${lon >= 0 ? 'E' : 'W'}`;
  const projected =
    unit === 'degrees' ? null : `${coord[0].toFixed(2)} mE, ${coord[1].toFixed(2)} mN (${crs})`;
  return { lonLat, projected };
}

/** Zona UTM WGS84 yang melingkupi titik; null bila di luar zona 46-54 yang didukung. */
export function suggestUtmEpsg(lon: number, lat: number): CrsCode | null {
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < -180 || lon > 180 || lat < -90 || lat > 90) {
    return null;
  }
  const zone = Math.floor((lon + 180) / 6) + 1;
  if (zone < UTM_ZONE_MIN || zone > UTM_ZONE_MAX) return null;
  return utmEpsg(zone, lat >= 0 ? 'N' : 'S');
}

export function crsLabel(code: string): string {
  return presetByCode.get(code)?.name ?? serverInfo.get(code as CrsCode)?.name ?? code;
}
