export const IriPrimitive = {
  '$id': 'urn:leadography:primitive:iri',
  'description': 'Absolute IRI (RFC 3987 / JSON Schema format: uri) — used for entity IRIs, named-graph IRIs, and dereferenceable identifier fields.',
  'format': 'uri',
  'title': 'IRI',
  'type': 'string'
} as const;
