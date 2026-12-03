import React, { useEffect, useRef, useState } from 'react';
import OlMap from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import WebGLTileLayer from 'ol/layer/WebGLTile';
import OSM from 'ol/source/OSM';
import VectorSource from 'ol/source/Vector';
import GeoTIFF from 'ol/source/GeoTIFF';
import GeoJSON from 'ol/format/GeoJSON';
import { Fill, Stroke, Circle as CircleStyle, Style, Text } from 'ol/style';
import { transformExtent } from 'ol/proj';
import { ScaleLine, defaults as defaultControls } from 'ol/control';
import type BaseLayer from 'ol/layer/Base';
import type { FeatureLike } from 'ol/Feature';

import { useGisStore } from '../store/useGisStore';
import { formatCursor, type CursorText } from '../utils/crsProj4';
import { geoApi } from '../../../api/geoApi';
import type { Bbox, GisLayer, VectorImportLayer } from '../types/gis.types';

function buildVectorStyle(layer: VectorImportLayer) {
  const { color, fillOpacity, strokeWidth, pointRadius, showLabels, labelField } = layer.style;
  const hexAlpha = Math.round(fillOpacity * 255)
    .toString(16)
    .padStart(2, '0');

  return (feature: FeatureLike) => {
    const labelVal =
      showLabels && labelField ? String(feature.get(labelField) ?? '') : '';

    return new Style({
      stroke: new Stroke({ color, width: strokeWidth }),
      fill: new Fill({ color: `${color}${hexAlpha}` }),
      image: new CircleStyle({
        radius: pointRadius,
        fill: new Fill({ color }),
        stroke: new Stroke({ color: '#ffffff', width: 1.5 }),
      }),
      text: labelVal
        ? new Text({
            text: labelVal,
            font: '600 11px Inter, sans-serif',
            fill: new Fill({ color: '#0f172a' }),
            stroke: new Stroke({ color: '#ffffff', width: 3 }),
            overflow: true,
          })
        : undefined,
    });
  };
}

