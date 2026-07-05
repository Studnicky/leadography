import type { Anomaly } from '../../alerts/Anomaly.js';

type SeverityEntryType = {
  readonly 'action': string;
  readonly 'badgeClassName': string;
  readonly 'label': string;
  readonly 'meaning': string;
  readonly 'role': string;
  readonly 'severity': Anomaly.Type['severity'];
};

const ORDER: readonly Anomaly.Type['severity'][] = ['critical', 'high', 'medium'];

const MAP: ReadonlyMap<Anomaly.Type['severity'], Omit<SeverityEntryType, 'severity'>> = new Map([
  ['critical', {
    'action': 'Investigate immediately',
    'badgeClassName': 'bg-[var(--severity-critical)]/20 text-[var(--severity-critical)] border-transparent',
    'label': 'Critical',
    'meaning': 'Extreme deviation from the current pocket population.',
    'role': 'severity-critical'
  }],
  ['high', {
    'action': 'Review before scaling',
    'badgeClassName': 'bg-[var(--severity-high)]/20 text-[var(--severity-high)] border-transparent',
    'label': 'High',
    'meaning': 'Strong deviation that can distort conclusions.',
    'role': 'severity-high'
  }],
  ['medium', {
    'action': 'Monitor trend',
    'badgeClassName': 'bg-[var(--severity-medium)]/20 text-[var(--severity-medium)] border-transparent',
    'label': 'Medium',
    'meaning': 'Meaningful deviation worth tracking.',
    'role': 'severity-medium'
  }]
]);

export class SeverityVocab {
  static all(): readonly SeverityEntryType[] {
    const result = ORDER.map((severity) => {
      const entry = MAP.get(severity);
      if (entry === undefined) { throw new Error(`SeverityVocab: unknown severity "${severity}"`); }
      return { ...entry, 'severity': severity };
    });
    return result;
  }

  static get(severity: Anomaly.Type['severity']): SeverityEntryType {
    const entry = MAP.get(severity);
    if (entry === undefined) { throw new Error(`SeverityVocab: unknown severity "${severity}"`); }
    return { ...entry, 'severity': severity };
  }
}
