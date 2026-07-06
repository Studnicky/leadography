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
  ['cadence',           'Signal: rewards consistent, human-like click delivery patterns — bursty (bot-like) sources score low, steady delivery scores high.'],
  ['contamination',     'Signal: penalty subtracted for rejected records and detected click spikes — higher means more aggressive fraud penalization.'],
  ['contaminationradius', 'Graph/vector discovery of adjacent pockets likely affected by the same bad source, page, offer, daypart, or downstream rejection signature.'],
  ['coref',             'Co-reference resolution — identifying that two records refer to the same real-world lead.'],
  ['cpa',               'Cost Per Acquisition — total spend divided by conversions.'],
  ['cpl',               'Cost Per Lead — amount spent to acquire one lead.'],
  ['cv',                'Coefficient of Variation — standard deviation divided by the mean; compares variability across different scales.'],
  ['daypart',           'Time-of-day segment (morning, afternoon, evening, night) used to slice performance data.'],
  ['delayedvalue',      'Signal: penalty subtracted for slow approval latency relative to a 7-day reference window — fast approvals score better.'],
  ['drilldown',         'An interactive breakdown that filters the dataset by a specific dimension to reveal sub-segment performance.'],
  ['embed',             'To convert a record into a numeric vector so semantically similar records end up near each other, enabling similarity search.'],
  ['geohash',           'A short alphanumeric code representing a geographic bounding box; higher precision = smaller area.'],
  ['holdout',           'A portion of traffic deliberately excluded from an experiment to serve as a clean control group.'],
  ['kalman',            'Kalman filter — a recursive estimator that blends a prior prediction with a noisy observation to track a signal over time.'],
  ['llm',               'Large Language Model — the AI backend Myrm calls on to reason over your traffic data and answer questions in plain language.'],
  ['margin',            'Revenue minus cost, expressed as a percentage of revenue; measures profitability.'],
  ['monetization',      'Signal: rewards sources with strong return-on-ad-spend or stable cost-per-lead relative to baseline.'],
  ['platformtruth',     'Signal: measures agreement between platform-reported conversions and actual postback count — low values mean the platform over- or under-reports.'],
  ['pocket',            'A geographic cell (H3 hexagon) combined with source and day-part that groups similar leads for scoring.'],
  ['poison',            'Tier: consistently unprofitable segment — cut spend or suppress entirely.'],
  ['postback',          'A server-to-server notification sent by an affiliate network when a conversion is confirmed.'],
  ['profitaction',      'A budget recommendation derived from pocket spend, downstream value, quality drag, confidence, and missing signals.'],
  ['profitactions',     'Budget recommendations derived from pocket spend, downstream value, quality drag, confidence, and missing signals.'],
  ['profitimpact',      'Estimated dollar value of the recommended action for a pocket.'],
  ['reify',             'To materialize a relationship as a named node in the graph, enabling metadata (e.g. confidence) to be attached to the edge itself.'],
  ['revenueperlead',    'Average revenue earned for each accepted lead (synonymous with RPL).'],
  ['roas',              'Return On Ad Spend — revenue divided by ad spend; >1 means profitable.'],
  ['rpl',               'Revenue Per Lead — average revenue earned per accepted lead.'],
  ['scale',             'Tier: consistently profitable segment — increase spend here.'],
  ['sigma',             'Standard deviation — a measure of spread or variability in a dataset.'],
  ['sparql',            'A query language for graph data — Myrm sometimes composes one directly to answer a question the built-in presets can\'t.'],
  ['spend',             'Total advertising dollars paid out in a period.'],
  ['subid',             'Sub ID — a custom tracking parameter passed through an affiliate link to identify a specific traffic sub-source within a campaign.'],
  ['suppression',       'Signal: penalty subtracted for high unsubscribe and complaint rates — sources causing downstream engagement problems score lower.'],
  ['tier',              'A scoring label assigned to a pocket: scale, watchlist, uncertain, or poison.'],
  ['truthgap',          'Difference between platform-reported conversions and downstream postback truth; high values mean reported performance is not surviving into confirmed outcomes.'],
  ['uncertain',         'Tier: insufficient data to classify — collect more impressions before acting.'],
  ['validity',          'Signal: product of valid-contact-rate and approved-lead-rate — high when contacts are deliverable and approvals are strong.'],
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
