import type { CategoryRule, ColorRampId, GeoJsonFeature, GraduatedBreak } from '../types/gis.types';

export interface ColorRampDef {
  id: ColorRampId;
  name: string;
  stops: string[]; // Hex colors dari rendah ke tinggi
}

export const COLOR_RAMPS: Record<ColorRampId, ColorRampDef> = {
  terrain: {
    id: 'terrain',
    name: 'Terrain (Elevasi)',
    stops: ['#1d4ed8', '#10b981', '#84cc16', '#facc15', '#ea580c', '#991b1b', '#f8fafc'],
  },
  viridis: {
    id: 'viridis',
    name: 'Viridis',
    stops: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
  },
  spectral: {
    id: 'spectral',
    name: 'Spectral (Merah–Biru)',
    stops: ['#2b83ba', '#abdda4', '#ffffbf', '#fdae61', '#d7191c'],
  },
  inferno: {
    id: 'inferno',
    name: 'Inferno (Panas)',
    stops: ['#000004', '#57106e', '#bc3754', '#f98e09', '#fcffa4'],
  },
  blues: {
    id: 'blues',
    name: 'Blues (Biru Gradasi)',
    stops: ['#eff6ff', '#93c5fd', '#3b82f6', '#1d4ed8', '#1e3a8a'],
  },
  greens: {
    id: 'greens',
    name: 'Greens (Hijau Kebun)',
    stops: ['#f0fdf4', '#86efac', '#22c55e', '#15803d', '#14532d'],
  },
  grayscale: {
    id: 'grayscale',
    name: 'Grayscale (Hitam–Putih)',
    stops: ['#0f172a', '#475569', '#94a3b8', '#e2e8f0', '#ffffff'],
  },
};

export function rampCssGradient(rampId: ColorRampId): string {
  const stops = (COLOR_RAMPS[rampId] ?? COLOR_RAMPS.terrain).stops;
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sNorm * Math.min(lNorm, 1 - lNorm);
  const f = (n: number) =>
    lNorm - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return (
    '#' +
    [f(0), f(8), f(4)]
      .map((x) => Math.round(x * 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Ambil N warna terdistribusi merata dari sebuah Color Ramp */
export function sampleRampColors(rampId: ColorRampId, count: number): string[] {
  const stops = (COLOR_RAMPS[rampId] ?? COLOR_RAMPS.terrain).stops.map(hexToRgb);
  if (count <= 1) return [rgbToHex(...stops[Math.floor(stops.length / 2)])];
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const pos = t * (stops.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(stops.length - 1, lo + 1);
    const frac = pos - lo;
    const r = stops[lo][0] + (stops[hi][0] - stops[lo][0]) * frac;
    const g = stops[lo][1] + (stops[hi][1] - stops[lo][1]) * frac;
    const b = stops[lo][2] + (stops[hi][2] - stops[lo][2]) * frac;
    out.push(rgbToHex(r, g, b));
  }
  return out;
}

const DISTINCT_COLORS = [
  '#2563eb', '#16a34a', '#ea580c', '#9333ea', '#e11d48',
  '#0891b2', '#ca8a04', '#4f46e5', '#0d9488', '#db2777',
  '#65a30d', '#d97706', '#7c3aed', '#0284c7', '#be123c',
];

export function generateCategories(
  features: GeoJsonFeature[],
  field: string,
  maxCategories = 2000,
): CategoryRule[] {
  const uniq = new Set<string>();
  for (const f of features) {
    const raw = f.properties?.[field];
    const key = raw === null || raw === undefined || raw === '' ? '(Kosong)' : String(raw);
    uniq.add(key);
    if (uniq.size >= maxCategories) break;
  }
  return Array.from(uniq)
    .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }))
    .map((val, idx) => {
      if (idx < DISTINCT_COLORS.length) {
        return { value: val, label: val, color: DISTINCT_COLORS[idx] };
      }
      // Golden angle distribution agar 200++ kelas punya warna unik & kontras
      const hue = (idx * 137.508) % 360;
      const sat = 65 + (idx % 3) * 10; // 65%, 75%, 85%
      const light = 42 + (idx % 4) * 6; // 42%, 48%, 54%, 60%
      return {
        value: val,
        label: val,
        color: hslToHex(hue, sat, light),
      };
    });
}

export function generateGraduatedBreaks(
  features: GeoJsonFeature[],
  field: string,
  numClasses: number,
  method: 'equal' | 'quantile',
  ramp: ColorRampId,
): GraduatedBreak[] {
  const nums = features
    .map((f) => Number(f.properties?.[field]))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);

  if (nums.length === 0) return [];
  const k = Math.max(2, Math.min(10, numClasses));
  const colors = sampleRampColors(ramp, k);
  const minAll = nums[0];
  const maxAll = nums[nums.length - 1];

  const breaks: GraduatedBreak[] = [];
  if (minAll === maxAll) {
    return [{ min: minAll, max: maxAll, label: `${minAll}`, color: colors[0] }];
  }

  for (let i = 0; i < k; i++) {
    let lo: number;
    let hi: number;
    if (method === 'quantile') {
      const idxLo = Math.floor((i / k) * (nums.length - 1));
      const idxHi = Math.floor(((i + 1) / k) * (nums.length - 1));
      lo = nums[idxLo];
      hi = nums[idxHi];
    } else {
      const step = (maxAll - minAll) / k;
      lo = minAll + i * step;
      hi = i === k - 1 ? maxAll : minAll + (i + 1) * step;
    }
    const fmt = (n: number) =>
      Number.isInteger(n) ? n.toLocaleString('id-ID') : n.toFixed(2);
    breaks.push({
      min: lo,
      max: hi,
      label: `${fmt(lo)} – ${fmt(hi)}`,
      color: colors[i],
    });
  }
  return breaks;
}
