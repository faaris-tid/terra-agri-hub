import { zipSync } from "fflate";
import { inspeksiFile, konfirmasiCRS, imporVektor, mulaiCOG, cekStatusCOG, FILE_ORIGIN } from "./api";
import type { Engine } from "./main";

// Satu alur untuk drag & drop dan dialog Add Data:
// kelompokkan file -> inspeksi (G1) -> konfirmasi CRS bila perlu -> impor (G2) / antrean COG -> layer muncul.

const SHP_PARTS = [".shp", ".shx", ".dbf", ".prj", ".cpg", ".qix", ".sbn", ".sbx"];
const COMMON_CRS = ["EPSG:4326", "EPSG:3857", "EPSG:32746", "EPSG:32747", "EPSG:32748", "EPSG:32749", "EPSG:32750", "EPSG:32651", "EPSG:32652"];

interface Dataset { name: string; file: File }

const $ = (id: string) => document.getElementById(id)!;

/** .shp + pasangannya dijadikan satu ZIP di browser, sehingga endpoint /inspeksi yang menerima satu file tetap dipakai. */
async function groupFiles(files: File[]): Promise<Dataset[]> {
  const shp = new Map<string, File[]>();
  const out: Dataset[] = [];
  for (const f of files) {
    const dot = f.name.lastIndexOf(".");
    const ext = dot >= 0 ? f.name.slice(dot).toLowerCase() : "";
    const base = dot >= 0 ? f.name.slice(0, dot) : f.name;
    if (SHP_PARTS.includes(ext)) shp.set(base, [...(shp.get(base) ?? []), f]);
    else out.push({ name: base, file: f });
  }
  for (const [base, parts] of shp) {
    if (!parts.some((p) => p.name.toLowerCase().endsWith(".shp"))) {
      showToast(`${base}: file .shp tidak ikut dipilih`, "error");
      continue;
    }
    const data: Record<string, Uint8Array> = {};
    for (const p of parts) data[p.name] = new Uint8Array(await p.arrayBuffer());
    out.push({ name: base, file: new File([zipSync(data) as BlobPart], `${base}.zip`, { type: "application/zip" }) });
  }
  return out;
}

function askCRS(info: string, detected: string, raster: boolean): Promise<{ crs: string; jenis: "ortho" | "dsm" } | null> {
  return new Promise((resolve) => {
    const sel = $("crs-confirm-select") as HTMLSelectElement;
    sel.innerHTML = "";
    const opts = [...new Set([detected, ...COMMON_CRS].filter(Boolean))];
    opts.forEach((c) => sel.add(new Option(c, c)));
    if (detected) sel.value = detected;
    $("crs-confirm-info").textContent = info;
    $("crs-confirm-raster").classList.toggle("hidden", !raster);
    const modal = $("modal-crs-confirm");
    modal.classList.remove("hidden");
    const done = (v: { crs: string; jenis: "ortho" | "dsm" } | null) => {
      modal.classList.add("hidden");
      ($("crs-confirm-ok") as HTMLButtonElement).onclick = null;
      ($("crs-confirm-cancel") as HTMLButtonElement).onclick = null;
      resolve(v);
    };
    ($("crs-confirm-ok") as HTMLButtonElement).onclick = () =>
      done({ crs: sel.value, jenis: ($("crs-confirm-jenis") as HTMLSelectElement).value as "ortho" | "dsm" });
    ($("crs-confirm-cancel") as HTMLButtonElement).onclick = () => done(null);
  });
}

