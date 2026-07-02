export const LocalHourPrimitive = {
  '$id': 'urn:leadography:primitive:localHour',
  'description': 'Hour of the day in the record\'s local timezone, 0 (midnight) to 23.',
  'maximum': 23,
  'minimum': 0,
  'title': 'Local Hour',
  'type': 'integer'
} as const;
