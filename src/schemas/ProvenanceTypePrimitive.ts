// Local copy of the enum member list — must match ProvenanceType.ts's _PROVENANCE_TYPE.
const _PROVENANCE_TYPE = ['derived', 'inferred', 'provided'] as const;

export const ProvenanceTypePrimitive = {
  '$id': 'urn:leadography:primitive:provenanceType',
  'description': 'How a field value was established: directly provided by the source, computed from another provided field, or lower-fidelity inferred fill.',
  'enum': _PROVENANCE_TYPE,
  'title': 'Provenance Type',
  'type': 'string'
} as const;
