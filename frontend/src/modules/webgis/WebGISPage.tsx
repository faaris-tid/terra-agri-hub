import React, { useEffect, useState } from 'react';
import { initGisStore, useGisStore } from './store/useGisStore';
import { MapCanvas } from './components/MapCanvas';
import { LayerSidebar } from './components/LayerSidebar';
import { ImportWizardModal } from './components/modals/ImportWizardModal';

export const WebGISPage: React.FC = () => {
  const activeTool = useGisStore((s) => s.activeTool);
  const setActiveTool = useGisStore((s) => s.setActiveTool);
  const undoStack = useGisStore((s) => s.undoStack);
  const redoStack = useGisStore((s) => s.redoStack);
  const undo = useGisStore((s) => s.undo);
  const redo = useGisStore((s) => s.redo);
  const editor = useGisStore((s) => s.editor);
  const stopEditing = useGisStore((s) => s.stopEditing);
  const setEditorTool = useGisStore((s) => s.setEditorTool);
  const snapping = useGisStore((s) => s.snapping);
  const toggleSnapping = useGisStore((s) => s.toggleSnapping);
  const toasts = useGisStore((s) => s.toasts);
  const dismissToast = useGisStore((s) => s.dismissToast);
  const exportLayer = useGisStore((s) => s.exportLayer);
  const layers = useGisStore((s) => s.layers);
  const setLayerStyle = useGisStore((s) => s.setLayerStyle);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [exportLayerId, setExportLayerId] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<'geojson' | 'shapefile' | 'gpkg'>('shapefile');
  const [exportCrs, setExportCrs] = useState('EPSG:32748');
  const [symbologyLayerId, setSymbologyLayerId] = useState<string | null>(null);
  const [attrLayerId, setAttrLayerId] = useState<string | null>(null);

  useEffect(() => {
    const cleanup = initGisStore();
    return cleanup;
  }, []);

  const targetSymLayer = layers.find(
    (l) => l.id === symbologyLayerId && l.kind === 'vector-import',
  );
  const targetAttrLayer = layers.find(
    (l) => l.id === attrLayerId && l.kind === 'vector-import',
  );

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-100 text-slate-800 text-xs overflow-hidden">
      {/* 1. Title Bar & Quick Access (Undo / Redo / Import) */}
      <header className="h-10 bg-white border-b border-slate-300 px-3 flex items-center justify-between shrink-0 z-30">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 pr-3 border-r border-slate-200">
            <div className="w-6 h-6 rounded-md bg-blue-600 text-white font-bold flex items-center justify-center text-xs">
              T
            </div>
            <span className="font-bold text-sm text-slate-900">TDAHUB</span>
            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded">
              PRO
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setImportModalOpen(true)}
              className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold transition"
            >
              + Import Data
            </button>
            <button
              onClick={undo}
              disabled={undoStack.length === 0}
              className="px-2 py-1 rounded-md border border-slate-200 hover:bg-slate-100 disabled:opacity-40 font-medium"
            >
              Undo
            </button>
            <button
              onClick={redo}
              disabled={redoStack.length === 0}
              className="px-2 py-1 rounded-md border border-slate-200 hover:bg-slate-100 disabled:opacity-40 font-medium"
            >
              Redo
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-500">Tool Aktif:</span>
          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
            {editor.active ? `Editor (${editor.tool})` : activeTool}
          </span>
        </div>
      </header>

      {/* 2. Ribbon Toolbar Ringkas */}
      <section className="bg-white border-b border-slate-300 px-3 py-1.5 flex items-center gap-2 overflow-x-auto shrink-0 z-20">
        {/* Navigate */}
        <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg p-1">
          <button
            onClick={() => setActiveTool('pan')}
            className={`px-2.5 py-1 rounded-md font-medium ${
              activeTool === 'pan' ? 'bg-blue-100 text-blue-700 font-semibold' : 'hover:bg-slate-200'
            }`}
          >
            Pan
          </button>
          <button
            onClick={() => setActiveTool('zoom-in')}
            className={`px-2.5 py-1 rounded-md font-medium ${
              activeTool === 'zoom-in' ? 'bg-blue-100 text-blue-700 font-semibold' : 'hover:bg-slate-200'
            }`}
          >
            Zoom In
          </button>
          <button
            onClick={() => setActiveTool('zoom-out')}
            className={`px-2.5 py-1 rounded-md font-medium ${
              activeTool === 'zoom-out' ? 'bg-blue-100 text-blue-700 font-semibold' : 'hover:bg-slate-200'
            }`}
          >
            Zoom Out
          </button>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('tdahub:zoom-extent', { detail: {} }))}
            className="px-2.5 py-1 rounded-md font-medium hover:bg-slate-200 text-emerald-700"
          >
            Full Extent
          </button>
        </div>

        {/* Inspect & Snapping */}
        <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg p-1">
          <button
            onClick={() => setActiveTool('select-rect')}
            className={`px-2.5 py-1 rounded-md font-medium ${
              activeTool.startsWith('select') ? 'bg-blue-100 text-blue-700 font-semibold' : 'hover:bg-slate-200'
            }`}
          >
            Select
          </button>
          <button
            onClick={() => setActiveTool('ruler')}
            className={`px-2.5 py-1 rounded-md font-medium ${
              activeTool === 'ruler' ? 'bg-amber-100 text-amber-800 font-semibold' : 'hover:bg-slate-200'
            }`}
          >
            Ruler (G4)
          </button>
          <button
            onClick={toggleSnapping}
            className={`px-2.5 py-1 rounded-md font-semibold ${
              snapping.enabled ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-600'
            }`}
          >
            Snap: {snapping.enabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Editor Tools (Aktif saat klik kanan layer -> Editor) */}
        <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg p-1">
          <span className="px-1.5 text-[10px] font-bold uppercase text-slate-400">Editor:</span>
          {(
            [
              ['edit-select', 'Select'],
              ['edit-vertex', 'Vertex'],
              ['add-vertex', '+ Vertex'],
              ['del-vertex', '- Vertex'],
              ['draw-polygon', 'Draw Poly'],
              ['cut-polygon', 'Cut Poly'],
              ['reshape', 'Reshape'],
            ] as const
          ).map(([toolKey, label]) => (
            <button
              key={toolKey}
              disabled={!editor.active}
              onClick={() => setEditorTool(toolKey)}
              className={`px-2 py-1 rounded-md font-medium disabled:opacity-40 ${
                editor.active && editor.tool === toolKey
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
          {editor.active && (
            <button
              onClick={stopEditing}
              className="px-2 py-1 rounded-md bg-rose-600 text-white font-semibold ml-1"
            >
              Stop Edit
            </button>
          )}
        </div>
      </section>

      {/* 3. Workspace: LayerSidebar + MapCanvas */}
      <main className="flex-1 flex overflow-hidden relative">
        <LayerSidebar
          onOpenImport={() => setImportModalOpen(true)}
          onOpenExport={(id) => setExportLayerId(id)}
          onOpenSymbology={(id) => setSymbologyLayerId(id)}
          onOpenAttributes={(id) => setAttrLayerId(id)}
        />
        <MapCanvas />

        {/* Drawer Table of Attributes */}
        {targetAttrLayer && targetAttrLayer.kind === 'vector-import' && (
          <div className="fixed bottom-7 left-72 right-0 h-52 bg-white border-t-2 border-blue-600 shadow-2xl z-30 flex flex-col">
            <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-slate-800">
                Table of Attributes — {targetAttrLayer.name} ({targetAttrLayer.featureCount} fitur)
              </span>
              <button
                onClick={() => setAttrLayerId(null)}
                className="px-2 py-0.5 rounded bg-slate-200 hover:bg-rose-100 text-slate-700 font-bold"
              >
                &times; Tutup
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full text-left border-collapse text-[11px] font-mono">
                <thead className="bg-slate-50 sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-1.5">#</th>
                    {Object.keys(targetAttrLayer.geojson.features[0]?.properties ?? {}).map((k) => (
                      <th key={k} className="px-3 py-1.5">
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {targetAttrLayer.geojson.features.map((f, idx) => (
                    <tr key={idx} className="hover:bg-blue-50">
                      <td className="px-3 py-1 text-slate-400">{idx + 1}</td>
                      {Object.values(f.properties ?? {}).map((val, cIdx) => (
                        <td key={cIdx} className="px-3 py-1">
                          {String(val ?? '-')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Toast Notifications */}
        <div className="fixed bottom-9 right-4 z-50 flex flex-col gap-2 pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              onClick={() => dismissToast(t.id)}
              className={`pointer-events-auto px-3.5 py-2 rounded-xl shadow-lg border text-xs font-medium cursor-pointer bg-white ${
                t.type === 'error'
                  ? 'border-rose-300 text-rose-800'
                  : t.type === 'success'
                    ? 'border-emerald-300 text-emerald-800'
                    : 'border-slate-200 text-slate-800'
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      </main>

      {/* Modal Import G1-G3 */}
      <ImportWizardModal
        manualOpen={importModalOpen}
        onCloseManual={() => setImportModalOpen(false)}
      />

      {/* Modal Symbology */}
      {targetSymLayer && targetSymLayer.kind === 'vector-import' && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xs p-4 space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <span className="font-bold text-slate-800">Symbology — {targetSymLayer.name}</span>
              <button onClick={() => setSymbologyLayerId(null)} className="font-bold text-slate-400">
                &times;
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Warna Utama</label>
              <input
                type="color"
                value={targetSymLayer.style.color}
                onChange={(e) => setLayerStyle(targetSymLayer.id, { color: e.target.value })}
                className="w-full h-8 rounded border border-slate-300 cursor-pointer"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">
                Opasitas Isi ({Math.round(targetSymLayer.style.fillOpacity * 100)}%)
              </label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={targetSymLayer.style.fillOpacity}
                onChange={(e) =>
                  setLayerStyle(targetSymLayer.id, { fillOpacity: parseFloat(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
            </div>
            <div className="flex justify-end pt-2">
              <button
                onClick={() => setSymbologyLayerId(null)}
                className="px-4 py-1.5 bg-blue-600 text-white rounded-lg font-semibold"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Export G5 */}
      {exportLayerId && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xs p-4 space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <span className="font-bold text-slate-800">Export Data Vektor (G5)</span>
              <button onClick={() => setExportLayerId(null)} className="font-bold text-slate-400">
                &times;
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Format Output</label>
              <select
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as 'geojson' | 'shapefile' | 'gpkg')}
                className="w-full border border-slate-300 rounded-lg px-2 py-1.5"
              >
                <option value="shapefile">ESRI Shapefile (.zip)</option>
                <option value="geojson">GeoJSON (.geojson)</option>
                <option value="gpkg">GeoPackage (.gpkg)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">CRS Tujuan</label>
              <input
                type="text"
                value={exportCrs}
                onChange={(e) => setExportCrs(e.target.value)}
                placeholder="EPSG:32748 atau EPSG:4326"
                className="w-full border border-slate-300 rounded-lg px-2 py-1.5 font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setExportLayerId(null)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg"
              >
                Batal
              </button>
              <button
                onClick={async () => {
                  const ok = await exportLayer(exportLayerId, exportFormat, exportCrs);
                  if (ok) setExportLayerId(null);
                }}
                className="px-4 py-1.5 bg-blue-600 text-white rounded-lg font-semibold"
              >
                Unduh
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