async function processDataset(engine: Engine, ds: Dataset) {
  showToast(`Memeriksa ${ds.file.name}...`, "info");
  let hasil = await inspeksiFile(ds.file);
  if (hasil.status === "ditolak") {
    showToast(`${ds.file.name} ditolak: ${hasil.masalah.join("; ")}`, "error");
    return;
  }
  let crs = hasil.crs;
  let jenis: "ortho" | "dsm" = "ortho";
  // CRS tidak ditebak: bila tidak jelas, pengguna harus memilih.
  if (hasil.status === "perlu_konfirmasi" || hasil.jenis === "raster") {
    const info = hasil.status === "perlu_konfirmasi"
      ? `${ds.file.name}: CRS tidak terbaca/ambigu. ${hasil.masalah.join("; ")}`
      : `${ds.file.name}: raster terdeteksi, pilih jenis dan periksa CRS.`;
    const ans = await askCRS(info, hasil.crs, hasil.jenis === "raster");
    if (!ans) return;
    if (hasil.status === "perlu_konfirmasi") hasil = await konfirmasiCRS(hasil.file_id, ans.crs);
    crs = ans.crs;
    jenis = ans.jenis;
  }

  if (hasil.jenis === "vektor") {
    showToast(`Mengimpor ${ds.name} (reproyeksi ke EPSG:4326)...`, "info");
    const r = await imporVektor(hasil.file_id, crs);
    // Seperti ArcMap: layer data pertama menentukan CRS Data Frame.
    if (engine.dataLayerCount() === 0 && engine.hasCRS(crs)) engine.setDataFrameCRS(crs);
    engine.addVectorLayer(ds.name, r.geojson, hasil.file_id);
    showToast(`${ds.name}: ${r.ringkasan?.jumlah_fitur ?? "?"} fitur dimuat`, "success");
  } else if (hasil.jenis === "raster") {
    const job = await mulaiCOG(hasil.file_id, jenis, crs);
    if (engine.dataLayerCount() === 0 && engine.hasCRS(crs)) engine.setDataFrameCRS(crs);
    await new Promise<void>((resolve) => {
      const timer = window.setInterval(async () => {
        try {
          const st = await cekStatusCOG(job.job_id);
          showToast(`COG ${ds.name}: ${String(st.status).toUpperCase()}`, "info");
          if (st.status === "selesai" && st.cog_url) {
            window.clearInterval(timer);
            engine.addCOGLayer(ds.name, `${FILE_ORIGIN}${st.cog_url}`);
            showToast(`${ds.name}: raster dimuat`, "success");
            resolve();
          } else if (st.status === "gagal") {
            window.clearInterval(timer);
            showToast(`COG gagal: ${st.error}`, "error");
            resolve();
          }
        } catch (err) {
          window.clearInterval(timer);
          showToast(`Gagal cek status COG: ${(err as Error).message}`, "error");
          resolve();
        }
      }, 1500);
    });
  } else {
    showToast(`${ds.file.name}: format tidak dikenal`, "error");
  }
}

export function setupImport(engine: Engine) {
  async function handleFiles(files: File[]) {
    if (!files.length) return;
    closeModal("modal-add-data");
    for (const ds of await groupFiles(files)) {
      try {
        await processDataset(engine, ds);
      } catch (err) {
        showToast(`${ds.file.name}: ${(err as Error).message}`, "error");
      }
    }
  }

  // Dialog Add Data
  const picker = $("file-picker") as HTMLInputElement;
  picker.addEventListener("change", () => {
    handleFiles([...(picker.files ?? [])]);
    picker.value = "";
  });

  // Drag & drop: area peta, panel Layers, dan kotak di dialog Add Data
  const overlay = $("drop-overlay");
  let depth = 0;
  const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
  for (const id of ["map-wrapper", "left-sidebar", "add-data-drop"]) {
    const el = $(id);
    el.addEventListener("dragenter", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      overlay.classList.add("show");
    });
    el.addEventListener("dragover", (e) => {
      if (hasFiles(e)) e.preventDefault(); // wajib, kalau tidak drop tidak terjadi
    });
    el.addEventListener("dragleave", () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) overlay.classList.remove("show");
    });
    el.addEventListener("drop", (e) => {
      e.preventDefault();
      depth = 0;
      overlay.classList.remove("show");
      handleFiles([...(e.dataTransfer?.files ?? [])]);
    });
  }
  // Cegah browser membuka file bila dijatuhkan di luar area
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());
}
