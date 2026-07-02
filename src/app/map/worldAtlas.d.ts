// Types the bundled world-atlas TopoJSON as a Topology (overrides the generic
// resolveJsonModule inference) so it converts to GeoJSON without casts.
declare module 'world-atlas/countries-110m.json' {
  import type { Objects, Topology } from 'topojson-specification';

  // Objects's own `{}` properties default (not Topology's `Properties` /
  // GeoJsonProperties default) — matches @types/topojson-client's `mesh()`,
  // whose `GeometryObject` parameter has no generic argument of its own and
  // so resolves to that same `{}` default. Using Topology's wider default
  // here would type `topology.objects['countries']` as
  // `GeometryObject<GeoJsonProperties>`, which `mesh()` rejects (its
  // `properties` field allows `null`, `{}`'s does not).
  const topology: Topology<Objects>;
  export default topology;
}
