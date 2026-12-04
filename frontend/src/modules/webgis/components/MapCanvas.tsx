import React, { useEffect, useRef, useState } from 'react';
import OlMap from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import WebGLTileLayer from 'ol/layer/WebGLTile';
import OSM from 'ol/source/OSM';
import XYZ from 'ol/source/XYZ';
import VectorSource from 'ol/source/Vector';
import GeoTIFF from 'ol/source/GeoTIFF';
import GeoJSON from 'ol/format/GeoJSON';
import Draw from 'ol/interaction/Draw';
import Modify from 'ol/interaction/Modify';
import Select from 'ol/interaction/Select';
import Snap from 'ol/interaction/Snap';
import DragBox from 'ol/interaction/DragBox';
import { click, altKeyOnly } from 'ol/events/condition';
import MultiPolygon from 'ol/geom/MultiPolygon';
import { getArea, getLength } from 'ol/sphere';
import { Fill, Stroke, Circle as CircleStyle, Style, Text } from 'ol/style';
import { transformExtent } from 'ol/proj';
import { ScaleLine, defaults as defaultControls } from 'ol/control';
import type BaseLayer from 'ol/layer/Base';
import type { FeatureLike } from 'ol/Feature';

import { useGisStore } from '../store/useGisStore';
import { formatCursor, type CursorText } from '../utils/crsProj4';
import { geoApi } from '../../../api/geoApi';

import { COLOR_RAMPS } from '../utils/colorRamps';
import type {
  Bbox,
  GeoJsonGeometry,
  GisLayer,
  RasterCogLayer,
  VectorImportLayer,
} from '../types/gis.types';

function resolveFeatureFillColor(layer: VectorImportLayer, feature: FeatureLike): string {
  const st = layer.style;
  const mode = st.mode ?? 'single';

  if (mode === 'categorized' && st.field && st.categories?.length) {
    const raw = feature.get(st.field);
    const key = raw === null || raw === undefined || raw === '' ? '(Kosong)' : String(raw);
    const match = st.categories.find((c) => c.value === key);
    if (match) return match.color;
  } else if (mode === 'graduated' && st.field && st.graduated?.breaks?.length) {
    const val = Number(feature.get(st.field));
    if (Number.isFinite(val)) {
      const match = st.graduated.breaks.find((b) => val >= b.min && val <= b.max);
      if (match) return match.color;
    }
  }
  return st.color;
}

