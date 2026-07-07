const FIELD_BY_NAME: Readonly<Record<string, string>> = {
  'approvedAtEpochMs': 'approvedAtEpochMs',
  'occurredAtEpochMs': 'occurredAtEpochMs',
  'rejectedAtEpochMs': 'rejectedAtEpochMs'
};

export class CanonicalDateField {
  static readonly primary = 'occurredAtEpochMs';

  static resolve(property: string | null | undefined): string | null {
    if (property === null || property === undefined) {
      return null;
    }
    return FIELD_BY_NAME[property] ?? null;
  }
}
