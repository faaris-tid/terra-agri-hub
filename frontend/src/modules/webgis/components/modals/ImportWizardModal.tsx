import React, { useState } from 'react';
import { useGisStore } from '../../store/useGisStore';
import { DATA_FRAME_PRESETS } from '../../utils/crsProj4';
import type { JenisRaster } from '../../types/gis.types';

export const ImportWizardModal: React.FC<{
  manualOpen: boolean;
  onCloseManual: () => void;
}> = ({ manualOpen, onCloseManual }) => {
  const wizard = useGisStore((s) => s.importWizard);
  const importFiles = useGisStore((s) => s.importFiles);
  const confirmImportCrs = useGisStore((s) => s.confirmImportCrs);
  const skipCurrentImport = useGisStore((s) => s.skipCurrentImport);
  const closeImportWizard = useGisStore((s) => s.closeImportWizard);

  const [selectedPreset, setSelectedPreset] = useState('EPSG:32748');
  const [customEpsg, setCustomEpsg] = useState('');
  const [rasterJenis, setRasterJenis] = useState<JenisRaster>('ortho');

  const isOpen = wizard.open || manualOpen;
  if (!isOpen) return null;

  const handleClose = () => {
    closeImportWizard();
    onCloseManual();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const [isDragging, setIsDragging] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onCloseManual();
      void importFiles(Array.from(e.target.files));
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onCloseManual();
      void importFiles(Array.from(e.dataTransfer.files));
    }
  };
    if (e.target.files && e.target.files.length > 0) {
      onCloseManual();
      void importFiles(Array.from(e.target.files));
    }
  };

  const handleConfirmSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = customEpsg.trim() || selectedPreset;
    void confirmImportCrs(
      chosen,
      wizard.inspeksi?.jenis === 'raster' ? rasterJenis : undefined,
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">
              Import Data Spasial (Kontrak G1–G3)
            </h3>
            <p className="text-[11px] text-slate-500">
              Vektor (.shp + .shx/.dbf/.prj, .geojson, .gpkg, .kml) &amp; Raster GeoTIFF (.tif)
            </p>
          </div>
          <button
            onClick={handleClose}
            className="text-slate-400 hover:text-slate-700 text-lg font-bold"
          >
            &times;
          </button>
        </div>

        <div className="p-4 space-y-3">
        {/* STEP 1: Pilih Berkas (jika wizard belum aktif) */}
        {wizard.step === 'idle' && (
          <label
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragging(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragging(false);
            }}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-6 cursor-pointer transition text-center ${
              isDragging
                ? 'border-blue-600 bg-blue-100/70'
                : 'border-blue-300 hover:border-blue-500 bg-blue-50/40 hover:bg-blue-50'
            }`}
          >
            <span className="font-semibold text-slate-800 text-xs">
              Klik atau seret (drag &amp; drop) berkas ke kotak ini
            </span>
            <span className="text-[11px] text-slate-500 mt-1">
              Untuk Shapefile, blok bersamaan berkas <b>.shp, .shx, .dbf, dan .prj</b>
            </span>
            <input
              type="file"
              multiple
              accept=".shp,.shx,.dbf,.prj,.cpg,.geojson,.json,.gpkg,.kml,.kmz,.tif,.tiff"
              className="hidden"
              onChange={handleFileChange}
            />
          </label>
        )}

          {/* STEP 2: Mengunggah & Inspeksi (G1) */}
          {(wizard.step === 'inspecting' || wizard.step === 'importing') && (
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-2">
              <div className="flex justify-between text-xs font-semibold text-blue-900">
                <span>
                  {wizard.step === 'inspecting'
                    ? `Mengunggah & Memeriksa CRS: ${wizard.current?.nama}`
                    : `Memproses Reproyeksi / COG: ${wizard.current?.nama}`}
                </span>
                <span className="font-mono">{wizard.uploadProgress}%</span>
              </div>
              <div className="w-full h-2 bg-blue-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{ width: `${wizard.uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* STEP 3: Perlu Konfirmasi CRS (Aturan Kualitas #1: CRS tidak ditebak) */}
          {wizard.step === 'confirm-crs' && wizard.inspeksi && (
            <form onSubmit={handleConfirmSubmit} className="space-y-3">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <div className="font-bold">
                  Konfirmasi CRS Diperlukan — {wizard.current?.nama}
                </div>
                {wizard.masalah.map((m, i) => (
                  <p key={i} className="text-[11px]">
                    &bull; {m}
                  </p>
                ))}
                {wizard.inspeksi.crs_wkt && (
                  <pre className="mt-1 p-1.5 bg-white/80 rounded border border-amber-200 text-[10px] font-mono overflow-x-auto max-h-20">
                    {wizard.inspeksi.crs_wkt}
                  </pre>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Pilih Sistem Koordinat Sumber (CRS Asli Data):
                </label>
                <select
                  value={selectedPreset}
                  onChange={(e) => {
                    setSelectedPreset(e.target.value);
                    setCustomEpsg('');
                  }}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                >
                  {DATA_FRAME_PRESETS.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Atau Ketik Kode EPSG Lain (Pencarian PROJ Server):
                </label>
                <input
                  type="text"
                  value={customEpsg}
                  onChange={(e) => setCustomEpsg(e.target.value)}
                  placeholder="Contoh: 32748 atau EPSG:32648"
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-xs"
                />
              </div>

              {wizard.inspeksi.jenis === 'raster' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Jenis Raster (Standar Kompresi COG G3):
                  </label>
                  <select
                    value={rasterJenis}
                    onChange={(e) => setRasterJenis(e.target.value as JenisRaster)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                  >
                    <option value="ortho">Orthomosaic RGB (WEBP/JPEG, YCbCr)</option>
                    <option value="dsm">DSM / DEM Elevasi (DEFLATE Lossless)</option>
                  </select>
                </div>
              )}

              {wizard.error && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {wizard.error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => void skipCurrentImport()}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-medium"
                >
                  Lewati File Ini
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs"
                >
                  Terapkan CRS &amp; Impor
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: Ditolak / Error */}
          {(wizard.step === 'rejected' || wizard.step === 'error') && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                <div className="font-bold">Impor Ditolak — {wizard.current?.nama}</div>
                {wizard.masalah.map((m, i) => (
                  <p key={i}>&bull; {m}</p>
                ))}
                {wizard.error && <p>&bull; {wizard.error}</p>}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => void skipCurrentImport()}
                  className="px-4 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold"
                >
                  {wizard.queue.length > 0 ? 'Lanjut File Berikutnya' : 'Tutup'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
