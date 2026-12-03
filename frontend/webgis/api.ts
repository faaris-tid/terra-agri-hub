// Sama dengan frontend/geoApi.ts. Alamat backend bisa diganti lewat VITE_API_URL.
const BASE: string = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000";
const API_URL = `${BASE}/api/geo`;
export const FILE_ORIGIN = BASE;

export interface HasilInspeksi {
  file_id: string;
  jenis: "vektor" | "raster" | "tidak_dikenal";
  format: string;
  status: "ok" | "perlu_konfirmasi" | "ditolak";
  crs: string;
  masalah: string[];
}

async function postJson(path: string, body: object) {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = "";
    try { detail = (await res.json()).detail; } catch { detail = res.statusText; }
    throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  return res.json();
}

export async function inspeksiFile(file: File): Promise<HasilInspeksi> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_URL}/inspeksi`, { method: "POST", body: fd });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
export const konfirmasiCRS = (fileId: string, crs: string): Promise<HasilInspeksi> =>
  postJson("/konfirmasi-crs", { file_id: fileId, crs });
export const imporVektor = (fileId: string, crsSumber: string) =>
  postJson("/impor-vektor", { file_id: fileId, crs_sumber: crsSumber });
export const mulaiCOG = (fileId: string, jenis: "ortho" | "dsm", crsSumber: string) =>
  postJson("/impor-raster", { file_id: fileId, jenis, crs_sumber: crsSumber });
export async function cekStatusCOG(jobId: string) {
  const res = await fetch(`${API_URL}/impor-raster/${jobId}`);
  if (!res.ok) throw new Error((await res.json()).detail);
  return res.json();
}
export const ukurGeometri = (geometri: object) => postJson("/ukur", { geometri });
