import type { MapLibreMap } from 'maplibre-gl';

// ── Operator dark palette ─────────────────────────────────────────────────────
// Applied once after map style loads. Overrides the MapLibre demotiles style
// (light by default) to a space/command-center aesthetic without any API key.

const LABEL_HALO = '#040810';
const LABEL_TEXT = '#2e4a68';
const LAND_FILL = '#0b1420';
const ROAD_LINE = '#131f30';
const SPACE_BG = '#04080f';
const WATER_FILL = '#060f1c';

export class DarkBasemapStyle {
  static apply(map: MapLibreMap): void {
    const layers = map.getStyle().layers ?? [];
    layers.forEach((layer) => {
      const id = layer.id;
      const type = layer.type;
      if (type === 'background') {
        map.setPaintProperty(id, 'background-color', SPACE_BG);
      } else if (type === 'fill') {
        const isWater = id.includes('water') || id.includes('ocean') || id.includes('lake') || id.includes('sea');
        map.setPaintProperty(id, 'fill-color', isWater ? WATER_FILL : LAND_FILL);
      } else if (type === 'line') {
        const isBorder = id.includes('admin') || id.includes('border') || id.includes('boundary');
        map.setPaintProperty(id, 'line-color', isBorder ? '#1b2f50' : ROAD_LINE);
        if (isBorder) {
          map.setPaintProperty(id, 'line-opacity', 0.6);
        }
      } else if (type === 'symbol') {
        map.setPaintProperty(id, 'text-color', LABEL_TEXT);
        map.setPaintProperty(id, 'text-halo-color', LABEL_HALO);
      }
    });
    // Space atmosphere — visible on globe projection; subtle on 2D mercator.
    map.setSky({
      'fog-color': '#060f1c',
      'fog-ground-blend': 0.85,
      'horizon-color': '#0a1828',
      'horizon-fog-blend': 0.5,
      'sky-color': '#030a14',
      'sky-horizon-blend': 0.4
    });
  }
}
