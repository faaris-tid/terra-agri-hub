import React, { useState } from 'react';
import { useGisStore } from '../store/useGisStore';
import { DATA_FRAME_PRESETS } from '../utils/crsProj4';
import type { GisLayer } from '../types/gis.types';

interface LayerSidebarProps {
  onOpenImport: () => void;
  onOpenExport: (layerId: string) => void;
  onOpenSymbology: (layerId: string) => void;
  onOpenAttributes: (layerId: string) => void;
  onOpenQuery: (layerId: string) => void;
}

export const LayerSidebar: React.FC<LayerSidebarProps> = ({
  onOpenImport,
  onOpenExport,
  onOpenSymbology,
  onOpenAttributes,
  onOpenQuery,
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
  const setLayerStyle = useGisStore((s) => s.setLayerStyle);
  const moveLayer = useGisStore((s) => s.moveLayer);
  const removeLayer = useGisStore((s) => s.removeLayer);
  const setBasemapVisible = useGisStore((s) => s.setBasemapVisible);
  const setDataFrameCrs = useGisStore((s) => s.setDataFrameCrs);
  const startEditing = useGisStore((s) => s.startEditing);
  const stopEditing = useGisStore((s) => s.stopEditing);
  const dismissCogJob = useGisStore((s) => s.dismissCogJob);

  const [sidebarTab, setSidebarTab] = useState<'layers' | 'browser'>('layers');
  const [collapsed, setCollapsed] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [isSliding, setIsSliding] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; layer: GisLayer } | null>(null);

  // Modal Data Frame CRS
  const [crsModalOpen, setCrsModalOpen] = useState(false);
  const [selectedCrs, setSelectedCrs] = useState<string>(dataFrame.crs);
  const [customEpsg, setCustomEpsg] = useState('');

  const filteredLayers = layers.filter((l) =>
    l.name.toLowerCase().includes(filterText.toLowerCase()),
  );

  const resolveGeomType = (layer: GisLayer): 'point' | 'line' | 'polygon' | 'raster' => {
    if (layer.kind !== 'vector-import') return 'raster';
    if (layer.geomKind === 'point' || layer.geomKind === 'line' || layer.geomKind === 'polygon') {
      return layer.geomKind;
    }
    const firstType = layer.geojson?.features?.find((f) => f.geometry)?.geometry?.type ?? '';
    if (firstType.endsWith('Point')) return 'point';
    if (firstType.endsWith('LineString')) return 'line';
    return 'polygon';
  };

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

  const handleApplyCrsModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = customEpsg.trim() || selectedCrs;
    const ok = await setDataFrameCrs(code);
    if (ok) {
      setCustomEpsg('');
      setCrsModalOpen(false);
    }
  };

  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        title="Tampilkan Sidebar Layers"
        className="absolute left-2 top-11 z-20 bg-white border border-slate-300 shadow-md p-2 rounded-lg text-slate-700 hover:text-blue-600"
      >
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </button>
    );
  }

  return (
    <>
      <aside
        className="w-72 bg-white border-r border-slate-300 flex flex-col shrink-0 z-10 select-none"
        onClick={() => setCtxMenu(null)}
        onPointerUp={() => setIsSliding(false)}
      >
        {/* Header Tab: Layers | Browser + Tombol Collapse */}
        <div className="flex items-center justify-between border-b border-slate-200 px-2 pt-1.5 bg-slate-50/70">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSidebarTab('layers')}
              className={`px-3 py-1.5 rounded-t-lg text-xs transition ${
                sidebarTab === 'layers'
                  ? 'font-semibold text-blue-600 bg-white border-t border-x border-slate-200 -mb-[1px]'
                  : 'font-medium text-slate-600 hover:text-slate-900'
              }`}
            >
              Layers
            </button>
            <button
              onClick={() => setSidebarTab('browser')}
              className={`px-3 py-1.5 rounded-t-lg text-xs transition ${
                sidebarTab === 'browser'
                  ? 'font-semibold text-blue-600 bg-white border-t border-x border-slate-200 -mb-[1px]'
                  : 'font-medium text-slate-600 hover:text-slate-900'
              }`}
            >
              Browser
            </button>
          </div>
          <button
            onClick={() => setCollapsed(true)}
            title="Sembunyikan Sidebar"
            className="p-1 rounded hover:bg-slate-200 text-slate-500"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
        </div>

        {/* TAB 1: LAYERS & DATA FRAME */}
        {sidebarTab === 'layers' ? (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Filter Input */}
            <div className="p-2 border-b border-slate-200 bg-white">
              <div className="relative">
                <svg
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter layers..."
                  className="w-full pl-8 pr-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:bg-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Drawing Order Bar */}
            <div className="px-3 py-1.5 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span>Drawing Order</span>
              <button
                onClick={onOpenImport}
                title="Add Data Layer (.shp, .tif, .gpkg, .kml, .geojson)"
                className="p-0.5 hover:text-blue-600 flex items-center gap-1"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>
            </div>

            {/* Kartu Data Frame + Daftar Layer */}
            <div className="flex-1 overflow-y-auto p-2 space-y-2">
              <div className="border border-slate-200 rounded-xl bg-slate-50/60 overflow-hidden">
                {/* Header Data Frame (Klik untuk membuka Modal CRS) */}
                <div
                  onClick={() => {
                    setSelectedCrs(dataFrame.crs);
                    setCrsModalOpen(true);
                  }}
                  title="Klik untuk mengatur Sistem Koordinat Data Frame"
                  className="px-2.5 py-2 bg-gradient-to-r from-slate-100 to-blue-50/60 hover:from-blue-50 hover:to-blue-100/70 border-b border-slate-200 flex items-center justify-between cursor-pointer transition group"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-6 h-6 rounded-md bg-white border border-slate-200 flex items-center justify-center text-blue-600 shadow-2xs shrink-0">
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polygon points="12 2 2 7 12 12 22 7 12 2" />
                        <polyline points="2 17 12 22 22 17" />
                        <polyline points="2 12 12 17 22 12" />
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 text-xs group-hover:text-blue-700 truncate">
                        Data Frame (Layers)
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 truncate">
                        {dataFrame.crs} • {dataFrame.name}
                      </div>
                    </div>
                  </div>
                  <span className="px-1.5 py-0.5 text-[9px] font-semibold bg-white border border-slate-200 text-slate-600 rounded group-hover:border-blue-300 group-hover:text-blue-600 shrink-0">
                    CRS
                  </span>
                </div>

                {/* Daftar Layer (Drag-and-Drop) */}
                <div className="p-1.5 space-y-1 bg-white">
                  {filteredLayers.map((layer, index) => {
                    const isSelected = activeLayerId === layer.id;
                    const isEditingThis =
                      editor.active &&
                      editor.target?.type === 'layer' &&
                      editor.target.layerId === layer.id;
                    const geomType = resolveGeomType(layer);

                    return (
                      <div
                        key={layer.id}
                        draggable={!isSliding}
                        onDragStart={(e) => {
                          if (
                            isSliding ||
                            (e.target as HTMLElement).closest('input[type="range"]')
                          ) {
                            e.preventDefault();
                            return;
                          }
                          setDraggedIdx(index);
                        }}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleDropReorder(index)}
                        onClick={() => setActiveLayer(layer.id)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setActiveLayer(layer.id);
                          setCtxMenu({ x: e.clientX, y: e.clientY, layer });
                        }}
                        title="Klik kanan untuk opsi Layer (Zoom to Layer, Editor, Symbology, Attributes, Query, Export, Delete)"
                        className={`px-2 py-1.5 rounded-lg transition cursor-context-menu ${
                          isEditingThis
                            ? 'bg-emerald-50 border border-emerald-300'
                            : isSelected
                              ? 'bg-blue-50/80 border border-blue-200'
                              : 'hover:bg-slate-100/80 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <label
                            className="flex items-center gap-2 cursor-pointer flex-1 min-w-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={layer.visible}
                              onChange={(e) => setLayerVisible(layer.id, e.target.checked)}
                              className="rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                            <span className="flex items-center justify-center w-4 shrink-0">
                              {layer.kind === 'vector-import' ? (
                                geomType === 'point' ? (
                                  <span
                                    className="w-3 h-3 rounded-full inline-block border border-white shadow-2xs"
                                    style={{ background: layer.style.color }}
                                  />
                                ) : geomType === 'line' ? (
                                  <span
                                    className="w-3.5 h-1 rounded-full inline-block"
                                    style={{ background: layer.style.color }}
                                  />
                                ) : (
                                  <span
                                    className="w-3.5 h-3 rounded-xs inline-block border"
                                    style={{
                                      background: `${layer.style.color}33`,
                                      borderColor: layer.style.color,
                                    }}
                                  />
                                )
                              ) : (
                                <svg
                                  className="w-3.5 h-3.5 text-purple-600"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                >
                                  <rect x="3" y="3" width="18" height="18" rx="2" />
                                  <circle cx="8.5" cy="8.5" r="1.5" />
                                  <polyline points="21 15 16 10 5 21" />
                                </svg>
                              )}
                            </span>
                            <span
                              className={`truncate text-xs font-medium ${
                                layer.visible ? 'text-slate-800' : 'text-slate-400 line-through'
                              }`}
                            >
                              {layer.name}
                            </span>
                          </label>

                          <div className="flex items-center gap-1 shrink-0">
                            {isEditingThis && (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white text-[9px] font-bold tracking-wide">
                                EDITING
                              </span>
                            )}
                            <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded">
                              {layer.kind === 'vector-import' ? layer.featureCount : 'COG'}
                            </span>
                          </div>
                        </div>

                        {/* Kontrol Quick-Style: Opasitas + Size saat layer dipilih */}
                        {isSelected && (() => {
                          const isPoint = geomType === 'point';

                          return (
                            <div
                              draggable={false}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                setIsSliding(true);
                              }}
                              onPointerUp={() => setIsSliding(false)}
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                setIsSliding(true);
                              }}
                              onMouseUp={() => setIsSliding(false)}
                              onDragStart={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="mt-1.5 pt-1.5 border-t border-slate-200/70 space-y-1.5 text-[10px] text-slate-500"
                            >
                              {/* Slider Opasitas (Semua jenis layer: Polygon, Line, Point, Raster) */}
                              <div className="flex items-center gap-2">
                                <span className="w-12 shrink-0">Opasitas:</span>
                                <input
                                  type="range"
                                  min={0.1}
                                  max={1}
                                  step={0.05}
                                  value={layer.opacity}
                                  onChange={(e) =>
                                    setLayerOpacity(layer.id, parseFloat(e.target.value))
                                  }
                                  className="flex-1 accent-blue-600 h-1.5 cursor-pointer"
                                />
                                <span className="font-mono w-9 text-right">
                                  {Math.round(layer.opacity * 100)}%
                                </span>
                              </div>

                              {/* Slider Size (Semua layer vektor: Point, Line, maupun Polygon) */}
                              {layer.kind === 'vector-import' && (
                                <div className="flex items-center gap-2">
                                  <span className="w-12 shrink-0">
                                    {isPoint
                                      ? 'Titik:'
                                      : geomType === 'line'
                                        ? 'Tebal:'
                                        : 'Outline:'}
                                  </span>
                                  <input
                                    type="range"
                                    min={isPoint ? 2 : 0.5}
                                    max={isPoint ? 20 : 10}
                                    step={0.5}
                                    value={
                                      isPoint
                                        ? (layer.style.pointRadius ?? 6)
                                        : (layer.style.strokeWidth ?? 2)
                                    }
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value);
                                      if (isPoint) {
                                        setLayerStyle(layer.id, { pointRadius: val });
                                      } else {
                                        setLayerStyle(layer.id, { strokeWidth: val });
                                      }
                                    }}
                                    className="flex-1 accent-blue-600 h-1.5 cursor-pointer"
                                  />
                                  <span className="font-mono w-9 text-right">
                                    {isPoint
                                      ? `${layer.style.pointRadius ?? 6}px`
                                      : `${layer.style.strokeWidth ?? 2}px`}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}

                  {/* Basemap Peta Dasar di urutan paling bawah */}
                  <div className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-100/80 transition">
                    <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={basemapVisible}
                        onChange={(e) => setBasemapVisible(e.target.checked)}
                        className="rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                      <span className="flex items-center justify-center w-4 shrink-0">
                        <svg
                          className="w-3.5 h-3.5 text-slate-400"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <rect x="3" y="3" width="18" height="18" rx="2" />
                          <circle cx="8.5" cy="8.5" r="1.5" />
                          <polyline points="21 15 16 10 5 21" />
                        </svg>
                      </span>
                      <span
                        className={`truncate text-xs font-medium ${
                          basemapVisible ? 'text-slate-800' : 'text-slate-400 line-through'
                        }`}
                      >
                        Basemap Peta Dasar
                      </span>
                    </label>
                    <span className="text-[10px] font-mono text-slate-400 bg-slate-100 px-1.5 py-0.2 rounded">
                      1
                    </span>
                  </div>
                </div>
              </div>

              {/* Tombol Add Data Bawah */}
              <div className="pt-1 px-1">
                <button
                  onClick={onOpenImport}
                  className="w-full py-2 px-3 bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-dashed border-slate-300 hover:border-blue-400 rounded-xl font-medium flex items-center justify-center gap-2 transition"
                >
                  <svg className="w-4 h-4 text-blue-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polygon points="12 2 2 7 12 12 22 7 12 2" />
                    <polyline points="2 17 12 22 22 17" />
                    <line x1="12" y1="12" x2="12" y2="22" />
                  </svg>
                  <span>Add Data (SHP, TIF, GPKG, KML)...</span>
                </button>
              </div>

              {/* Antrean Job COG */}
              {cogJobs.length > 0 && (
                <div className="pt-1 space-y-1">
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
                        <div className="text-[10px] text-purple-700 font-mono">
                          Status: {job.status}
                        </div>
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
          </div>
        ) : (
          /* TAB 2: BROWSER KATALOG DATA */
          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-white">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Katalog Data & Berkas Lokal
            </div>
            <div
              onClick={onOpenImport}
              className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50/60 cursor-pointer flex items-center justify-between transition"
            >
              <div>
                <div className="font-semibold text-slate-800">Unggah Dataset Spasial</div>
                <div className="text-[10px] text-slate-500">
                  Shapefile (.shp+.shx/.dbf/.prj), GeoJSON, GPKG, GeoTIFF
                </div>
              </div>
              <span className="text-[10px] font-semibold text-blue-600">+ Impor</span>
            </div>
          </div>
        )}
      </aside>

      {/* Context Menu Klik Kanan Layer */}
      {ctxMenu && (
        <div
          style={{
            left: Math.min(ctxMenu.x, window.innerWidth - 220),
            top: Math.min(ctxMenu.y, window.innerHeight - 280),
          }}
          className="fixed z-50 w-52 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 text-xs text-slate-700"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-3 py-1.5 border-b border-slate-100 font-bold text-slate-900 truncate text-[11px] bg-slate-50/80">
            {ctxMenu.layer.name}
          </div>

          <button
            type="button"
            onClick={() => handleZoomToLayer(ctxMenu.layer)}
            className="w-full px-3 py-2 text-left hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2.5 font-semibold text-blue-600 transition border-b border-slate-100"
          >
            <span>Zoom to Layer</span>
          </button>

          {ctxMenu.layer.kind === 'vector-import' && (
            <>
              <button
                type="button"
                onClick={() => handleToggleEditorLayer(ctxMenu.layer)}
                className="w-full px-3 py-2 text-left hover:bg-emerald-50 hover:text-emerald-700 flex items-center gap-2.5 font-medium transition"
              >
                <span>
                  {editor.active &&
                  editor.target?.type === 'layer' &&
                  editor.target.layerId === ctxMenu.layer.id
                    ? 'Stop Editing Layer'
                    : 'Editor (Start Editing)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenSymbology(ctxMenu.layer.id);
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-2 text-left hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2.5 font-medium transition"
              >
                <span>Symbology...</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenAttributes(ctxMenu.layer.id);
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-2 text-left hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2.5 font-medium transition"
              >
                <span>Table of Attributes</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenQuery(ctxMenu.layer.id);
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-2 text-left hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2.5 font-medium transition"
              >
                <span>Query (Filter Atribut)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenExport(ctxMenu.layer.id);
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-2 text-left hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2.5 font-medium transition"
              >
                <span>Export Data (G5)...</span>
              </button>
            </>
          )}

          <div className="my-1 border-t border-slate-100" />
          <button
            type="button"
            onClick={() => {
              removeLayer(ctxMenu.layer.id);
              setCtxMenu(null);
            }}
            className="w-full px-3 py-2 text-left hover:bg-rose-50 text-rose-600 flex items-center gap-2.5 font-semibold transition"
          >
            <span>Delete Layer</span>
          </button>
        </div>
      )}

      {/* MODAL DATA FRAME COORDINATE SYSTEM */}
      {crsModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleApplyCrsModal}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden"
          >
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-800 text-sm">
                  Data Frame Properties — Sistem Koordinat
                </h3>
                <p className="text-[11px] text-slate-500">
                  On-the-Fly Reprojection aktif untuk menyelaraskan seluruh layer
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCrsModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-lg font-bold"
              >
                &times;
              </button>
            </div>

            <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Geographic &amp; Web Standard
                </div>
                <div className="space-y-1.5">
                  {DATA_FRAME_PRESETS.filter((p) => p.group === 'Global').map((p) => (
                    <label
                      key={p.code}
                      className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 hover:border-blue-400 cursor-pointer bg-slate-50/50"
                    >
                      <input
                        type="radio"
                        name="df-crs-choice"
                        checked={selectedCrs === p.code && !customEpsg}
                        onChange={() => {
                          setSelectedCrs(p.code);
                          setCustomEpsg('');
                        }}
                        className="mt-0.5 text-blue-600"
                      />
                      <div>
                        <div className="font-semibold text-slate-800 text-xs">
                          {p.name} ({p.code})
                        </div>
                        <div className="text-[10.5px] text-slate-500">
                          {p.code === 'EPSG:4326'
                            ? 'Koordinat geografis global • Unit: Decimal Degrees (°)'
                            : 'Standar WebGIS global • Unit: Meter (mE, mN)'}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Projected — WGS 84 / UTM Zones (Indonesia)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {DATA_FRAME_PRESETS.filter((p) => p.group !== 'Global').map((p) => (
                    <label
                      key={p.code}
                      className="flex items-start gap-2 p-2 rounded-lg border border-slate-200 hover:border-blue-400 cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="df-crs-choice"
                        checked={selectedCrs === p.code && !customEpsg}
                        onChange={() => {
                          setSelectedCrs(p.code);
                          setCustomEpsg('');
                        }}
                        className="mt-0.5 text-blue-600"
                      />
                      <div>
                        <div className="font-semibold text-slate-800 text-[11px]">{p.name}</div>
                        <div className="text-[10px] font-mono text-slate-500">{p.code}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Kode EPSG Kustom (Pencarian PROJ Server)
                </div>
                <input
                  type="text"
                  value={customEpsg}
                  onChange={(e) => setCustomEpsg(e.target.value)}
                  placeholder="Contoh: 23834 (DGN95 TM-3) atau 32648"
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-xs"
                />
              </div>

              {dataFrame.error && (
                <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {dataFrame.error}
                </div>
              )}
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCrsModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-medium hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-xs"
              >
                Terapkan CRS
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
