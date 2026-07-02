// Local copy of the enum member list — must match RecordType.ts's _RECORD_TYPE.
const _RECORD_TYPE = ['click_fact', 'lead_fact', 'postback_fact', 'quality_fact', 'spend_fact'] as const;

export const RecordTypePrimitive = {
  '$id': 'urn:leadography:primitive:recordType',
  'description': 'Canonical record type discriminator for the ingest pipeline.',
  'enum': _RECORD_TYPE,
  'title': 'Record Type',
  'type': 'string'
} as const;
