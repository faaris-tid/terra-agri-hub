import React, { useEffect, useState } from 'react';
import { initGisStore, useGisStore } from './store/useGisStore';
import { MapCanvas } from './components/MapCanvas';
import { LayerSidebar } from './components/LayerSidebar';
import { ImportWizardModal } from './components/modals/ImportWizardModal';

const RIBBON_TABS = [
  'Project',
  'Home',
  'Data',
  'Style',
  'Labeling',
  'Edit',
  'Analyze',
  'View',
  'Publish',
  'Settings',
] as const;

export const WebGISPage: React.FC = () => {
  const activeTool = useGisStore((s) => s.activeTool);
  const selectMode = useGisStore((s) => s.selectMode);
  const setActiveTool = useGisStore((s) => s.setActiveTool);
  const setSelectMode = useGisStore((s) => s.setSelectMode);
  const clearSelection = useGisStore((s) => s.clearSelection);
  const undoStack = useGisStore((s) => s.undoStack);
  const redoStack = useGisStore((s) => s.redoStack);
  const undo = useGisStore((s) => s.undo);
  const redo = useGisStore((s) => s.redo);
  const editor = useGisStore((s) => s.editor);
  const startEditing = useGisStore((s) => s.startEditing);
  const stopEditing = useGisStore((s) => s.stopEditing);
  const setEditorTool = useGisStore((s) => s.setEditorTool);
  const snapping = useGisStore((s) => s.snapping);
  const toggleSnapping = useGisStore((s) => s.toggleSnapping);
  const toggleSnapType = useGisStore((s) => s.toggleSnapType);
  const toasts = useGisStore((s) => s.toasts);
  const dismissToast = useGisStore((s) => s.dismissToast);
  const notify = useGisStore((s) => s.notify);
  const exportLayer = useGisStore((s) => s.exportLayer);
  const layers = useGisStore((s) => s.layers);
  const activeLayerId = useGisStore((s) => s.activeLayerId);
  const setLayerStyle = useGisStore((s) => s.setLayerStyle);
  const setSelection = useGisStore((s) => s.setSelection);

  const [activeTab, setActiveTab] = useState<(typeof RIBBON_TABS)[number]>('Home');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectDropOpen, setSelectDropOpen] = useState(false);

  const [exportLayerId, setExportLayerId] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<'geojson' | 'shapefile' | 'gpkg'>('shapefile');
  const [exportCrs, setExportCrs] = useState('EPSG:32748');

  const [symbologyLayerId, setSymbologyLayerId] = useState<string | null>(null);
  const [attrLayerId, setAttrLayerId] = useState<string | null>(null);
  const [queryLayerId, setQueryLayerId] = useState<string | null>(null);
  const [queryField, setQueryField] = useState('');
  const [queryVal, setQueryVal] = useState('');

  useEffect(() => {
      const cleanup = initGisStore();

      // Cegah browser mengunduh/membuka file saat user drag-and-drop di luar area kanvas
      const preventBrowserDrop = (e: DragEvent) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
        }
      };
      window.addEventListener('dragover', preventBrowserDrop);
      window.addEventListener('drop', preventBrowserDrop);

      return () => {
        cleanup();
        window.removeEventListener('dragover', preventBrowserDrop);
        window.removeEventListener('drop', preventBrowserDrop);
      };
    }, []);

  const targetSymLayer = layers.find(
    (l) => l.id === symbologyLayerId && l.kind === 'vector-import',
  );
  const targetAttrLayer = layers.find(
    (l) => l.id === attrLayerId && l.kind === 'vector-import',
  );
  const targetQueryLayer = layers.find(
    (l) => l.id === queryLayerId && l.kind === 'vector-import',
  );

  const handleToggleEditorSession = () => {
    if (editor.active) {
      stopEditing();
      return;
    }
    const targetVec = layers.find((l) => l.id === activeLayerId && l.kind === 'vector-import')
      ?? layers.find((l) => l.kind === 'vector-import');
    if (!targetVec) {
      notify('Tambahkan layer vektor terlebih dahulu untuk memulai sesi Editor.', 'error');
      return;
    }
    startEditing({ type: 'layer', layerId: targetVec.id });
  };

  return (
      <div
        className="h-screen w-screen flex bg-slate-100 text-slate-800 text-xs overflow-hidden select-none"
        onClick={() => {
          setHistoryOpen(false);
          setSelectDropOpen(false);
        }}
      >
      {/* SIDEBAR NAVIGASI UTAMA TERRA AGRI HUB (Biru Tua) */}
      <aside
        style={{ backgroundColor: '#071e54' }}
        className="w-52 bg-blue-950 text-slate-200 flex flex-col justify-between shrink-0 z-40"
      >
        <div>
          <div className="px-4 py-5 flex items-center gap-3">
            <div className="w-8 h-9 rounded-lg bg-amber-500 shrink-0 shadow-xs" />
            <div className="font-bold text-white text-sm leading-tight tracking-wide">
              Terra Agri
              <br />
              Hub
            </div>
          </div>

          <nav className="px-2.5 space-y-1 text-xs">
            <button
              type="button"
              onClick={() => notify('Modul Dashboard tersedia pada tahap lanjutan.', 'info')}
              className="w-full text-left px-3 py-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition"
            >
              Dashboard
            </button>

            <div className="space-y-1">
              <div
                style={{ backgroundColor: '#1d63ed' }}
                className="px-3 py-2 rounded-lg bg-blue-600 text-white font-semibold shadow-xs"
              >
                Geospasial
              </div>
                <div className="pl-3 space-y-0.5">
                  <div className="px-3 py-1.5 rounded-lg bg-white/10 text-white font-semibold">
                    WebGIS
                  </div>
                  <button
                    type="button"
                    onClick={() => setImportModalOpen(true)}
                    className="w-full text-left px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/5 transition"
                  >
                    Geoprocess
                  </button>
                </div>
              </div>

              {(['Operation', 'Maintenance', 'Report', 'Pengaturan'] as const).map((menu) => (
                <button
                  key={menu}
                  type="button"
                  onClick={() => notify(`Modul ${menu} tersedia pada tahap lanjutan.`, 'info')}
                  className="w-full text-left px-3 py-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition"
                >
                  {menu}
                </button>
              ))}
            </nav>
          </div>

          <div className="px-4 py-3 border-t border-white/10 text-[11px] leading-relaxed">
            <div className="font-bold text-white">Estate Sungai Hijau</div>
            <div className="text-slate-300">Manajer: Pak Budi</div>
          </div>
        </aside>

        {/* PEMBUNGKUS KANAN UNTUK TDAHUB PRO */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">

      {/* 1. TITLE BAR & QUICK ACCESS TOOLBAR (Persis index_2.html) */}
      <header className="h-10 bg-white border-b border-slate-300 px-3 flex items-center justify-between shrink-0 z-30">
        <div className="flex items-center gap-3">
          {/* Brand Logo */}
          <div className="flex items-center gap-2 pr-2 border-r border-slate-200">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-sm">
              <svg
                className="w-4 h-4 text-white"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M3.6 9h16.8M3.6 15h16.8" />
                <path d="M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18" />
              </svg>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm tracking-tight text-slate-900">TDAHUB</span>
              <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded-md">
                PRO
              </span>
            </div>
          </div>

          {/* Quick Access Icons */}
          <div
            className="flex items-center gap-1 bg-slate-100/90 p-1 rounded-lg border border-slate-200/80 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setImportModalOpen(true)}
              title="Add Data / Import Spasial (G1–G3)"
              className="p-1.5 rounded-md hover:bg-white hover:shadow-2xs text-slate-700 hover:text-emerald-600 transition flex items-center gap-1 font-semibold"
            >
              <svg className="w-4 h-4 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span className="hidden sm:inline text-[11px]">Add Data</span>
            </button>

            <div className="h-4 w-[1px] bg-slate-300 mx-0.5" />

            <button
              onClick={undo}
              disabled={undoStack.length === 0}
              title="Undo (Ctrl+Z)"
              className="p-1.5 rounded-md hover:bg-white hover:shadow-2xs text-slate-700 hover:text-blue-600 disabled:opacity-40 transition"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 7v6h6" />
                <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
              </svg>
            </button>
            <button
              onClick={redo}
              disabled={redoStack.length === 0}
              title="Redo (Ctrl+Y)"
              className="p-1.5 rounded-md hover:bg-white hover:shadow-2xs text-slate-700 hover:text-blue-600 disabled:opacity-40 transition"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 7v6h-6" />
                <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7" />
              </svg>
            </button>

            <div className="relative">
              <button
                onClick={() => setHistoryOpen((v) => !v)}
                title="Riwayat Aksi (History)"
                className="p-1.5 rounded-md hover:bg-white hover:shadow-2xs text-slate-700 hover:text-blue-600 transition flex items-center gap-0.5"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                  <path d="M12 7v5l4 2" />
                </svg>
              </button>
              {historyOpen && (
                <div className="absolute left-0 mt-1.5 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50">
                  <div className="px-3 py-1 border-b border-slate-100 flex items-center justify-between">
                    <span className="font-semibold text-slate-800 text-[11px] uppercase">
                      Riwayat Aksi
                    </span>
                    <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full font-mono">
                      {undoStack.length}
                    </span>
                  </div>
                  <ul className="max-h-48 overflow-y-auto divide-y divide-slate-50 text-xs">
                    {undoStack.length === 0 ? (
                      <li className="px-3 py-2 text-slate-400">Belum ada riwayat aksi</li>
                    ) : (
                      [...undoStack].reverse().map((h, i) => (
                        <li key={i} className="px-3 py-1.5 flex justify-between text-slate-700">
                          <span className="truncate pr-2">{h.label}</span>
                          <span className="text-[10px] font-mono text-slate-400">{h.time}</span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Center: Active Project Badge */}
        <div className="hidden md:flex items-center gap-2 bg-slate-100/80 px-3 py-1 rounded-full border border-slate-200/90">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span className="font-semibold text-slate-700">Terra_Agri_Hub_WebGIS.tdap</span>
          <span className="text-slate-400">•</span>
          <span className="text-[11px] text-slate-500">Enterprise Spatial Studio</span>
        </div>

        {/* Right: Active Tool Indicator */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-500">Tool Aktif:</span>
          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-semibold text-[11px]">
            {editor.active ? `Editor (${editor.tool})` : activeTool}
          </span>
        </div>
      </header>

      {/* 2. RIBBON NAVIGATION TABS & TOOLBAR (Persis index_2.html) */}
      <section className="bg-white border-b border-slate-300 shadow-2xs shrink-0 z-20">
        <div className="flex items-center justify-between px-3 pt-1 border-b border-slate-200 bg-slate-50/70 overflow-x-auto">
          <div className="flex items-center gap-1">
            {RIBBON_TABS.map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={
                  activeTab === tab
                    ? 'px-3.5 py-1.5 rounded-t-lg font-semibold bg-white text-blue-600 border-t-2 border-x border-t-blue-600 border-x-slate-200 -mb-[1px] shadow-2xs'
                    : 'px-3 py-1.5 rounded-t-lg font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/50 transition'
                }
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {/* Ribbon Content: Home */}
        {activeTab === 'Home' ? (
          <div className="px-2.5 py-2 flex items-stretch gap-2 overflow-x-auto bg-white">
            {/* GRUP 1: NAVIGATE */}
            <div className="flex flex-col justify-between bg-slate-50/70 border border-slate-200/80 rounded-xl px-2 py-1.5 shrink-0">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setActiveTool('zoom-in')}
                  className={`flex flex-col items-center justify-center px-2 py-1.5 rounded-lg border min-w-[50px] transition ${
                    activeTool === 'zoom-in'
                      ? 'bg-blue-100 border-blue-300 text-blue-700'
                      : 'border-transparent hover:bg-slate-200/70'
                  }`}
                >
                  <svg className="w-5 h-5 text-blue-600 mb-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="11" cy="11" r="7" fill="#eff6ff" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" strokeWidth="2.3" />
                    <line x1="11" y1="8" x2="11" y2="14" stroke="#1d4ed8" strokeWidth="2.2" />
                    <line x1="8" y1="11" x2="14" y2="11" stroke="#1d4ed8" strokeWidth="2.2" />
                  </svg>
                  <span className="text-[10px] font-medium leading-tight">Zoom In</span>
                </button>

                <button
                  onClick={() => setActiveTool('zoom-out')}
                  className={`flex flex-col items-center justify-center px-2 py-1.5 rounded-lg border min-w-[52px] transition ${
                    activeTool === 'zoom-out'
                      ? 'bg-blue-100 border-blue-300 text-blue-700'
                      : 'border-transparent hover:bg-slate-200/70'
                  }`}
                >
                  <svg className="w-5 h-5 text-blue-600 mb-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="11" cy="11" r="7" fill="#eff6ff" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" strokeWidth="2.3" />
                    <line x1="8" y1="11" x2="14" y2="11" stroke="#1d4ed8" strokeWidth="2.2" />
                  </svg>
                  <span className="text-[10px] font-medium leading-tight">Zoom Out</span>
                </button>

                <button
                  onClick={() => setActiveTool('pan')}
                  className={`flex flex-col items-center justify-center px-2.5 py-1.5 rounded-lg border min-w-[46px] transition ${
                    activeTool === 'pan'
                      ? 'bg-blue-100 border-blue-300 text-blue-700'
                      : 'border-transparent hover:bg-slate-200/70'
                  }`}
                >
                  <svg className="w-5 h-5 text-blue-600 mb-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M18 11V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v0" />
                    <path d="M14 10V4a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v2" />
                    <path d="M10 10.5V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v8" />
                    <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
                  </svg>
                  <span className="text-[10px] font-medium leading-tight">Pan</span>
                </button>

                <button
                  onClick={() => window.dispatchEvent(new CustomEvent('tdahub:zoom-extent', { detail: {} }))}
                  className="flex flex-col items-center justify-center px-2 py-1.5 rounded-lg border border-transparent hover:bg-slate-200/70 min-w-[56px] transition"
                >
                  <svg className="w-5 h-5 text-emerald-600 mb-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="9" fill="#ecfdf5" />
                    <path d="M3.6 9h16.8M3.6 15h16.8" />
                    <path d="M12 3a14 14 0 0 0 0 18M12 3a14 14 0 0 1 0 18" />
                  </svg>
                  <span className="text-[10px] font-medium leading-tight">Full Extent</span>
                </button>
              </div>
              <div className="text-center text-[10px] font-semibold text-slate-400 tracking-wide mt-1">
                Navigate
              </div>
            </div>

            {/* GRUP 2: SELECTION & INSPECT (Ruler terhubung Data Frame CRS) */}
            <div className="flex flex-col justify-between bg-slate-50/70 border border-slate-200/80 rounded-xl px-2 py-1.5 shrink-0">
              <div className="flex items-center gap-1">
                <div className="relative" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-stretch">
                    <button
                      onClick={() => setActiveTool(selectMode)}
                      className={`flex flex-col items-center justify-center px-2 py-1.5 rounded-l-lg border min-w-[48px] transition ${
                        activeTool.startsWith('select')
                          ? 'bg-blue-100 border-blue-300 text-blue-700'
                          : 'border-transparent hover:bg-slate-200/70'
                      }`}
                    >
                      <svg className="w-5 h-5 text-blue-600 mb-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="3" y="3" width="12" height="12" rx="1.5" strokeDasharray="3 2" fill="#dbeafe" />
                        <path d="M13 13l7 3.5-3 1.2-1.2 3L13 13z" fill="#2563eb" stroke="#1e40af" />
                      </svg>
                      <span className="text-[10px] font-medium leading-tight">
                        {selectMode === 'select-rect' ? 'Select' : 'Sel Poly'}
                      </span>
                    </button>
                    <button
                      onClick={() => setSelectDropOpen((v) => !v)}
                      className="px-1 rounded-r-lg hover:bg-slate-200 flex items-center justify-center"
                    >
                      <svg className="w-3 h-3 text-slate-600" viewBox="0 0 20 20" fill="currentColor">
                        <path
                          fillRule="evenodd"
                          d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                          clipRule="evenodd"
                        />
                      </svg>
                    </button>
                  </div>
                  {selectDropOpen && (
                    <div className="absolute left-0 mt-1.5 w-44 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50">
                      <button
                        onClick={() => {
                          setSelectMode('select-rect');
                          setSelectDropOpen(false);
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-blue-50 text-slate-700 font-medium"
                      >
                        Select by Rectangle
                      </button>
                      <button
                        onClick={() => {
                          setSelectMode('select-poly');
                          setSelectDropOpen(false);
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-blue-50 text-slate-700 font-medium"
                      >
                        Select by Polygon
                      </button>
                    </div>
                  )}
                </div>

                <button
                  onClick={clearSelection}
                  className="flex flex-col items-center justify-center px-2 py-1.5 rounded-lg border border-transparent hover:bg-slate-200/70 min-w-[50px] transition"
                >
                  <svg className="w-5 h-5 text-slate-600 mb-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="3" width="14" height="14" rx="2" stroke="#94a3b8" />
                    <line x1="15" y1="15" x2="21" y2="21" stroke="#ef4444" strokeWidth="2.2" />
                    <line x1="21" y1="15" x2="15" y2="21" stroke="#ef4444" strokeWidth="2.2" />
                  </svg>
                  <span className="text-[10px] font-medium leading-tight">Unselect</span>
                </button>

                <button
                  onClick={() => setActiveTool(activeTool === 'ruler' ? 'pan' : 'ruler')}
                  className={`flex flex-col items-center justify-center px-2 py-1.5 rounded-lg border min-w-[48px] transition ${
                    activeTool === 'ruler'
                      ? 'bg-amber-100 border-amber-300 text-amber-800'
                      : 'border-transparent hover:bg-slate-200/70'
                  }`}
                >
                  <svg className="w-5 h-5 text-amber-600 mb-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path
                      d="M21.3 8.7 8.7 21.3c-1 1-2.5 1-3.4 0l-2.6-2.6c-1-1-1-2.5 0-3.4L15.3 2.7c1-1 2.5-1 3.4 0l2.6 2.6c1 1 1 2.5 0 3.4Z"
                      fill="#fef3c7"
                    />
                    <path d="m7.5 10.5 2 2M10.5 7.5l2 2M13.5 4.5l2 2M4.5 13.5l2 2" />
                  </svg>
                  <span className="text-[10px] font-medium leading-tight">Ruler</span>
                </button>
              </div>
              <div className="text-center text-[10px] font-semibold text-slate-400 tracking-wide mt-1">
                Selection &amp; Inspect
              </div>
            </div>

            {/* GRUP 3: SNAPPING */}
            <div className="flex flex-col justify-between bg-slate-50/70 border border-slate-200/80 rounded-xl px-2.5 py-1.5 shrink-0">
              <div className="flex items-center gap-1.5 h-full">
                <button
                  onClick={toggleSnapping}
                  className={`flex flex-col items-center justify-center px-2 py-1.5 rounded-lg border transition ${
                    snapping.enabled
                      ? 'bg-blue-100 border-blue-300 text-blue-700'
                      : 'border-transparent hover:bg-slate-200/70 text-slate-500'
                  }`}
                >
                  <svg className="w-5 h-5 text-blue-600 mb-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M6 15V9a6 6 0 0 1 12 0v6" strokeWidth="2.3" />
                    <path d="M6 15h4v4H6zM14 15h4v4h-4z" fill="#dbeafe" />
                  </svg>
                  <span className="text-[10px] font-semibold leading-tight">
                    {snapping.enabled ? 'Snap ON' : 'Snap OFF'}
                  </span>
                </button>
                <div className="grid grid-cols-2 gap-1 pl-1 border-l border-slate-200">
                  {(['point', 'end', 'vertex', 'edge'] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => toggleSnapType(t)}
                      className={`px-2 py-1 rounded-md border text-[10px] font-medium capitalize transition ${
                        snapping.types[t]
                          ? 'bg-blue-100 border-blue-300 text-blue-700'
                          : 'border-transparent hover:bg-slate-200/70 text-slate-600'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div className="text-center text-[10px] font-semibold text-slate-400 tracking-wide mt-1">
                Snapping
              </div>
            </div>

            {/* GRUP 4: EDITOR TOOLS */}
            <div className="flex flex-col justify-between bg-slate-50/70 border border-slate-200/80 rounded-xl px-2.5 py-1.5 shrink-0">
              <div className="flex items-center gap-1.5 h-full">
                <button
                  onClick={handleToggleEditorSession}
                  className={`flex flex-col items-center justify-center px-2.5 py-1.5 rounded-lg border min-w-[60px] transition ${
                    editor.active
                      ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                      : 'bg-white border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="relative mb-0.5">
                    <svg className="w-5 h-5 text-slate-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" fill="#fef3c7" stroke="#d97706" />
                    </svg>
                    <span
                      className={`w-2 h-2 rounded-full absolute -top-0.5 -right-1 ring-2 ring-white ${
                        editor.active ? 'bg-emerald-500' : 'bg-slate-400'
                      }`}
                    />
                  </div>
                  <span className="text-[10px] font-semibold leading-tight">
                    {editor.active ? 'Stop Edit' : 'Editor'}
                  </span>
                </button>

                <div className="grid grid-cols-4 gap-1 pl-1.5 border-l border-slate-200">
                  {(
                    [
                      ['edit-select', 'Edit Select'],
                      ['edit-vertex', 'Sel Vertex'],
                      ['add-vertex', 'Add Vertex'],
                      ['del-vertex', 'Del Vertex'],
                      ['draw-polygon', 'Draw Poly'],
                      ['reshape', 'Reshape'],
                      ['cut-polygon', 'Cut Poly'],
                      ['explode', 'Explode'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      disabled={!editor.active}
                      onClick={() => setEditorTool(key)}
                      className={`px-2 py-1 rounded-md border text-[10px] font-medium whitespace-nowrap disabled:opacity-40 transition ${
                        editor.active && editor.tool === key
                          ? 'bg-emerald-100 border-emerald-300 text-emerald-800 font-semibold'
                          : 'border-transparent hover:bg-slate-200/70'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="text-center text-[10px] font-semibold text-slate-400 tracking-wide mt-1">
                Editor Tools
              </div>
            </div>

            {/* GRUP 5: GEOPROCESSING */}
            <div className="flex flex-col justify-between bg-slate-50/70 border border-slate-200/80 rounded-xl px-2.5 py-1.5 shrink-0">
              <div className="flex items-center justify-center h-full">
                <button
                  onClick={() => setImportModalOpen(true)}
                  title="Geoprocessing & Import Spasial (G1–G5)"
                  className="flex flex-col items-center justify-center px-3 py-1.5 rounded-lg border border-transparent hover:border-red-200 hover:bg-red-50/70 transition"
                >
                  <svg className="w-6 h-6 mb-0.5" viewBox="0 0 24 24" fill="none">
                    <path d="M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6" stroke="#475569" strokeWidth="2" />
                    <rect x="3" y="6" width="18" height="14" rx="2.5" fill="#dc2626" stroke="#991b1b" strokeWidth="1.5" />
                    <path d="M3 11.5h18" stroke="#991b1b" strokeWidth="1.8" />
                    <rect x="10.2" y="9.8" width="3.6" height="3.6" rx="0.8" fill="#f8fafc" stroke="#64748b" strokeWidth="1.2" />
                  </svg>
                  <span className="text-[10px] font-bold text-slate-800 leading-tight">Tools</span>
                </button>
              </div>
              <div className="text-center text-[10px] font-semibold text-slate-400 tracking-wide mt-1">
                Geoprocess
              </div>
            </div>
          </div>
        ) : (
          <div className="px-4 py-3 bg-white flex items-center justify-between">
            <div>
              <h4 className="font-semibold text-slate-800 text-xs">Modul {activeTab}</h4>
              <p className="text-[11px] text-slate-500">
                Klik tab <strong>Home</strong> untuk kembali ke toolbar utama peta.
              </p>
            </div>
            <button
              onClick={() => setActiveTab('Home')}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium"
            >
              Kembali ke Tab Home
            </button>
          </div>
        )}
      </section>

      {/* 3. MAIN WORKSPACE: LEFT SIDEBAR + INTERACTIVE MAP CANVAS */}
      <main className="flex-1 flex overflow-hidden relative">
        <LayerSidebar
          onOpenImport={() => setImportModalOpen(true)}
          onOpenExport={(id) => setExportLayerId(id)}
          onOpenSymbology={(id) => setSymbologyLayerId(id)}
          onOpenAttributes={(id) => setAttrLayerId(id)}
          onOpenQuery={(id) => {
            setQueryLayerId(id);
            const lyr = layers.find((l) => l.id === id && l.kind === 'vector-import');
            if (lyr && lyr.kind === 'vector-import') {
              const keys = Object.keys(lyr.geojson.features[0]?.properties ?? {});
              setQueryField(keys[0] ?? '');
            }
          }}
        />
        <MapCanvas />

        {/* DRAWER: TABLE OF ATTRIBUTES */}
        {targetAttrLayer && targetAttrLayer.kind === 'vector-import' && (
          <div className="absolute bottom-7 left-72 right-0 h-56 bg-white border-t-2 border-blue-600 shadow-2xl z-30 flex flex-col">
            <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-blue-600 text-white font-bold text-[10px]">
                  TABLE OF ATTRIBUTES
                </span>
                <span className="font-bold text-slate-800 text-xs">{targetAttrLayer.name}</span>
                <span className="text-[11px] font-mono text-slate-500">
                  ({targetAttrLayer.featureCount} fitur)
                </span>
              </div>
              <button
                onClick={() => setAttrLayerId(null)}
                className="px-2 py-0.5 rounded bg-slate-200 hover:bg-rose-100 hover:text-rose-700 text-slate-700 font-bold text-xs"
              >
                &times; Tutup
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
                  <tr>
                    <th className="px-3 py-2 w-10">#</th>
                    {Object.keys(targetAttrLayer.geojson.features[0]?.properties ?? {}).map((k) => (
                      <th key={k} className="px-3 py-2">
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                  {targetAttrLayer.geojson.features.map((f, idx) => (
                    <tr key={idx} className="hover:bg-blue-50">
                      <td className="px-3 py-1.5 text-slate-400">{idx + 1}</td>
                      {Object.values(f.properties ?? {}).map((val, cIdx) => (
                        <td key={cIdx} className="px-3 py-1.5 text-slate-800">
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
              className="pointer-events-auto bg-white/95 backdrop-blur-xs border border-slate-200 shadow-lg rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-slate-800 cursor-pointer"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  t.type === 'success'
                    ? 'bg-emerald-500'
                    : t.type === 'error'
                      ? 'bg-rose-500'
                      : 'bg-blue-600'
                }`}
              />
              <span className="font-medium">{t.message}</span>
            </div>
          ))}
        </div>
      </main>
    </div> {/*
      {/* Modal Import G1-G3 */}
      <ImportWizardModal
        manualOpen={importModalOpen}
        onCloseManual={() => setImportModalOpen(false)}
      />

      {/* Modal Symbology */}
      {targetSymLayer && targetSymLayer.kind === 'vector-import' && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-sm">
                Layer Symbology — {targetSymLayer.name}
              </h3>
              <button onClick={() => setSymbologyLayerId(null)} className="text-slate-400 font-bold text-lg">
                &times;
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Warna Utama / Fill
                </label>
                <input
                  type="color"
                  value={targetSymLayer.style.color}
                  onChange={(e) => setLayerStyle(targetSymLayer.id, { color: e.target.value })}
                  className="w-full h-9 border border-slate-300 rounded-lg p-0.5 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-semibold text-slate-700 mb-1">
                  <span>Opasitas Isi</span>
                  <span className="font-mono text-blue-600">
                    {Math.round(targetSymLayer.style.fillOpacity * 100)}%
                  </span>
                </div>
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
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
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

      {/* Modal Query Builder */}
      {targetQueryLayer && targetQueryLayer.kind === 'vector-import' && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-sm">
                Query Builder — {targetQueryLayer.name}
              </h3>
              <button onClick={() => setQueryLayerId(null)} className="text-slate-400 font-bold text-lg">
                &times;
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Kolom (Field)
                  </label>
                  <select
                    value={queryField}
                    onChange={(e) => setQueryField(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white"
                  >
                    {Object.keys(targetQueryLayer.geojson.features[0]?.properties ?? {}).map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Nilai (Contains)
                  </label>
                  <input
                    type="text"
                    value={queryVal}
                    onChange={(e) => setQueryVal(e.target.value)}
                    placeholder="Ketik kata kunci..."
                    className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setQueryLayerId(null)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg"
              >
                Tutup
              </button>
              <button
                onClick={() => {
                  const matches = targetQueryLayer.geojson.features
                    .map((f, i) => ({ f, id: f.id ?? i }))
                    .filter(({ f }) =>
                      String(f.properties?.[queryField] ?? '')
                        .toLowerCase()
                        .includes(queryVal.toLowerCase()),
                    );
                  setSelection(
                    matches.map((m) => ({ source: targetQueryLayer.id, featureId: m.id })),
                  );
                  notify(`Ditemukan ${matches.length} fitur sesuai query.`, 'success');
                  setQueryLayerId(null);
                }}
                className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold"
              >
                Jalankan Query
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Export G5 */}
      {exportLayerId && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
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
