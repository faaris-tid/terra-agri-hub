import React, { useState } from 'react';
import { useGisStore } from '../store/useGisStore';
import { DATA_FRAME_PRESETS } from '../utils/crsProj4';
import type { GisLayer } from '../types/gis.types';

interface LayerSidebarProps {
  onOpenImport: () => void;
  onOpenExport: (layerId: string) => void;
  onOpenSymbology: (layerId: string) => void;
  onOpenAttributes: (layerId: string) => void;
}

export const LayerSidebar: React.FC<LayerSidebarProps> = ({
  onOpenImport,
  onOpenExport,
  onOpenSymbology,
  onOpenAttributes,
}) => {
  const layers = useGisStore((s) => s.layers);
  const activeLayerId = useGisStore((s) => s.activeLayerId);
  const basemapVisible = useGisStore((s) => s.basemapVisible);
  const dataFrame = useGisStore((s) => s.dataFrame);
  const editor = useGisStore((s) => s.editor);
  const cogJobs = useGisStore((s) => s.cogJobs);

  const setActiveLayer = useGisStore((s) => s.setActiveLayer);
  const setLayerVisible = useGisStore((s) => s.setLayerVisible);
  const setLayerOpacity = useGisStore((s) => s.setLayerOpacity);
  const moveLayer = useGisStore((s) => s.moveLayer);
  const removeLayer = useGisStore((s) => s.removeLayer);
  const setBasemapVisible = useGisStore((s) => s.setBasemapVisible);
  const setDataFrameCrs = useGisStore((s) => s.setDataFrameCrs);
  const startEditing = useGisStore((s) => s.startEditing);
  const stopEditing = useGisStore((s) => s.stopEditing);
  const dismissCogJob = useGisStore((s) => s.dismissCogJob);

  const [filterText, setFilterText] = useState('');
  const [customEpsg, setCustomEpsg] = useState('');
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; layer: GisLayer } | null>(null);

  const filteredLayers = layers.filter((l) =>
    l.name.toLowerCase().includes(filterText.toLowerCase()),
  );

  // Drag and drop urutan layer
  const handleDropReorder = (targetIdx: number) => {
    if (draggedIdx === null || draggedIdx === targetIdx) {
      setDraggedIdx(null);
      return;
    }
    const draggedLayer = filteredLayers[draggedIdx];
    const targetLayer = filteredLayers[targetIdx];
    if (!draggedLayer || !targetLayer) return;

    const realFrom = layers.findIndex((l) => l.id === draggedLayer.id);
    const realTo = layers.findIndex((l) => l.id === targetLayer.id);
    const steps = realTo - realFrom;
    const dir = steps > 0 ? 1 : -1;

    for (let i = 0; i < Math.abs(steps); i++) {
      moveLayer(draggedLayer.id, dir);
    }
    setDraggedIdx(null);
  };

  const handleZoomToLayer = (layer: GisLayer) => {
      const bbox4326 = layer.kind === 'vector-import' ? layer.bbox4326 : layer.extent4326;
      window.dispatchEvent(
        new CustomEvent('tdahub:zoom-extent', { detail: { layerId: layer.id, bbox4326 } }),
      );
      setCtxMenu(null);
    };

  const handleToggleEditorLayer = (layer: GisLayer) => {
    if (layer.kind !== 'vector-import') return;
    const isEditingThis =
      editor.active && editor.target?.type === 'layer' && editor.target.layerId === layer.id;

    if (isEditingThis) stopEditing();
    else startEditing({ type: 'layer', layerId: layer.id });
    setCtxMenu(null);
  };

  const handleApplyCustomEpsg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customEpsg.trim()) return;
    const ok = await setDataFrameCrs(customEpsg);
    if (ok) setCustomEpsg('');
  };

  return (
    <aside
      className="w-72 bg-white border-r border-slate-300 flex flex-col shrink-0 z-10 select-none"
      onClick={() => setCtxMenu(null)}
    >
      {/* Header Data Frame CRS */}
      <div className="p-2.5 bg-gradient-to-r from-slate-50 to-blue-50/70 border-b border-slate-200 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
            Data Frame (CRS)
          </span>
          {dataFrame.status === 'loading' && (
            <span className="text-[10px] font-mono text-blue-600 animate-pulse">Memuat CRS...</span>
          )}
        </div>

        <select
          value={dataFrame.crs}
          onChange={(e) => void setDataFrameCrs(e.target.value)}
          className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-500"
        >
          {DATA_FRAME_PRESETS.map((p) => (
            <option key={p.code} value={p.code}>
              {p.code} — {p.name}
            </option>
          ))}
          {!DATA_FRAME_PRESETS.some((p) => p.code === dataFrame.crs) && (
            <option value={dataFrame.crs}>
              {dataFrame.crs} — {dataFrame.name}
            </option>
          )}
        </select>

        {/* Pencarian bebas kode EPSG */}
        <form onSubmit={handleApplyCustomEpsg} className="flex gap-1">
          <input
            type="text"
            value={customEpsg}
            onChange={(e) => setCustomEpsg(e.target.value)}
            placeholder="Kode EPSG lain (mis. 32748)"
            className="flex-1 bg-white border border-slate-200 rounded-md px-2 py-1 text-[11px] font-mono focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            className="px-2 py-1 bg-slate-800 hover:bg-blue-600 text-white rounded-md text-[11px] font-medium transition"
          >
            Set
          </button>
        </form>

        {dataFrame.error && (
          <p className="text-[10px] text-rose-600 bg-rose-50 border border-rose-200 rounded p-1.5">
            {dataFrame.error}
          </p>
        )}
      </div>

      {/* Filter & Drawing Order Header */}
      <div className="p-2 border-b border-slate-200 flex items-center gap-1.5">
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter layer..."
          className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs focus:bg-white focus:outline-none focus:border-blue-500"
        />
        <button
          onClick={onOpenImport}
          title="Tambah Data Spasial (G1–G3)"
          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition"
        >
          + Data
        </button>
      </div>

      {/* Daftar Layer (Drag & Drop Drawing Order) */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex justify-between">
          <span>Drawing Order (Drag untuk urutkan)</span>
          <span>{layers.length}</span>
        </div>

        {filteredLayers.length === 0 && (
          <div className="p-4 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-400">
            Belum ada layer. Klik <strong>+ Data</strong> atau seret file ke peta.
          </div>
        )}

        {filteredLayers.map((layer, index) => {
          const isSelected = activeLayerId === layer.id;
          const isEditingThis =
            editor.active && editor.target?.type === 'layer' && editor.target.layerId === layer.id;

          return (
            <div
              key={layer.id}
              draggable
              onDragStart={() => setDraggedIdx(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDropReorder(index)}
              onClick={() => setActiveLayer(layer.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setActiveLayer(layer.id);
                setCtxMenu({ x: e.clientX, y: e.clientY, layer });
              }}
              className={`p-2 rounded-xl border transition cursor-pointer ${
                isEditingThis
                  ? 'bg-emerald-50/80 border-emerald-400'
                  : isSelected
                    ? 'bg-blue-50/70 border-blue-300'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    checked={layer.visible}
                    onChange={(e) => setLayerVisible(layer.id, e.target.checked)}
                    className="rounded text-blue-600 cursor-pointer"
                  />
                  {layer.kind === 'vector-import' ? (
                    <span
                      className="w-3 h-3 rounded-xs shrink-0 border"
                      style={{
                        backgroundColor: `${layer.style.color}44`,
                        borderColor: layer.style.color,
                      }}
                    />
                  ) : (
                    <span className="px-1 py-0.2 rounded bg-purple-100 text-purple-700 font-mono text-[9px] font-bold shrink-0">
                      COG
                    </span>
                  )}
                  <span
                    className={`truncate text-xs font-semibold ${
                      layer.visible ? 'text-slate-800' : 'text-slate-400 line-through'
                    }`}
                  >
                    {layer.name}
                  </span>
                </label>

                <div className="flex items-center gap-1 shrink-0">
                  {isEditingThis && (
                    <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white text-[9px] font-bold">
                      EDIT
                    </span>
                  )}
                  <span className="text-[10px] font-mono text-slate-400">{layer.crsAsli}</span>
                </div>
              </div>

              {/* Slider Transparansi Cepat saat layer dipilih */}
              {isSelected && (
                <div
                  className="mt-2 pt-1.5 border-t border-slate-200/80 flex items-center gap-2 text-[10px] text-slate-500"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span>Opasitas:</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={layer.opacity}
                    onChange={(e) => setLayerOpacity(layer.id, parseFloat(e.target.value))}
                    className="flex-1 accent-blue-600 h-1 cursor-pointer"
                  />
                  <span className="font-mono w-8 text-right">{Math.round(layer.opacity * 100)}%</span>
                </div>
              )}
            </div>
          );
        })}

        {/* Basemap Peta Dasar di urutan paling bawah */}
        <div className="pt-2 border-t border-slate-100">
          <div className="px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={basemapVisible}
                onChange={(e) => setBasemapVisible(e.target.checked)}
                className="rounded text-blue-600"
              />
              <span>OpenStreetMap (Basemap)</span>
            </label>
            <span className="text-[10px] font-mono text-slate-400">OSM</span>
          </div>
        </div>

        {/* Antrean Job Konversi COG (G3) */}
        {cogJobs.length > 0 && (
          <div className="pt-2 space-y-1">
            <div className="px-1 text-[10px] font-bold uppercase text-purple-600">
              Antrean Raster COG (G3)
            </div>
            {cogJobs.map((job) => (
              <div
                key={job.jobId}
                className="p-2 rounded-lg bg-purple-50 border border-purple-200 text-[11px] flex items-center justify-between"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800 truncate">{job.nama}</div>
                  <div className="text-[10px] text-purple-700 font-mono">Status: {job.status}</div>
                </div>
                {(job.status === 'selesai' || job.status === 'gagal') && (
                  <button
                    onClick={() => dismissCogJob(job.jobId)}
                    className="text-slate-400 hover:text-slate-700 font-bold px-1"
                  >
                    &times;
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Context Menu Klik Kanan Layer */}
            {ctxMenu && (
              <div
                style={{
                  left: Math.min(ctxMenu.x, window.innerWidth - 210),
                  top: Math.min(ctxMenu.y, window.innerHeight - 260),
                }}
                className="fixed z-50 w-48 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 text-xs text-slate-700"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-3 py-1 border-b border-slate-100 font-bold text-slate-900 truncate text-[11px] bg-slate-50">
                  {ctxMenu.layer.name}
                </div>

                <button
                  type="button"
                  onClick={() => handleZoomToLayer(ctxMenu.layer)}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-50 text-blue-600 font-semibold border-b border-slate-100"
                >
                  Zoom to Layer
                </button>

          {ctxMenu.layer.kind === 'vector-import' && (
            <>
              <button
                onClick={() => handleToggleEditorLayer(ctxMenu.layer)}
                className="w-full px-3 py-1.5 text-left hover:bg-emerald-50 text-emerald-700 font-medium"
              >
                {editor.active &&
                editor.target?.type === 'layer' &&
                editor.target.layerId === ctxMenu.layer.id
                  ? 'Stop Editing Layer'
                  : 'Editor (Start Editing)'}
              </button>
              <button
                onClick={() => {
                  onOpenSymbology(ctxMenu.layer.id);
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-50"
              >
                Symbology...
              </button>
              <button
                onClick={() => {
                  onOpenAttributes(ctxMenu.layer.id);
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-50"
              >
                Table of Attributes
              </button>
              <button
                onClick={() => {
                  onOpenExport(ctxMenu.layer.id);
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-50"
              >
                Export Data (G5)...
              </button>
            </>
          )}

          <div className="my-1 border-t border-slate-100" />
          <button
            onClick={() => {
              removeLayer(ctxMenu.layer.id);
              setCtxMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-rose-50 text-rose-600 font-semibold"
          >
            Delete Layer
          </button>
        </div>
      )}
    </aside>
  );
};