export const MapCanvas: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<OlMap | null>(null);
  const basemapRef = useRef<TileLayer<OSM> | null>(null);
  const olLayersRef = useRef<globalThis.Map<string, BaseLayer>>(new globalThis.Map());

  const dataFrame = useGisStore((s) => s.dataFrame);
  const crsRevision = useGisStore((s) => s.crsRevision);
  const layers = useGisStore((s) => s.layers);
  const basemapVisible = useGisStore((s) => s.basemapVisible);
  const activeTool = useGisStore((s) => s.activeTool);
  const setRasterExtent = useGisStore((s) => s.setRasterExtent);
  const importFiles = useGisStore((s) => s.importFiles);

  const [cursorText, setCursorText] = useState<CursorText | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(5);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // 1. Inisialisasi OpenLayers Map sekali
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const osmLayer = new TileLayer({
      source: new OSM(),
      visible: basemapVisible,
      zIndex: 0,
    });
    basemapRef.current = osmLayer;

    const map = new OlMap({
      target: containerRef.current,
      layers: [osmLayer],
      view: new View({
        projection: dataFrame.crs,
        center: [12950000, -250000], // Wilayah Indonesia (EPSG:3857)
        zoom: 5,
      }),
      controls: defaultControls({ zoom: false, rotate: false }).extend([
        new ScaleLine({ units: 'metric' }),
      ]),
    });

    map.on('pointermove', (evt) => {
      if (evt.dragging) return;
      const df = useGisStore.getState().dataFrame;
      const txt = formatCursor(evt.coordinate as [number, number], df.crs, df.unit);
      setCursorText(txt);
    });

    map.getView().on('change:resolution', () => {
      const z = map.getView().getZoom();
      if (typeof z === 'number') setZoomLevel(Math.round(z));
    });

    mapRef.current = map;

    return () => {
      map.setTarget(undefined);
      mapRef.current = null;
    };
  }, []);

  // 2. Sinkronisasi visibilitas basemap
  useEffect(() => {
    basemapRef.current?.setVisible(basemapVisible);
  }, [basemapVisible]);

  // 3. Reaksi terhadap perubahan CRS Data Frame (On-the-Fly Reprojection View + Vektor + COG)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const oldView = map.getView();
    const oldProj = oldView.getProjection();
    const newProjCode = dataFrame.crs;

    if (oldProj.getCode() === newProjCode) return;

    // Hitung extent lama ke CRS baru agar posisi peta tidak melompat
    const oldExtent = oldView.calculateExtent(map.getSize());
    let newExtent: number[] | null = null;
    try {
      newExtent = transformExtent(oldExtent, oldProj, newProjCode);
    } catch {
      newExtent = null;
    }

    const newView = new View({
      projection: newProjCode,
      center: [0, 0],
      zoom: 5,
    });
    map.setView(newView);

    if (newExtent && newExtent.every(Number.isFinite)) {
      newView.fit(newExtent, { size: map.getSize() });
    }

    newView.on('change:resolution', () => {
      const z = newView.getZoom();
      if (typeof z === 'number') setZoomLevel(Math.round(z));
    });

    // Bangun ulang semua layer vektor dari EPSG:4326 ke proyeksi View baru
    const currentLayers = useGisStore.getState().layers;
    const format = new GeoJSON();

    currentLayers.forEach((lyr) => {
      if (lyr.kind === 'vector-import') {
        const olLyr = olLayersRef.current.get(lyr.id) as VectorLayer<VectorSource> | undefined;
        const src = olLyr?.getSource();
        if (src) {
          src.clear();
          const features = format.readFeatures(lyr.geojson, {
            dataProjection: 'EPSG:4326',
            featureProjection: newProjCode,
          });
          src.addFeatures(features);
        }
      }
    });
  }, [crsRevision, dataFrame.crs]);

  // 4. Sinkronisasi daftar layers, urutan (zIndex), visibilitas, opacity, & gaya
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeIds = new Set(layers.map((l) => l.id));

    // Hapus layer yang sudah di-remove dari store
    for (const [id, olLyr] of olLayersRef.current.entries()) {
      if (!activeIds.has(id)) {
        map.removeLayer(olLyr);
        olLayersRef.current.delete(id);
      }
    }

    const format = new GeoJSON();
    const currentProj = map.getView().getProjection().getCode();

    layers.forEach((lyr: GisLayer, idx: number) => {
      // Indeks 0 di sidebar = paling atas => zIndex tertinggi
      const zIndex = layers.length - idx + 10;
      let olLyr = olLayersRef.current.get(lyr.id);

      if (!olLyr) {
        if (lyr.kind === 'vector-import') {
          const features = format.readFeatures(lyr.geojson, {
            dataProjection: 'EPSG:4326',
            featureProjection: currentProj,
          });
          const vecSource = new VectorSource({ features });
          const vecLayer = new VectorLayer({
            source: vecSource,
            style: buildVectorStyle(lyr),
            visible: lyr.visible,
            opacity: lyr.opacity,
            zIndex,
          });
          map.addLayer(vecLayer);
          olLayersRef.current.set(lyr.id, vecLayer);
          olLyr = vecLayer;

          // Auto-zoom ke layer baru pertama kali ditambahkan
          const ext = vecSource.getExtent();
          if (ext && ext.every(Number.isFinite) && ext[0] < ext[2]) {
            map.getView().fit(ext, { padding: [48, 48], maxZoom: 16, duration: 500 });
          }
        } else if (lyr.kind === 'raster-cog') {
          const cogSource = new GeoTIFF({
            sources: [{ url: geoApi.fileUrl(lyr.cogUrl) }],
            convertToRGB: lyr.jenis === 'ortho',
          });

          const cogLayer = new WebGLTileLayer({
            source: cogSource,
            visible: lyr.visible,
            opacity: lyr.opacity,
            zIndex,
          });

          map.addLayer(cogLayer);
          olLayersRef.current.set(lyr.id, cogLayer);
          olLyr = cogLayer;

          cogSource.getView().then((viewOpts) => {
            if (viewOpts?.extent && viewOpts.projection) {
              const ext4326 = transformExtent(
                viewOpts.extent,
                viewOpts.projection,
                'EPSG:4326',
              ) as Bbox;
              setRasterExtent(lyr.id, ext4326);

              const targetExt = transformExtent(
                viewOpts.extent,
                viewOpts.projection,
                map.getView().getProjection(),
              );
              if (targetExt.every(Number.isFinite)) {
                map.getView().fit(targetExt, { padding: [40, 40], duration: 500 });
              }
            }
          });
        }
      } else {
        olLyr.setZIndex(zIndex);
        olLyr.setVisible(lyr.visible);
        olLyr.setOpacity(lyr.opacity);
        if (lyr.kind === 'vector-import' && olLyr instanceof VectorLayer) {
          olLyr.setStyle(buildVectorStyle(lyr));
        }
      }
    });
  }, [layers, setRasterExtent]);

  // 5. Event kustom untuk Zoom to Layer / Full Extent dari Sidebar atau Toolbar
    useEffect(() => {
      const fitSafe = (ext: number[]) => {
        const map = mapRef.current;
        if (!map || !ext || ext.length < 4 || !ext.every(Number.isFinite)) return;
        map.updateSize();
        const view = map.getView();
        const size = map.getSize();

        // Jika extent berupa 1 titik (lebar & tinggi = 0), pusatkan kamera langsung
        if (Math.abs(ext[2] - ext[0]) < 1e-7 && Math.abs(ext[3] - ext[1]) < 1e-7) {
          view.animate({ center: [ext[0], ext[1]], zoom: 16, duration: 400 });
          return;
        }

        view.fit(ext, {
          size,
          padding: [60, 60, 60, 60],
          maxZoom: 17,
          duration: 400,
        });
      };

      const handleZoomExtent = (e: Event) => {
        const map = mapRef.current;
        if (!map) return;
        const detail = (e as CustomEvent<{ layerId?: string; bbox4326?: Bbox | null }>).detail;
        const proj = map.getView().getProjection();

        // 1. Zoom ke layer spesifik (ambil langsung dari sumber OpenLayers)
        if (detail?.layerId) {
          const olLyr = olLayersRef.current.get(detail.layerId);
          if (olLyr instanceof VectorLayer) {
            const src = olLyr.getSource();
            if (src && src.getFeatures().length > 0) {
              fitSafe(src.getExtent());
              return;
            }
          }
          // Fallback jika raster COG atau sumber belum siap
          const stLyr = useGisStore.getState().layers.find((l) => l.id === detail.layerId);
          const b = stLyr?.kind === 'vector-import' ? stLyr.bbox4326 : stLyr?.extent4326;
          if (b) {
            fitSafe(transformExtent(b, 'EPSG:4326', proj));
            return;
          }
        }

        if (detail?.bbox4326) {
          fitSafe(transformExtent(detail.bbox4326, 'EPSG:4326', proj));
          return;
        }

        // 2. Full Extent: gabungkan semua layer aktif
        let combined: number[] | null = null;
        for (const [id, olLyr] of olLayersRef.current.entries()) {
          if (!olLyr.getVisible()) continue;
          let ext: number[] | null = null;

          if (olLyr instanceof VectorLayer) {
            const src = olLyr.getSource();
            if (src && src.getFeatures().length > 0) {
              ext = src.getExtent();
            }
          } else {
            const stLyr = useGisStore.getState().layers.find((l) => l.id === id);
            if (stLyr?.kind === 'raster-cog' && stLyr.extent4326) {
              ext = transformExtent(stLyr.extent4326, 'EPSG:4326', proj);
            }
          }

          if (ext && ext.every(Number.isFinite)) {
            if (!combined) combined = [...ext];
            else {
              combined[0] = Math.min(combined[0], ext[0]);
              combined[1] = Math.min(combined[1], ext[1]);
              combined[2] = Math.max(combined[2], ext[2]);
              combined[3] = Math.max(combined[3], ext[3]);
            }
          }
        }

        if (combined) {
          fitSafe(combined);
        }
      };

      window.addEventListener('tdahub:zoom-extent', handleZoomExtent);
      return () => window.removeEventListener('tdahub:zoom-extent', handleZoomExtent);
    }, []);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void importFiles(Array.from(e.dataTransfer.files));
    }
  };

  const cursorClass =
    activeTool === 'zoom-in'
      ? 'cursor-zoom-in'
      : activeTool === 'zoom-out'
        ? 'cursor-zoom-out'
        : activeTool === 'ruler' || activeTool.startsWith('select')
          ? 'cursor-crosshair'
          : 'cursor-grab active:cursor-grabbing';

  return (
    <div
      className={`relative flex-1 h-full bg-slate-200 overflow-hidden ${cursorClass}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={handleDrop}
    >
      {/* Kanvas OpenLayers */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Overlay saat drag-and-drop file ke peta */}
      {isDraggingFile && (
        <div className="absolute inset-3 z-40 rounded-2xl border-2 border-dashed border-blue-500 bg-blue-50/85 backdrop-blur-xs flex flex-col items-center justify-center pointer-events-none">
          <p className="text-sm font-bold text-blue-800">
            Lepaskan berkas spasial di sini (.shp + .shx/.dbf/.prj, .geojson, .gpkg, .kml, .tif)
          </p>
          <p className="text-xs text-blue-600 mt-1">
            Sistem akan otomatis memeriksa CRS dan memproyeksikan ke Data Frame aktif
          </p>
        </div>
      )}

      {/* Floating Zoom Controls (Kanan Atas) */}
      <div className="absolute top-3 right-3 z-20 flex flex-col bg-white/95 backdrop-blur-xs border border-slate-300 rounded-xl shadow-md divide-y divide-slate-200 overflow-hidden">
        <button
          onClick={() => mapRef.current?.getView().animate({ zoom: (mapRef.current.getView().getZoom() ?? 5) + 1, duration: 200 })}
          title="Zoom In"
          className="w-8 h-8 hover:bg-blue-50 text-slate-700 hover:text-blue-600 font-bold text-base"
        >
          +
        </button>
        <button
          onClick={() => mapRef.current?.getView().animate({ zoom: (mapRef.current.getView().getZoom() ?? 5) - 1, duration: 200 })}
          title="Zoom Out"
          className="w-8 h-8 hover:bg-blue-50 text-slate-700 hover:text-blue-600 font-bold text-base"
        >
          &minus;
        </button>
        <button
          onClick={() => window.dispatchEvent(new CustomEvent('tdahub:zoom-extent', { detail: {} }))}
          title="Full Extent (Semua Layer Aktif)"
          className="w-8 h-8 hover:bg-blue-50 text-slate-700 hover:text-blue-600 flex items-center justify-center text-xs font-bold"
        >
          ⌂
        </button>
      </div>

      {/* Status Bar Bawah Terintegrasi */}
      <div className="absolute bottom-0 inset-x-0 h-7 bg-white/95 backdrop-blur-xs border-t border-slate-300 px-3 flex items-center justify-between text-[11px] text-slate-600 z-20">
        <div className="flex items-center gap-3 font-mono">
          <span>
            <span className="text-slate-400">Zoom:</span>{' '}
            <strong className="text-slate-800">{zoomLevel}</strong>
          </span>
          <span className="text-slate-300">|</span>
          <span>{cursorText ? cursorText.lonLat : 'Arahkan kursor ke peta'}</span>
          {cursorText?.projected && (
            <>
              <span className="text-slate-300 hidden md:inline">|</span>
              <span className="text-blue-700 font-semibold hidden md:inline">
                {cursorText.projected}
              </span>
            </>
          )}
        </div>
        <div className="font-mono text-[10px] font-semibold text-slate-700">
          Data Frame: {dataFrame.name} ({dataFrame.crs})
        </div>
      </div>
    </div>
  );
};
