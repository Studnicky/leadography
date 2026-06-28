// Types the bundled world-atlas TopoJSON as a Topology (overrides the generic
// resolveJsonModule inference) so it converts to GeoJSON without casts.
declare module 'world-atlas/countries-110m.json' {
  import type { Topology } from 'topojson-specification';

  const topology: Topology;
  export default topology;
}
