// Local copy of the enum member list — must match Device.ts's _DEVICE.
const _DEVICE = ['desktop', 'mobile', 'tablet', 'unknown'] as const;

export const DevicePrimitive = {
  '$id': 'urn:leadography:primitive:device',
  'description': 'Canonical device category for the user session.',
  'enum': _DEVICE,
  'title': 'Device',
  'type': 'string'
} as const;
