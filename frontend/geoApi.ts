const API_URL = "http://127.0.0.1:8000/api/geo";
export const FILE_ORIGIN = "http://127.0.0.1:8000";

export interface HasilInspeksi {
  file_id: string;
  jenis: "vektor" | "raster" | "tidak_dikenal";
  format: string;
  status: "ok" | "perlu_konfirmasi" | "ditolak";
  crs: string;
  masalah: string[];
}

export async function inspeksiFile(file: File): Promise<HasilInspeksi> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_URL}/inspeksi`, { method: "POST", body: fd });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function konfirmasiCRS(fileId: string, crs: string): Promise<HasilInspeksi> {
  const res = await fetch(`${API_URL}/konfirmasi-crs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId, crs }),
  });
  if (!res.ok) throw new Error((await res.json()).detail);
  return res.json();
}

export async function imporVektor(fileId: string, crsSumber: string) {
  const res = await fetch(`${API_URL}/impor-vektor`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId, crs_sumber: crsSumber }),
  });
  if (!res.ok) throw new Error((await res.json()).detail);
  return res.json();
}

export async function mulaiCOG(fileId: string, jenis: "ortho" | "dsm", crsSumber: string) {
  const res = await fetch(`${API_URL}/impor-raster`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId, jenis, crs_sumber: crsSumber }),
  });
  if (!res.ok) throw new Error((await res.json()).detail);
  return res.json();
}

export async function cekStatusCOG(jobId: string) {
  const res = await fetch(`${API_URL}/impor-raster/${jobId}`);
  if (!res.ok) throw new Error((await res.json()).detail);
  return res.json();
}

export async function ukurGeometri(geometri: object) {
  const res = await fetch(`${API_URL}/ukur`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ geometri }),
  });
  if (!res.ok) throw new Error((await res.json()).detail);
  return res.json();
}

export async function eksporVektor(
  fileId: string,
  format: "geojson" | "shapefile" | "gpkg",
  crsTujuan: string
) {
  const res = await fetch(`${API_URL}/ekspor`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId, format, crs_tujuan: crsTujuan }),
  });
  if (!res.ok) throw new Error((await res.json()).detail);

  const catatan = res.headers.get("X-Catatan-Ekspor") ?? "";
  const blob = await res.blob();
  const ext = format === "shapefile" ? "zip" : format;
  return { blob, filename: `ekspor_blok.${ext}`, catatan };
}