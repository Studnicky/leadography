/**
 * Glossary — plain-language definitions for domain terms.
 *
 * Case-insensitive lookup. Keys are normalized to lowercase internally.
 * Intended for use by TermHint and any surface that needs human-readable
 * explanations of technical or domain-specific vocabulary.
 *
 * @module
 */

const GLOSSARY_MAP: ReadonlyMap<string, string> = new Map<string, string>([
  ['approvedleadrate',  'Fraction of submitted leads that are accepted by the buyer, net of rejections.'],
  ['coref',             'Co-reference resolution — identifying that two records refer to the same real-world lead.'],
  ['cpa',               'Cost Per Acquisition — total spend divided by conversions.'],
  ['cpl',               'Cost Per Lead — amount spent to acquire one lead.'],
  ['cv',                'Coefficient of Variation — standard deviation divided by the mean; compares variability across different scales.'],
  ['daypart',           'Time-of-day segment (morning, afternoon, evening, night) used to slice performance data.'],
  ['drilldown',         'An interactive breakdown that filters the dataset by a specific dimension to reveal sub-segment performance.'],
  ['geohash',           'A short alphanumeric code representing a geographic bounding box; higher precision = smaller area.'],
  ['holdout',           'A portion of traffic deliberately excluded from an experiment to serve as a clean control group.'],
  ['kalman',            'Kalman filter — a recursive estimator that blends a prior prediction with a noisy observation to track a signal over time.'],
  ['margin',            'Revenue minus cost, expressed as a percentage of revenue; measures profitability.'],
  ['pocket',            'A geographic cell (H3 hexagon) combined with source and day-part that groups similar leads for scoring.'],
  ['poison',            'Tier: consistently unprofitable segment — cut spend or suppress entirely.'],
  ['postback',          'A server-to-server notification sent by an affiliate network when a conversion is confirmed.'],
  ['reify',             'To materialize a relationship as a named node in the graph, enabling metadata (e.g. confidence) to be attached to the edge itself.'],
  ['revenueperlead',    'Average revenue earned for each accepted lead (synonymous with RPL).'],
  ['roas',              'Return On Ad Spend — revenue divided by ad spend; >1 means profitable.'],
  ['rpl',               'Revenue Per Lead — average revenue earned per accepted lead.'],
  ['scale',             'Tier: consistently profitable segment — increase spend here.'],
  ['sigma',             'Standard deviation — a measure of spread or variability in a dataset.'],
  ['spend',             'Total advertising dollars paid out in a period.'],
  ['tier',              'A scoring label assigned to a pocket: scale, watchlist, uncertain, or poison.'],
  ['uncertain',         'Tier: insufficient data to classify — collect more impressions before acting.'],
  ['watchlist',         'Tier: borderline segment with mixed signals — monitor closely before committing budget.'],
  ['z-score',           'A standard score measuring how many standard deviations an observed value is from the population mean. Pockets are flagged when a metric deviates by 2.5 or more standard deviations from the session cohort.']
]);

/**
 * Domain object for plain-language term definitions.
 * All lookups are case-insensitive.
 */
export class Glossary {
  /** Return the definition for a term, or undefined if no entry exists. */
  static define(term: string): string | undefined {
    const result = GLOSSARY_MAP.get(term.toLowerCase());
    return result;
  }

  /** Return true if the glossary contains an entry for the term. */
  static has(term: string): boolean {
    const result = GLOSSARY_MAP.has(term.toLowerCase());
    return result;
  }
}
