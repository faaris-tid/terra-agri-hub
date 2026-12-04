import React, { useMemo, useState } from 'react';
import { useGisStore } from '../../store/useGisStore';
import {
  COLOR_RAMPS,
  generateCategories,
  generateGraduatedBreaks,
  rampCssGradient,
} from '../../utils/colorRamps';
import type { ColorRampId, SymbologyMode } from '../../types/gis.types';

interface SymbologyModalProps {
  layerId: string | null;
  onClose: () => void;
}

export const SymbologyModal: React.FC<SymbologyModalProps> = ({ layerId, onClose }) => {
  const layers = useGisStore((s) => s.layers);
  const setLayerStyle = useGisStore((s) => s.setLayerStyle);
  const setRasterStyle = useGisStore((s) => s.setRasterStyle);
  const setLayerOpacity = useGisStore((s) => s.setLayerOpacity);

  const layer = layers.find((l) => l.id === layerId);
  const [gradMethod, setGradMethod] = useState<'equal' | 'quantile'>('equal');
  const [gradClasses, setGradClasses] = useState<number>(5);
  const [gradRamp, setGradRamp] = useState<ColorRampId>('greens');
  const [catSearch, setCatSearch] = useState('');
  const [showAllCats, setShowAllCats] = useState(false);

  const availableFields = useMemo(() => {
    if (!layer || layer.kind !== 'vector-import') return [];
    const keys = new Set<string>();
    layer.geojson.features.slice(0, 50).forEach((f) => {
      Object.keys(f.properties ?? {}).forEach((k) => keys.add(k));
    });
    return Array.from(keys);
  }, [layer]);

  if (!layer) return null;

  // =========================================================================
  // MODE A: RASTER (DSM PALETTE & MIN/MAX  |  ORTHO BAND RGB)
  // =========================================================================
  if (layer.kind === 'raster-cog') {
    const isDsm = layer.jenis === 'dsm';
    const bandCount = Math.max(1, layer.metadata?.jumlah_band ?? (isDsm ? 1 : 3));
    const bandOptions = Array.from({ length: bandCount }, (_, i) => i + 1);

    return (
      <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">
                Raster Symbology — {layer.name}
              </h3>
              <p className="text-[11px] text-slate-500">
                {isDsm
                  ? 'Color Palette & Rentang Elevasi DSM/DEM'
                  : `Kombinasi Band RGB (${bandCount} band tersedia)`}
              </p>
            </div>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-700 font-bold text-lg"
            >
              &times;
            </button>
          </div>

          <div className="p-4 space-y-4 text-xs">
            {/* Opasitas Layer */}
            <div>
              <div className="flex justify-between font-semibold text-slate-700 mb-1">
                <span>Opasitas Layer</span>
                <span className="font-mono text-blue-600">{Math.round(layer.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={layer.opacity}
                onChange={(e) => setLayerOpacity(layer.id, parseFloat(e.target.value))}
                className="w-full accent-blue-600"
              />
            </div>

            {isDsm ? (
              <>
                {/* Pilihan Color Palette DSM */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    Color Palette (Gradasi Elevasi)
                  </label>
                  <div className="grid grid-cols-1 gap-1.5 max-h-48 overflow-y-auto pr-1">
                    {Object.values(COLOR_RAMPS).map((ramp) => {
                      const active = layer.style.palette === ramp.id;
                      return (
                        <button
                          key={ramp.id}
                          type="button"
                          onClick={() => setRasterStyle(layer.id, { palette: ramp.id })}
                          className={`p-2 rounded-xl border text-left transition flex flex-col gap-1 ${
                            active
                              ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-800 text-[11px]">
                              {ramp.name}
                            </span>
                            {active && (
                              <span className="text-[10px] font-bold text-blue-600">Aktif</span>
                            )}
                          </div>
                          <div
                            className="h-3 w-full rounded-md border border-slate-300/80"
                            style={{ background: rampCssGradient(ramp.id) }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Rentang Nilai Min / Max Elevasi */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">
                      Rentang Nilai Data (Min – Max)
                    </span>
                    {layer.metadata?.min_nilai !== null &&
                      layer.metadata?.min_nilai !== undefined &&
                      layer.metadata?.max_nilai !== null &&
                      layer.metadata?.max_nilai !== undefined && (
                        <button
                          type="button"
                          onClick={() =>
                            setRasterStyle(layer.id, {
                              minVal: Number(layer.metadata!.min_nilai!.toFixed(2)),
                              maxVal: Number(layer.metadata!.max_nilai!.toFixed(2)),
                            })
                          }
                          className="text-[10px] text-blue-600 hover:underline font-semibold"
                        >
                          Reset Asli Data
                        </button>
                      )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Nilai Min</label>
                      <input
                        type="number"
                        step="any"
                        value={layer.style.minVal}
                        onChange={(e) =>
                          setRasterStyle(layer.id, { minVal: parseFloat(e.target.value) || 0 })
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Nilai Max</label>
                      <input
                        type="number"
                        step="any"
                        value={layer.style.maxVal}
                        onChange={(e) =>
                          setRasterStyle(layer.id, { maxVal: parseFloat(e.target.value) || 1 })
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>
              </>
            ) : (
              /* Pilihan Band RGB untuk Orthomosaic / Multispektral */
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="font-semibold text-slate-800">
                    Pemetaan Kanal Warna (RGB Composite)
                  </div>

                  {(
                    [
                      { key: 'r', label: 'Red (R)', badge: 'bg-rose-500' },
                      { key: 'g', label: 'Green (G)', badge: 'bg-emerald-500' },
                      { key: 'b', label: 'Blue (B)', badge: 'bg-blue-600' },
                    ] as const
                  ).map((ch) => (
                    <div key={ch.key} className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className={`w-3 h-3 rounded-full ${ch.badge}`} />
                        <span className="font-semibold text-slate-700">{ch.label}</span>
                      </div>
                      <select
                        value={layer.style.bands[ch.key]}
                        onChange={(e) =>
                          setRasterStyle(layer.id, {
                            bands: {
                              ...layer.style.bands,
                              [ch.key]: parseInt(e.target.value, 10),
                            },
                          })
                        }
                        className="w-36 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-mono text-xs"
                      >
                        {bandOptions.map((bNum) => (
                          <option key={bNum} value={bNum}>
                            Band {bNum}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                {/* Preset cepat kombinasi band */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRasterStyle(layer.id, { bands: { r: 1, g: 2, b: 3 } })}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-blue-50 text-[11px] font-medium"
                  >
                    Natural RGB (1-2-3)
                  </button>
                  {bandCount >= 4 && (
                    <button
                      type="button"
                      onClick={() => setRasterStyle(layer.id, { bands: { r: 4, g: 1, b: 2 } })}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-blue-50 text-[11px] font-medium"
                    >
                      False Color CIR (4-1-2)
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-xs"
            >
              Selesai
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MODE B: VEKTOR (SINGLE, CATEGORY, QUANTITY + NO FILL & NO OUTLINE)
  // =========================================================================
  const st = layer.style;
  const mode: SymbologyMode = st.mode ?? 'single';
  const isPolygon = layer.geomKind === 'polygon' || layer.geomKind === 'mixed';
  const isPoint = layer.geomKind === 'point';

  const handleClassifyCategories = (field: string) => {
    if (!field) return;
    const cats = generateCategories(layer.geojson.features, field);
    setLayerStyle(layer.id, { mode: 'categorized', field, categories: cats });
  };

  const handleClassifyGraduated = (
    field: string,
    classes = gradClasses,
    method = gradMethod,
    ramp = gradRamp,
  ) => {
    if (!field) return;
    const breaks = generateGraduatedBreaks(layer.geojson.features, field, classes, method, ramp);
    setLayerStyle(layer.id, {
      mode: 'graduated',
      field,
      graduated: { method, classes, ramp, breaks },
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">
              Layer Symbology — {layer.name}
            </h3>
            <p className="text-[11px] text-slate-500">
              Single Symbol, Category (Unique Values), &amp; Quantity (Graduated)
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 font-bold text-lg"
          >
            &times;
          </button>
        </div>

        {/* Selector Tab Mode Simbologi */}
        <div className="px-4 pt-2.5 bg-slate-100/70 border-b border-slate-200 flex gap-1.5 shrink-0">
          {(
            [
              { id: 'single', label: 'Single Symbol' },
              { id: 'categorized', label: 'Category (Unique)' },
              { id: 'graduated', label: 'Quantity (Graduated)' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'single') {
                  setLayerStyle(layer.id, { mode: 'single' });
                } else if (tab.id === 'categorized') {
                  const f = st.field || availableFields[0] || '';
                  setLayerStyle(layer.id, { mode: 'categorized', field: f });
                  if (f && (!st.categories || st.categories.length === 0)) {
                    handleClassifyCategories(f);
                  }
                } else {
                  const f = st.field || availableFields[0] || '';
                  setLayerStyle(layer.id, { mode: 'graduated', field: f });
                  if (f && (!st.graduated || st.graduated.breaks.length === 0)) {
                    handleClassifyGraduated(f);
                  }
                }
              }}
              className={`px-3 py-1.5 rounded-t-lg text-xs font-semibold transition ${
                mode === tab.id
                  ? 'bg-white text-blue-600 border-t border-x border-slate-200 -mb-[1px]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5 overflow-y-auto text-xs flex-1">
          {/* KONTROL FILL & OUTLINE (Berlaku untuk Single maupun sebagai default Outline di Category/Quantity) */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            {/* Baris Fill Color + No Fill (untuk Single Symbol atau Polygon) */}
            {mode === 'single' && (
              <div className="flex items-center justify-between gap-3">
                <label className="font-semibold text-slate-700">
                  {isPolygon ? 'Fill Color (Warna Isi)' : 'Warna Utama'}
                </label>
                <div className="flex items-center gap-2.5">
                  {isPolygon && (
                    <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-slate-700 bg-white px-2 py-1 rounded-lg border border-slate-300">
                      <input
                        type="checkbox"
                        checked={Boolean(st.noFill)}
                        onChange={(e) => setLayerStyle(layer.id, { noFill: e.target.checked })}
                        className="rounded text-blue-600"
                      />
                      <span>No Fill</span>
                    </label>
                  )}
                  <input
                    type="color"
                    disabled={Boolean(st.noFill)}
                    value={st.color}
                    onChange={(e) =>
                      setLayerStyle(layer.id, {
                        color: e.target.value,
                        ...(isPolygon ? {} : { outlineColor: e.target.value }),
                      })
                    }
                    className="w-12 h-8 border border-slate-300 rounded-lg p-0.5 cursor-pointer disabled:opacity-40"
                  />
                </div>
              </div>
            )}

            {/* Jika mode Category / Quantity pada Polygon, tetap sediakan opsi No Fill */}
            {mode !== 'single' && isPolygon && (
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Isi Poligon (Fill)</span>
                <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-slate-700 bg-white px-2.5 py-1 rounded-lg border border-slate-300">
                  <input
                    type="checkbox"
                    checked={Boolean(st.noFill)}
                    onChange={(e) => setLayerStyle(layer.id, { noFill: e.target.checked })}
                    className="rounded text-blue-600"
                  />
                  <span>No Fill (Transparan)</span>
                </label>
              </div>
            )}

            {/* Baris Outline Color + No Outline (khusus Polygon) */}
            {isPolygon && (
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/80">
                <label className="font-semibold text-slate-700">Outline Color (Garis Tepi)</label>
                <div className="flex items-center gap-2.5">
                  <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-slate-700 bg-white px-2 py-1 rounded-lg border border-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(st.noOutline)}
                      onChange={(e) => setLayerStyle(layer.id, { noOutline: e.target.checked })}
                      className="rounded text-blue-600"
                    />
                    <span>No Outline</span>
                  </label>
                  <input
                    type="color"
                    disabled={Boolean(st.noOutline)}
                    value={st.outlineColor ?? st.color}
                    onChange={(e) => setLayerStyle(layer.id, { outlineColor: e.target.value })}
                    className="w-12 h-8 border border-slate-300 rounded-lg p-0.5 cursor-pointer disabled:opacity-40"
                  />
                </div>
              </div>
            )}

            {/* Slider Opasitas Fill & Ketebalan Garis / Ukuran Titik */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/80">
              <div>
                <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                  <span>Opasitas Isi</span>
                  <span className="font-mono text-blue-600">
                    {st.noFill ? '0%' : `${Math.round(st.fillOpacity * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  disabled={Boolean(st.noFill)}
                  value={st.fillOpacity}
                  onChange={(e) =>
                    setLayerStyle(layer.id, { fillOpacity: parseFloat(e.target.value) })
                  }
                  className="w-full accent-blue-600 disabled:opacity-40"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                  <span>{isPoint ? 'Ukuran Titik' : 'Tebal Garis'}</span>
                  <span className="font-mono text-blue-600">
                    {isPoint
                      ? `${st.pointRadius}px`
                      : st.noOutline && isPolygon
                        ? '0px'
                        : `${st.strokeWidth}px`}
                  </span>
                </div>
                <input
                  type="range"
                  min={isPoint ? 2 : 0.5}
                  max={isPoint ? 20 : 10}
                  step={0.5}
                  disabled={Boolean(st.noOutline && isPolygon)}
                  value={isPoint ? st.pointRadius : st.strokeWidth}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (isPoint) setLayerStyle(layer.id, { pointRadius: v });
                    else setLayerStyle(layer.id, { strokeWidth: v });
                  }}
                  className="w-full accent-blue-600 disabled:opacity-40"
                />
              </div>
            </div>
          </div>

          {/* PANEL KHUSUS CATEGORY (UNIQUE VALUES) */}
          {mode === 'categorized' && (
            <div className="space-y-2.5">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Kolom Kategori (Field)
                  </label>
                  <select
                    value={st.field ?? ''}
                    onChange={(e) => handleClassifyCategories(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-xs"
                  >
                    <option value="" disabled>
                      -- Pilih Kolom --
                    </option>
                    {availableFields.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => handleClassifyCategories(st.field ?? availableFields[0] ?? '')}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  Classify
                </button>
              </div>

              {(st.categories ?? []).length > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={catSearch}
                    onChange={(e) => setCatSearch(e.target.value)}
                    placeholder={`Cari dari ${st.categories!.length} kategori...`}
                    className="flex-1 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[11px] focus:bg-white focus:outline-none focus:border-blue-500"
                  />
                  <span className="text-[10px] font-mono text-slate-500 shrink-0">
                    Total: {st.categories!.length} kelas
                  </span>
                </div>
              )}

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-52 overflow-y-auto">
                {(st.categories ?? []).length === 0 ? (
                  <div className="p-4 text-center text-slate-400">
                    Pilih kolom lalu klik <b>Classify</b> untuk menampilkan kategori.
                  </div>
                ) : (() => {
                  const allCats = st.categories ?? [];
                  const filtered = catSearch.trim()
                    ? allCats.filter((c) =>
                        c.label.toLowerCase().includes(catSearch.toLowerCase()),
                      )
                    : allCats;
                  const visibleCats = showAllCats ? filtered : filtered.slice(0, 100);

                  return (
                    <>
                      {visibleCats.map((cat) => {
                        const realIdx = allCats.findIndex((c) => c.value === cat.value);
                        return (
                          <div
                            key={cat.value}
                            className="px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-slate-50"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="color"
                                value={cat.color}
                                onChange={(e) => {
                                  if (realIdx < 0) return;
                                  const next = [...allCats];
                                  next[realIdx] = { ...cat, color: e.target.value };
                                  setLayerStyle(layer.id, { categories: next });
                                }}
                                className="w-6 h-6 rounded border border-slate-300 cursor-pointer shrink-0 p-0"
                              />
                              <span className="truncate font-medium text-slate-800">
                                {cat.label}
                              </span>
                            </div>
                            <span className="font-mono text-[10px] text-slate-400">
                              {cat.color}
                            </span>
                          </div>
                        );
                      })}
                      {!showAllCats && filtered.length > 100 && (
                        <button
                          type="button"
                          onClick={() => setShowAllCats(true)}
                          className="w-full py-2 text-center text-[11px] font-semibold text-blue-600 hover:bg-blue-50"
                        >
                          Tampilkan semua ({filtered.length - 100} kategori lainnya)...
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {/* PANEL KHUSUS QUANTITY (GRADUATED COLORS) */}
          {mode === 'graduated' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Kolom Angka (Field)
                  </label>
                  <select
                    value={st.field ?? ''}
                    onChange={(e) =>
                      handleClassifyGraduated(e.target.value, gradClasses, gradMethod, gradRamp)
                    }
                    className="w-full border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-xs"
                  >
                    <option value="" disabled>
                      -- Pilih Kolom Angka --
                    </option>
                    {availableFields.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Color Ramp
                  </label>
                  <select
                    value={gradRamp}
                    onChange={(e) => {
                      const r = e.target.value as ColorRampId;
                      setGradRamp(r);
                      if (st.field) handleClassifyGraduated(st.field, gradClasses, gradMethod, r);
                    }}
                    className="w-full border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-xs"
                  >
                    {Object.values(COLOR_RAMPS).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 items-end">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Metode
                  </label>
                  <select
                    value={gradMethod}
                    onChange={(e) => {
                      const m = e.target.value as 'equal' | 'quantile';
                      setGradMethod(m);
                      if (st.field) handleClassifyGraduated(st.field, gradClasses, m, gradRamp);
                    }}
                    className="w-full border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-xs"
                  >
                    <option value="equal">Equal Interval</option>
                    <option value="quantile">Quantile</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Jumlah Kelas
                  </label>
                  <select
                    value={gradClasses}
                    onChange={(e) => {
                      const c = parseInt(e.target.value, 10);
                      setGradClasses(c);
                      if (st.field) handleClassifyGraduated(st.field, c, gradMethod, gradRamp);
                    }}
                    className="w-full border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-xs"
                  >
                    {[3, 4, 5, 6, 7].map((n) => (
                      <option key={n} value={n}>
                        {n} Kelas
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handleClassifyGraduated(
                      st.field ?? availableFields[0] ?? '',
                      gradClasses,
                      gradMethod,
                      gradRamp,
                    )
                  }
                  className="py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  Classify
                </button>
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-48 overflow-y-auto">
                {(st.graduated?.breaks ?? []).length === 0 ? (
                  <div className="p-4 text-center text-slate-400">
                    Pilih kolom numerik lalu klik <b>Classify</b> untuk membentuk rentang kelas.
                  </div>
                ) : (
                  (st.graduated?.breaks ?? []).map((brk, idx) => (
                    <div
                      key={idx}
                      className="px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="color"
                          value={brk.color}
                          onChange={(e) => {
                            if (!st.graduated) return;
                            const next = [...st.graduated.breaks];
                            next[idx] = { ...brk, color: e.target.value };
                            setLayerStyle(layer.id, {
                              graduated: { ...st.graduated, breaks: next },
                            });
                          }}
                          className="w-6 h-6 rounded border border-slate-300 cursor-pointer shrink-0 p-0"
                        />
                        <span className="font-mono text-[11px] text-slate-800">{brk.label}</span>
                      </div>
                      <span className="text-[10px] text-slate-400">Kelas {idx + 1}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-xs"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
