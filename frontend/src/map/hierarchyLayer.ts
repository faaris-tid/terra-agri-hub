import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import GeoJSON from 'ol/format/GeoJSON';
import { Style, Stroke, Fill, Text } from 'ol/style';
import Map from 'ol/Map';
import type { EstateItem } from '../types/agri';

export function createHierarchyVectorLayer() {
  const source = new VectorSource();

  const layer = new VectorLayer({
    source,
    zIndex: 20,
    style: (feature) => {
      const level = feature.get('level');
      const label = feature.get('label') || '';

      if (level === 'estate') {
        return new Style({
          stroke: new Stroke({ color: '#f59e0b', width: 3 }),
          fill: new Fill({ color: 'rgba(245, 158, 11, 0.05)' }),
        });
      }
      if (level === 'divisi') {
        return new Style({
          stroke: new Stroke({ color: '#38bdf8', width: 2, lineDash: [6, 4] }),
          fill: new Fill({ color: 'rgba(56, 189, 248, 0.08)' }),
        });
      }
      return new Style({
        stroke: new Stroke({ color: '#22c55e', width: 1.8 }),
        fill: new Fill({ color: 'rgba(34, 197, 94, 0.16)' }),
        text: new Text({
          text: label,
          font: 'bold 12px sans-serif',
          fill: new Fill({ color: '#ffffff' }),
          stroke: new Stroke({ color: '#0f172a', width: 3 }),
        }),
      });
    },
  });

  return { layer, source };
}

export function syncEstatesToMap(
  map: Map,
  source: VectorSource,
  estates: EstateItem[],
  selectedEstateId?: number
) {
  source.clear();
  const format = new GeoJSON();
  const viewProj = map.getView().getProjection();

  const filtered = selectedEstateId
    ? estates.filter((e) => e.id === selectedEstateId)
    : estates;

  filtered.forEach((est) => {
    if (est.geom_geojson) {
      const feat = format.readFeature(JSON.parse(est.geom_geojson), {
        dataProjection: 'EPSG:4326',
        featureProjection: viewProj,
      });
      feat.set('level', 'estate');
      feat.set('label', est.kode_estate);
      source.addFeature(feat);
    }

    est.divisi_list.forEach((div) => {
      if (div.geom_geojson) {
        const feat = format.readFeature(JSON.parse(div.geom_geojson), {
          dataProjection: 'EPSG:4326',
          featureProjection: viewProj,
        });
        feat.set('level', 'divisi');
        feat.set('label', div.kode_divisi);
        source.addFeature(feat);
      }

      div.blok_list.forEach((blok) => {
        if (blok.geom_geojson) {
          const feat = format.readFeature(JSON.parse(blok.geom_geojson), {
            dataProjection: 'EPSG:4326',
            featureProjection: viewProj,
          });
          feat.set('level', 'blok');
          feat.set('label', blok.kode_blok);
          source.addFeature(feat);
        }
      });
    });
  });

  if (source.getFeatures().length > 0) {
    const extent = source.getExtent();
    map.getView().fit(extent, { padding: [60, 60, 60, 60], duration: 500, maxZoom: 16 });
  }
}
