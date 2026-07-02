// Local copy of the enum member list — must match Platform.ts's _PLATFORM.
const _PLATFORM = ['cake', 'everflow', 'google', 'highlevel', 'hubspot', 'klaviyo', 'mailchimp', 'meta', 'redtrack', 'taboola', 'tiktok', 'tune'] as const;

export const PlatformPrimitive = {
  '$id': 'urn:leadography:primitive:platform',
  'description': 'The traffic source or ad platform that produced the record.',
  'enum': _PLATFORM,
  'title': 'Platform',
  'type': 'string'
} as const;