function buildVectorStyle(layer: VectorImportLayer) {
  const {
    fillOpacity,
    strokeWidth,
    pointRadius,
    showLabels,
    labelField,
    noFill,
    noOutline,
    outlineColor,
  } = layer.style;
  const hexAlpha = Math.round(fillOpacity * 255)
    .toString(16)
    .padStart(2, '0');

  return (feature: FeatureLike) => {
    const fillHex = resolveFeatureFillColor(layer, feature);
    const strokeHex = outlineColor ?? fillHex;
    const labelVal =
      showLabels && labelField ? String(feature.get(labelField) ?? '') : '';

    return new Style({
      stroke:
        noOutline || strokeWidth <= 0
          ? undefined
          : new Stroke({ color: strokeHex, width: strokeWidth }),
      fill: noFill ? undefined : new Fill({ color: `${fillHex}${hexAlpha}` }),
      image: new CircleStyle({
        radius: pointRadius,
        fill: noFill ? undefined : new Fill({ color: fillHex }),
        stroke: noOutline ? undefined : new Stroke({ color: '#ffffff', width: 1.5 }),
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

function buildRasterWebGLStyle(layer: RasterCogLayer) {
  if (layer.jenis === 'dsm') {
    const ramp = COLOR_RAMPS[layer.style.palette] ?? COLOR_RAMPS.terrain;
    const minV = layer.style.minVal;
    const maxV = layer.style.maxVal > minV ? layer.style.maxVal : minV + 1;
    const stops = ramp.stops;
    const interpArgs: unknown[] = ['interpolate', ['linear'], ['band', 1]];
    stops.forEach((hex, idx) => {
      const val = minV + (idx / (stops.length - 1)) * (maxV - minV);
      interpArgs.push(val, hex);
    });
    return {
      color: [
        'case',
        ['==', ['band', 2], 0],
        [0, 0, 0, 0],
        interpArgs,
      ],
    };
  }

  // Ortho / Multispektral: kombinasi band R, G, B pilihan user
  const { r, g, b } = layer.style.bands;
  const maxBand = Math.max(1, layer.metadata?.jumlah_band ?? 3);
  const safeR = Math.min(r, maxBand);
  const safeG = Math.min(g, maxBand);
  const safeB = Math.min(b, maxBand);

  return {
    color: [
      'array',
      ['/', ['band', safeR], 255],
      ['/', ['band', safeG], 255],
      ['/', ['band', safeB], 255],
      1,
    ],
  };
}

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

const measureStyle = new Style({
  stroke: new Stroke({ color: '#d97706', width: 2.5, lineDash: [6, 4] }),
  fill: new Fill({ color: 'rgba(245, 158, 11, 0.2)' }),
  image: new CircleStyle({
    radius: 5,
    fill: new Fill({ color: '#d97706' }),
    stroke: new Stroke({ color: '#ffffff', width: 1.5 }),
  }),
});

type AreaUnit = 'ha' | 'm2' | 'km2';
type DistUnit = 'm' | 'km';

export const MapCanvas: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<OlMap | null>(null);
  const basemapRef = useRef<TileLayer<OSM | XYZ> | null>(null);
  const measureSourceRef = useRef<VectorSource>(new VectorSource());
  const olLayersRef = useRef<globalThis.Map<string, BaseLayer>>(new globalThis.Map());
  const selectInteractionRef = useRef<Select | null>(null);

  const dataFrame = useGisStore((s) => s.dataFrame);
  const crsRevision = useGisStore((s) => s.crsRevision);
  const layers = useGisStore((s) => s.layers);
  const basemapVisible = useGisStore((s) => s.basemapVisible);
  const activeTool = useGisStore((s) => s.activeTool);
  const snapping = useGisStore((s) => s.snapping);
  const editor = useGisStore((s) => s.editor);
  const selection = useGisStore((s) => s.selection);
  const measure = useGisStore((s) => s.measure);

  const setActiveTool = useGisStore((s) => s.setActiveTool);
  const setSelection = useGisStore((s) => s.setSelection);
  const updateLayerGeojson = useGisStore((s) => s.updateLayerGeojson);
  const setRasterExtent = useGisStore((s) => s.setRasterExtent);
  const importFiles = useGisStore((s) => s.importFiles);
  const measureGeometry = useGisStore((s) => s.measureGeometry);
  const clearMeasurement = useGisStore((s) => s.clearMeasurement);
  const notify = useGisStore((s) => s.notify);

  const [cursorText, setCursorText] = useState<CursorText | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(5);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [basemapType, setBasemapType] = useState<'osm' | 'esri_street' | 'esri_sat'>('osm');

  // State Ruler yang terhubung dengan Data Frame CRS & Pilihan Unit
  const [measureMode, setMeasureMode] = useState<'Polygon' | 'LineString'>('Polygon');
  const [areaUnit, setAreaUnit] = useState<AreaUnit>('ha');
  const [distUnit, setDistUnit] = useState<DistUnit>('m');
  const [dfMeasureValue, setDfMeasureValue] = useState<number | null>(null);
  const [lastSketchedGeom4326, setLastSketchedGeom4326] = useState<GeoJsonGeometry | null>(null);

  // Hitung ulang nilai ukur berdasarkan CRS Data Frame aktif setiap kali CRS Data Frame berubah
  const recomputeInActiveDataFrame = (geom4326: GeoJsonGeometry | null) => {
    const map = mapRef.current;
    if (!map || !geom4326) {
      setDfMeasureValue(null);
      return;
    }
    const format = new GeoJSON();
    const activeProj = map.getView().getProjection();
    const activeCode = activeProj.getCode();
    const olGeom = format.readGeometry(geom4326, {
      dataProjection: 'EPSG:4326',
      featureProjection: activeProj,
    });
    if (!olGeom) return;

    const isProjectedMeters = useGisStore.getState().dataFrame.unit === 'm';
    if (olGeom.getType() === 'Polygon') {
      const m2 = isProjectedMeters
        ? (olGeom as unknown as { getArea: () => number }).getArea()
        : getArea(olGeom, { projection: activeCode });
      setDfMeasureValue(m2);
    } else {
      const m = isProjectedMeters
        ? (olGeom as unknown as { getLength: () => number }).getLength()
        : getLength(olGeom, { projection: activeCode });
      setDfMeasureValue(m);
    }
  };

  // 1. Inisialisasi OpenLayers Map sekali (Default EPSG:4326 di wilayah Indonesia)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const osmLayer = new TileLayer({
      source: new OSM(),
      visible: basemapVisible,
      zIndex: 0,
    });
    basemapRef.current = osmLayer;

    const measureLayer = new VectorLayer({
      source: measureSourceRef.current,
      style: measureStyle,
      zIndex: 999,
    });

    const initialCenter =
      dataFrame.crs === 'EPSG:4326' ? [116.5, -2.2] : [12950000, -250000];

    const map = new OlMap({
      target: containerRef.current,
      layers: [osmLayer, measureLayer],
      view: new View({
        projection: dataFrame.crs,
        center: initialCenter,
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

  // 2. Sinkronisasi basemap & sumber tile
  useEffect(() => {
    if (!basemapRef.current) return;
    basemapRef.current.setVisible(basemapVisible);

    if (basemapType === 'osm') {
      basemapRef.current.setSource(new OSM());
    } else if (basemapType === 'esri_street') {
      basemapRef.current.setSource(
        new XYZ({
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
          attributions: '© Esri',
        }),
      );
    } else {
      basemapRef.current.setSource(
        new XYZ({
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          attributions: '© Esri World Imagery',
        }),
      );
    }
  }, [basemapVisible, basemapType]);

  // 3. Reaksi terhadap perubahan CRS Data Frame secara manual
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const oldView = map.getView();
    const oldProj = oldView.getProjection();
    const newProjCode = dataFrame.crs;

    if (oldProj.getCode() === newProjCode) return;

    const toNewProj = (b: number[]) => {
      try {
        const e = transformExtent(b, 'EPSG:4326', newProjCode);
        return e.every(Number.isFinite) ? e : null;
      } catch { return null; }
    };

    let data4326: number[] | null = null;
    for (const l of useGisStore.getState().layers) {
      const b = l.kind === 'vector-import' ? l.bbox4326 : l.extent4326;
      if (!b) continue;
      data4326 = data4326
        ? [Math.min(data4326[0], b[0]), Math.min(data4326[1], b[1]),
           Math.max(data4326[2], b[2]), Math.max(data4326[3], b[3])]
        : [...b];
    }
    const target = (data4326 && toNewProj(data4326)) ?? toNewProj([95, -11, 141, 6]);

    const newView = new View({
      projection: newProjCode,
      center: target ? [(target[0] + target[2]) / 2, (target[1] + target[3]) / 2] : [0, 0],
      zoom: 5,
    });
    map.setView(newView);
    map.updateSize();
    if (target) newView.fit(target, { size: map.getSize(), padding: [60, 60, 60, 60], maxZoom: 17 });

    newView.on('change:resolution', () => {
      const z = newView.getZoom();
      if (typeof z === 'number') setZoomLevel(Math.round(z));
    });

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
          olLyr?.set('loadedProj', newProjCode);
        }
      }
    });

    if (lastSketchedGeom4326) {
      measureSourceRef.current.clear();
      const feats = format.readFeature(
        { type: 'Feature', geometry: lastSketchedGeom4326, properties: {} },
        { dataProjection: 'EPSG:4326', featureProjection: newProjCode },
      );
      measureSourceRef.current.addFeatures(Array.isArray(feats) ? feats : [feats]);
      recomputeInActiveDataFrame(lastSketchedGeom4326);
    }
  }, [crsRevision, dataFrame.crs]);

  // 4. Sinkronisasi daftar layers (On-the-Fly ke CRS Data Frame aktif)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeIds = new Set(layers.map((l) => l.id));
    for (const [id, olLyr] of olLayersRef.current.entries()) {
      if (!activeIds.has(id)) {
        map.removeLayer(olLyr);
        olLayersRef.current.delete(id);
      }
    }

    const format = new GeoJSON();
    const currentProj = dataFrame.crs;

    layers.forEach((lyr: GisLayer, idx: number) => {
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
          vecLayer.set('loadedProj', currentProj);
          map.addLayer(vecLayer);
          olLayersRef.current.set(lyr.id, vecLayer);
          olLyr = vecLayer;

          const ext = vecSource.getExtent();
          if (ext && ext.every(Number.isFinite) && ext[0] < ext[2]) {
            requestAnimationFrame(() =>
              window.dispatchEvent(new CustomEvent('tdahub:zoom-extent', { detail: { layerId: lyr.id } })),
            );
          }
        } else if (lyr.kind === 'raster-cog') {
          const cogSource = new GeoTIFF({
            sources: [{ url: geoApi.fileUrl(lyr.cogUrl) }],
            convertToRGB: false,
            normalize: false,
          });

          const cogLayer = new WebGLTileLayer({
            source: cogSource,
            style: buildRasterWebGLStyle(lyr) as Record<string, unknown>,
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
                currentProj,
              );
              if (targetExt.every(Number.isFinite)) {
                window.dispatchEvent(new CustomEvent('tdahub:zoom-extent', { detail: { layerId: lyr.id } }));
              }
            }
          });
        }
      } else {
        olLyr.setZIndex(zIndex);
        olLyr.setVisible(lyr.visible);
        olLyr.setOpacity(lyr.opacity);
        if (lyr.kind === 'raster-cog' && olLyr instanceof WebGLTileLayer) {
          olLyr.setStyle(buildRasterWebGLStyle(lyr) as Record<string, unknown>);
        }
        if (lyr.kind === 'vector-import' && olLyr instanceof VectorLayer) {
          olLyr.setStyle(buildVectorStyle(lyr));
          const src = olLyr.getSource();
          if (src) {
            const loadedProj = olLyr.get('loadedProj');
            if (
              loadedProj !== currentProj ||
              src.getFeatures().length !== lyr.geojson.features.length
            ) {
              src.clear();
              src.addFeatures(
                format.readFeatures(lyr.geojson, {
                  dataProjection: 'EPSG:4326',
                  featureProjection: currentProj,
                }),
              );
              olLyr.set('loadedProj', currentProj);
            }
          }
        }
      }
    });
  }, [layers, dataFrame.crs, setRasterExtent]);

  // 5. Event Zoom to Layer / Full Extent
  useEffect(() => {
    const fitSafe = (ext: number[]) => {
      const map = mapRef.current;
      if (!map || !ext || ext.length < 4 || !ext.every(Number.isFinite)) return;
      map.updateSize();
      const view = map.getView();
      const size = map.getSize();

      if (Math.abs(ext[2] - ext[0]) < 1e-7 && Math.abs(ext[3] - ext[1]) < 1e-7) {
        view.animate({ center: [ext[0], ext[1]], zoom: 16, duration: 400 });
        return;
      }

      view.fit(ext, { size, padding: [60, 60, 60, 60], maxZoom: 17, duration: 400 });
    };

    const handleZoomExtent = (e: Event) => {
      const map = mapRef.current;
      if (!map) return;
      const detail = (e as CustomEvent<{ layerId?: string; bbox4326?: Bbox | null }>).detail;
      const proj = map.getView().getProjection();

      if (detail?.layerId) {
        const olLyr = olLayersRef.current.get(detail.layerId);
        if (olLyr instanceof VectorLayer) {
          const src = olLyr.getSource();
          if (src && src.getFeatures().length > 0) {
            fitSafe(src.getExtent());
            return;
          }
        }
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

      let combined: number[] | null = null;
      for (const [id, olLyr] of olLayersRef.current.entries()) {
        if (!olLyr.getVisible()) continue;
        let ext: number[] | null = null;

        if (olLyr instanceof VectorLayer) {
          const src = olLyr.getSource();
          if (src && src.getFeatures().length > 0) ext = src.getExtent();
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

      if (combined) fitSafe(combined);
    };

    window.addEventListener('tdahub:zoom-extent', handleZoomExtent);
    return () => window.removeEventListener('tdahub:zoom-extent', handleZoomExtent);
  }, []);

  // 6. Alat Ukur (Ruler): Terhubung ke Data Frame CRS + Server Geodesik (G4)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || activeTool !== 'ruler') return;

    const draw = new Draw({
      source: measureSourceRef.current,
      type: measureMode,
      style: measureStyle,
    });

    draw.on('drawstart', () => {
      measureSourceRef.current.clear();
      setDfMeasureValue(null);
      setLastSketchedGeom4326(null);
    });

    draw.on('drawend', (evt) => {
      const geom = evt.feature.getGeometry();
      if (!geom) return;

      const format = new GeoJSON();
      const viewProj = map.getView().getProjection().getCode();
      const geomObj = format.writeGeometryObject(geom, {
        featureProjection: viewProj,
        dataProjection: 'EPSG:4326',
      }) as GeoJsonGeometry;

      setLastSketchedGeom4326(geomObj);
      recomputeInActiveDataFrame(geomObj);

      const label = measureMode === 'Polygon' ? 'Ukur Luas Area' : 'Ukur Jarak Garis';
      void measureGeometry(geomObj, label);
    });

    map.addInteraction(draw);

    const snapInteractions: Snap[] = [];
    if (snapping.enabled) {
      for (const olLyr of olLayersRef.current.values()) {
        if (olLyr instanceof VectorLayer && olLyr.getVisible()) {
          const src = olLyr.getSource();
          if (src) {
            const snap = new Snap({
              source: src,
              vertex: snapping.types.vertex || snapping.types.end || snapping.types.point,
              edge: snapping.types.edge,
            });
            map.addInteraction(snap);
            snapInteractions.push(snap);
          }
        }
      }
    }

    return () => {
      map.removeInteraction(draw);
      snapInteractions.forEach((s) => map.removeInteraction(s));
    };
  }, [activeTool, measureMode, snapping, layers, measureGeometry]);

  // 7. Selection (Select Rect / Poly) & Editor Tools
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const cleanupFns: (() => void)[] = [];
    const format = new GeoJSON();
    const viewProj = map.getView().getProjection().getCode();

    const highlightStyle = new Style({
      stroke: new Stroke({ color: '#06b6d4', width: 3.5 }),
      fill: new Fill({ color: 'rgba(34, 211, 238, 0.35)' }),
      image: new CircleStyle({
        radius: 6,
        fill: new Fill({ color: '#06b6d4' }),
        stroke: new Stroke({ color: '#ffffff', width: 2 }),
      }),
    });

    const syncSourceToStore = (layerId: string, src: VectorSource, label: string) => {
      const fc = format.writeFeaturesObject(src.getFeatures(), {
        featureProjection: viewProj,
        dataProjection: 'EPSG:4326',
      }) as unknown as import('../types/gis.types').GeoJsonFeatureCollection;
      updateLayerGeojson(layerId, fc, label);
    };

    const attachSnapToVisibleLayers = () => {
      if (!snapping.enabled) return;
      for (const olLyr of olLayersRef.current.values()) {
        if (olLyr instanceof VectorLayer && olLyr.getVisible()) {
          const src = olLyr.getSource();
          if (src) {
            const snap = new Snap({
              source: src,
              vertex: snapping.types.vertex || snapping.types.end || snapping.types.point,
              edge: snapping.types.edge,
            });
            map.addInteraction(snap);
            cleanupFns.push(() => map.removeInteraction(snap));
          }
        }
      }
    };

    // MODE A: EDITOR AKTIF
    if (editor.active && editor.target?.type === 'layer') {
      const targetLayerId = editor.target.layerId;
      const targetOlLyr = olLayersRef.current.get(targetLayerId);
      const targetSrc = targetOlLyr instanceof VectorLayer ? targetOlLyr.getSource() : null;

      if (targetSrc) {
        if (editor.tool === 'draw-polygon') {
          const drawPoly = new Draw({
            source: targetSrc,
            type: 'Polygon',
            style: highlightStyle,
          });
          drawPoly.on('drawend', (evt) => {
            evt.feature.setProperties({ id: `FEAT-${Date.now().toString().slice(-4)}` });
            setTimeout(() => syncSourceToStore(targetLayerId, targetSrc, 'Draw Polygon'), 0);
            notify('Poligon baru ditambahkan ke layer.', 'success');
          });
          map.addInteraction(drawPoly);
          cleanupFns.push(() => map.removeInteraction(drawPoly));
          attachSnapToVisibleLayers();
        } else if (
          editor.tool === 'edit-vertex' ||
          editor.tool === 'add-vertex' ||
          editor.tool === 'del-vertex' ||
          editor.tool === 'reshape'
        ) {
          const modify = new Modify({
            source: targetSrc,
            style: highlightStyle,
            deleteCondition:
              editor.tool === 'del-vertex'
                ? click
                : (evt) => altKeyOnly(evt) && click(evt),
          });
          modify.on('modifyend', () => {
            syncSourceToStore(targetLayerId, targetSrc, `Edit (${editor.tool})`);
            notify('Perubahan vertex disimpan ke layer.', 'info');
          });
          map.addInteraction(modify);
          cleanupFns.push(() => map.removeInteraction(modify));
          attachSnapToVisibleLayers();
        } else if (
          editor.tool === 'edit-select' ||
          editor.tool === 'explode' ||
          editor.tool === 'cut-polygon'
        ) {
          const selEdit = new Select({
            layers: targetOlLyr ? [targetOlLyr as VectorLayer<VectorSource>] : undefined,
            style: highlightStyle,
          });
          selEdit.on('select', (evt) => {
            const feat = evt.selected[0];
            if (!feat) return;

            if (editor.tool === 'explode') {
              const geom = feat.getGeometry();
              if (geom instanceof MultiPolygon) {
                const polys = geom.getPolygons();
                targetSrc.removeFeature(feat);
                polys.forEach((p, idx) => {
                  const clone = feat.clone();
                  clone.setGeometry(p);
                  clone.set('part', idx + 1);
                  targetSrc.addFeature(clone);
                });
                syncSourceToStore(targetLayerId, targetSrc, 'Explode MultiPolygon');
                notify(`MultiPolygon dipecah menjadi ${polys.length} bagian.`, 'success');
              } else {
                notify('Fitur ini sudah berupa poligon tunggal.', 'info');
              }
            } else if (editor.tool === 'cut-polygon') {
              notify(
                'Gunakan Reshape / Del Vertex atau hubungkan ke geoprocessing server untuk pemotongan kompleks.',
                'info',
              );
            }
          });
          map.addInteraction(selEdit);
          cleanupFns.push(() => map.removeInteraction(selEdit));
        }
      }
    }
    // MODE B: SELECTION BIASA
    else if (activeTool === 'select-rect' || activeTool === 'select-poly') {
      const selectClick = new Select({ style: highlightStyle });
      selectInteractionRef.current = selectClick;
      selectClick.on('select', () => {
        const refs = selectClick
          .getFeatures()
          .getArray()
          .map((f, i) => ({
            source: 'map-selection',
            featureId: (f.getId() as string | number) ?? i,
          }));
        setSelection(refs);
        if (refs.length > 0) notify(`${refs.length} fitur terpilih.`, 'success');
      });
      map.addInteraction(selectClick);
      cleanupFns.push(() => {
        map.removeInteraction(selectClick);
        selectInteractionRef.current = null;
      });

      if (activeTool === 'select-rect') {
        const dragBox = new DragBox({});
        dragBox.on('boxend', () => {
          const extent = dragBox.getGeometry().getExtent();
          const selected = selectClick.getFeatures();
          selected.clear();
          for (const olLyr of olLayersRef.current.values()) {
            if (olLyr instanceof VectorLayer && olLyr.getVisible()) {
              const src = olLyr.getSource() as VectorSource | null;
              src?.forEachFeatureIntersectingExtent(extent, (feat) => {
                selected.push(feat);
              });
            }
          }
          const count = selected.getLength();
          setSelection(
            selected.getArray().map((f, i) => ({
              source: 'box-selection',
              featureId: (f.getId() as string | number) ?? i,
            })),
          );
          if (count > 0) notify(`${count} fitur terpilih dengan kotak seleksi.`, 'success');
        });
        map.addInteraction(dragBox);
        cleanupFns.push(() => map.removeInteraction(dragBox));
      }
    }

    return () => {
      cleanupFns.forEach((fn) => fn());
    };
  }, [activeTool, editor, snapping, layers, setSelection, updateLayerGeojson, notify]);

  // 8. Sinkronkan Unselect (clearSelection di store -> hapus sorotan cyan di OpenLayers)
  useEffect(() => {
    if (selection.length === 0 && selectInteractionRef.current) {
      selectInteractionRef.current.getFeatures().clear();
    }
  }, [selection]);

  const handleResetRuler = () => {
    measureSourceRef.current.clear();
    setDfMeasureValue(null);
    setLastSketchedGeom4326(null);
    clearMeasurement();
  };

  const formatAreaValue = (m2: number, unit: AreaUnit) => {
    if (unit === 'ha')
      return `${(m2 / 10000).toLocaleString('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 4 })} ha`;
    if (unit === 'km2')
      return `${(m2 / 1_000_000).toLocaleString('id-ID', { minimumFractionDigits: 4, maximumFractionDigits: 5 })} km²`;
    return `${m2.toLocaleString('id-ID', { maximumFractionDigits: 2 })} m²`;
  };

  const formatDistValue = (m: number, unit: DistUnit) => {
    if (unit === 'km')
      return `${(m / 1000).toLocaleString('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 4 })} km`;
    return `${m.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
  };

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
      className={`relative flex-1 h-full bg-slate-200 overflow-hidden flex flex-col ${cursorClass}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={handleDrop}
    >
      {/* Header Tab Peta + Basemap Selector */}
      <div className="h-8 bg-slate-100 border-b border-slate-300 px-2 flex items-center justify-between z-10 shrink-0">
        <div className="flex items-center gap-1">
          <div className="px-3 py-1 bg-white border-t-2 border-t-blue-600 border-x border-slate-300 rounded-t-md text-xs font-semibold text-slate-800 flex items-center gap-2 -mb-[1px]">
            <svg
              className="w-3.5 h-3.5 text-blue-600"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
            </svg>
            <span>Peta Utama — {dataFrame.crs}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <span className="text-slate-500 hidden sm:inline">Basemap:</span>
          <select
            value={basemapType}
            onChange={(e) => setBasemapType(e.target.value as 'osm' | 'esri_street' | 'esri_sat')}
            className="bg-white border border-slate-300 rounded-md px-2 py-0.5 text-slate-700 font-medium focus:outline-none focus:border-blue-500"
          >
            <option value="osm">OpenStreetMap Standard</option>
            <option value="esri_street">Esri World Street Map</option>
            <option value="esri_sat">Esri World Imagery (Satelit)</option>
          </select>
        </div>
      </div>

      {/* Area Kanvas Peta */}
      <div className="relative flex-1 w-full">
        <div ref={containerRef} className="w-full h-full" />

        {/* FLOATING RULER CARD */}
        {(activeTool === 'ruler' || measure.result || measure.busy || dfMeasureValue !== null) && (
          <div className="absolute top-3 left-3 z-20 w-72 bg-white/95 backdrop-blur-xs border border-amber-300 rounded-xl shadow-xl p-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span className="font-bold text-slate-800">Pengukuran (Ruler)</span>
              </div>
              <button
                onClick={() => setActiveTool('pan')}
                title="Tutup Ruler"
                className="text-slate-400 hover:text-slate-700 text-sm font-bold px-1"
              >
                &times;
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded-lg flex-1">
                <button
                  type="button"
                  onClick={() => {
                    setMeasureMode('Polygon');
                    handleResetRuler();
                  }}
                  className={`py-1 rounded-md text-[11px] font-semibold transition ${
                    measureMode === 'Polygon'
                      ? 'bg-amber-500 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-white/60'
                  }`}
                >
                  Luas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMeasureMode('LineString');
                    handleResetRuler();
                  }}
                  className={`py-1 rounded-md text-[11px] font-semibold transition ${
                    measureMode === 'LineString'
                      ? 'bg-amber-500 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-white/60'
                  }`}
                >
                  Jarak
                </button>
              </div>

              {measureMode === 'Polygon' ? (
                <select
                  value={areaUnit}
                  onChange={(e) => setAreaUnit(e.target.value as AreaUnit)}
                  title="Pilih Satuan Luas"
                  className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-[11px] font-mono font-semibold text-slate-700"
                >
                  <option value="ha">Hektar (ha)</option>
                  <option value="m2">Meter² (m²)</option>
                  <option value="km2">Km² (km²)</option>
                </select>
              ) : (
                <select
                  value={distUnit}
                  onChange={(e) => setDistUnit(e.target.value as DistUnit)}
                  title="Pilih Satuan Jarak"
                  className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-[11px] font-mono font-semibold text-slate-700"
                >
                  <option value="m">Meter (m)</option>
                  <option value="km">Kilometer (km)</option>
                </select>
              )}
            </div>

            <p className="text-[11px] text-slate-500 leading-snug">
              Klik titik pada peta, lalu <strong>klik ganda</strong> di titik akhir.
            </p>

            <div className="bg-amber-50/85 border border-amber-200 rounded-lg p-2.5 space-y-1.5 font-mono text-xs">
              <div className="flex justify-between items-baseline">
                <span className="text-[10px] text-slate-600">CRS Aktif ({dataFrame.crs}):</span>
                <span className="font-bold text-slate-900">
                  {dfMeasureValue !== null
                    ? measureMode === 'Polygon'
                      ? formatAreaValue(dfMeasureValue, areaUnit)
                      : formatDistValue(dfMeasureValue, distUnit)
                    : measureMode === 'Polygon'
                      ? `0.000 ${areaUnit}`
                      : `0.00 ${distUnit}`}
                </span>
              </div>

              <div className="flex justify-between items-baseline border-t border-amber-200/70 pt-1">
                <span className="text-[10px] text-amber-800">Geodesik WGS84 (G4):</span>
                <span className="font-bold text-amber-700">
                  {measure.busy
                    ? 'Menghitung...'
                    : measure.result
                      ? measure.result.satuan === 'm2'
                        ? formatAreaValue(measure.result.nilai, areaUnit)
                        : formatDistValue(measure.result.nilai, distUnit)
                      : '-'}
                </span>
              </div>
            </div>

            {measure.error && (
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-[10px] text-rose-700">
                {measure.error}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleResetRuler}
                className="px-2.5 py-1 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 border border-slate-200 rounded-md text-[11px] font-medium transition"
              >
                Reset Garis
              </button>
            </div>
          </div>
        )}

        {/* FLOATING TOP-RIGHT CONTROLS: North Arrow + Zoom Controls */}
        <div className="absolute top-3 right-3 z-20 flex flex-col gap-2">
          <button
            onClick={() => {
              mapRef.current?.getView().animate({ rotation: 0, duration: 250 });
              notify('Orientasi peta sejajar Utara Geografis (0°)', 'info');
            }}
            title="Arah Utara (North Arrow)"
            className="w-9 h-9 bg-white/95 backdrop-blur-xs hover:bg-white border border-slate-300 rounded-xl shadow-md flex flex-col items-center justify-center text-slate-700 hover:text-blue-600 transition"
          >
            <span className="text-[8px] font-bold text-rose-600 leading-none">N</span>
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none">
              <polygon points="12 3 16 14 12 11 8 14" fill="#e11d48" />
              <polygon points="12 21 16 14 12 11 8 14" fill="#94a3b8" />
            </svg>
          </button>

          <div className="bg-white/95 backdrop-blur-xs border border-slate-300 rounded-xl shadow-md flex flex-col divide-y divide-slate-200 overflow-hidden">
            <button
              onClick={() =>
                mapRef.current
                  ?.getView()
                  .animate({ zoom: (mapRef.current.getView().getZoom() ?? 5) + 1, duration: 200 })
              }
              title="Zoom In (+)"
              className="w-9 h-9 hover:bg-blue-50 text-slate-700 hover:text-blue-600 flex items-center justify-center font-bold text-base transition"
            >
              +
            </button>
            <button
              onClick={() =>
                mapRef.current
                  ?.getView()
                  .animate({ zoom: (mapRef.current.getView().getZoom() ?? 5) - 1, duration: 200 })
              }
              title="Zoom Out (-)"
              className="w-9 h-9 hover:bg-blue-50 text-slate-700 hover:text-blue-600 flex items-center justify-center font-bold text-base transition"
            >
              &minus;
            </button>
            <button
              onClick={() =>
                window.dispatchEvent(new CustomEvent('tdahub:zoom-extent', { detail: {} }))
              }
              title="Full Extent (Semua Layer Aktif)"
              className="w-9 h-9 hover:bg-blue-50 text-slate-700 hover:text-blue-600 flex items-center justify-center transition"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              </svg>
            </button>
          </div>
        </div>

        {/* Drag-and-drop overlay */}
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
      </div>

      {/* STATUS BAR BAWAH */}
      <footer className="h-7 bg-white border-t border-slate-300 px-3 flex items-center justify-between text-[11px] text-slate-600 shrink-0 z-20">
        <div className="flex items-center gap-3 overflow-x-auto whitespace-nowrap font-mono">
          <div>
            <span className="text-slate-400">Zoom:</span>{' '}
            <strong className="text-slate-800">{zoomLevel}</strong>
          </div>
          <span className="text-slate-300">|</span>
          <div className="flex items-center gap-2">
            <span className="text-slate-800">
              {cursorText ? cursorText.lonLat : 'Arahkan kursor ke peta'}
            </span>
            {cursorText?.projected && (
              <>
                <span className="text-slate-400 hidden md:inline">•</span>
                <span className="text-slate-500 hidden md:inline">[{cursorText.projected}]</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 whitespace-nowrap">
          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[10px] font-medium">
            {dataFrame.name} ({dataFrame.crs})
          </span>
          <span
            className={`px-1.5 py-0.2 rounded border text-[10px] font-semibold ${
              snapping.enabled
                ? 'bg-blue-50 text-blue-700 border-blue-200'
                : 'bg-slate-100 text-slate-500 border-slate-200'
            }`}
          >
            Snap: {snapping.enabled ? 'ON' : 'OFF'}
          </span>
        </div>
      </footer>
    </div>
  );
};
