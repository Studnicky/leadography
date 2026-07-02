// Local copy of the enum member list — must match Status.ts's _STATUS.
const _STATUS = ['approved', 'disqualified', 'pending', 'qualified', 'rejected', 'unknown'] as const;

export const StatusPrimitive = {
  '$id': 'urn:leadography:primitive:status',
  'description': 'Canonical conversion or lead outcome status.',
  'enum': _STATUS,
  'title': 'Status',
  'type': 'string'
} as const;
