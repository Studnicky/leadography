/**
 * presets — the 8 built-in insight-query presets.
 *
 * Each preset targets a single record type (tractable, high-value) or two
 * types joined by `campaignId` via SPARQL 1.1 subqueries (noted inline).
 * SPARQL templates use `{{paramName}}` placeholders filled at runtime.
 * All IRI literals come from LeadographyIris — no `urn:` strings are
 * hardcoded in the query templates.
 *
 * @module
 */

import type { PresetType } from './PresetType.js';

import { LeadographyIris } from '../ontology/LeadographyIris.js';

const G = LeadographyIris.dataGraph;
const rk = LeadographyIris.recordTypePred;
const sub = LeadographyIris.subidPred;
const status = LeadographyIris.statusPred;
const camp = LeadographyIris.campaignIdPred;
const plat = LeadographyIris.platformPred;
const ctry = LeadographyIris.countryPred;
const rev = LeadographyIris.revenuePred;
const rc = LeadographyIris.reportedConversionsPred;
const sp = LeadographyIris.spendPred;
const unsub = LeadographyIris.unsubscribePred;
const comp = LeadographyIris.complaintPred;
const dupFlag = LeadographyIris.duplicateFlagPred;
const emailV = LeadographyIris.emailValidPred;
const phoneV = LeadographyIris.phoneValidPred;

// ── Preset 1: cheap-but-rotten sources ───────────────────────────────────────
// postback_fact only — group by subid, count total vs rejected.

const SPARQL_ROTTEN_PUBLISHERS = `
SELECT ?subid ?total ?rejected
WHERE {
  {
    SELECT ?subid (COUNT(?rec) AS ?total) WHERE {
      GRAPH <${G}> {
        ?rec <${rk}> "postback_fact" .
        ?rec <${sub}> ?subid .
      }
    } GROUP BY ?subid HAVING (COUNT(?rec) >= {{minVolume}})
  }
  {
    SELECT ?subid (COUNT(?rej) AS ?rejected) WHERE {
      GRAPH <${G}> {
        ?rej <${rk}> "postback_fact" .
        ?rej <${sub}> ?subid .
        ?rej <${status}> "rejected" .
      }
    } GROUP BY ?subid
  }
}
ORDER BY DESC(?rejected)
LIMIT 20
`.trim();

// ── Preset 2: geo value pockets ───────────────────────────────────────────────
// postback_fact — approved records by country, COUNT and SUM revenue.
// region and localHour are enrichment-derived and not projected into graph quads;
// country IS in the graph for all adapters that provide it (e.g. Redtrack).

const SPARQL_GEO_DAYPART = `
SELECT ?country (COUNT(?rec) AS ?approvedCount) (SUM(?r) AS ?totalRevenue)
WHERE {
  GRAPH <${G}> {
    ?rec <${rk}> "postback_fact" .
    ?rec <${status}> "approved" .
    ?rec <${ctry}> ?country .
    ?rec <${rev}> ?r .
  }
}
GROUP BY ?country
ORDER BY DESC(SUM(?r))
LIMIT 20
`.trim();

// ── Preset 3: platform-metrics-lie campaigns ─────────────────────────────────
// Cross-type: spend_fact (reportedConversions) LEFT-JOINED to postback_fact
// (approved count) by campaignId — two types in a single SPARQL 1.1 query
// via subqueries. OPTIONAL ensures campaigns with zero approved postbacks
// still surface (the riskiest case).

const SPARQL_LYING_CAMPAIGNS = `
SELECT ?campaignId ?totalReported (COALESCE(?approvedPb, 0) AS ?approvedPostbacks)
WHERE {
  {
    SELECT ?campaignId (SUM(?r) AS ?totalReported) WHERE {
      GRAPH <${G}> {
        ?spend <${rk}> "spend_fact" .
        ?spend <${camp}> ?campaignId .
        ?spend <${rc}> ?r .
      }
    } GROUP BY ?campaignId
  }
  OPTIONAL {
    SELECT ?campaignId (COUNT(?pb) AS ?approvedPb) WHERE {
      GRAPH <${G}> {
        ?pb <${rk}> "postback_fact" .
        ?pb <${camp}> ?campaignId .
        ?pb <${status}> "approved" .
      }
    } GROUP BY ?campaignId
  }
}
ORDER BY DESC(?totalReported)
LIMIT 20
`.trim();

// ── Preset 4: top poison vs top scale pockets ─────────────────────────────────
// postback_fact — approved, rejected, total, revenue by campaign. Uses
// OPTIONAL subqueries so campaigns with no approved/rejected rows still appear.

const SPARQL_POISON_VS_SCALE = `
SELECT ?campaignId ?total
  (COALESCE(?appCount, 0) AS ?approved)
  (COALESCE(?rejCount, 0) AS ?rejected)
  (COALESCE(?revSum, 0) AS ?totalRevenue)
WHERE {
  {
    SELECT ?campaignId (COUNT(?rec) AS ?total) WHERE {
      GRAPH <${G}> {
        ?rec <${rk}> "postback_fact" .
        ?rec <${camp}> ?campaignId .
      }
    } GROUP BY ?campaignId
  }
  OPTIONAL {
    SELECT ?campaignId (COUNT(?app) AS ?appCount) WHERE {
      GRAPH <${G}> {
        ?app <${rk}> "postback_fact" .
        ?app <${camp}> ?campaignId .
        ?app <${status}> "approved" .
      }
    } GROUP BY ?campaignId
  }
  OPTIONAL {
    SELECT ?campaignId (COUNT(?rej) AS ?rejCount) WHERE {
      GRAPH <${G}> {
        ?rej <${rk}> "postback_fact" .
        ?rej <${camp}> ?campaignId .
        ?rej <${status}> "rejected" .
      }
    } GROUP BY ?campaignId
  }
  OPTIONAL {
    SELECT ?campaignId (SUM(?r) AS ?revSum) WHERE {
      GRAPH <${G}> {
        ?pr <${rk}> "postback_fact" .
        ?pr <${camp}> ?campaignId .
        ?pr <${rev}> ?r .
      }
    } GROUP BY ?campaignId
  }
}
ORDER BY DESC(COALESCE(?revSum, 0))
LIMIT 20
`.trim();

// ── Preset 5: unsubscribe / complaint hotspots ────────────────────────────────
// quality_fact — total records by country; OPTIONAL subqueries count
// unsubscribe = true and complaint = true records separately.
// quality_fact adapters (Mailchimp, Klaviyo, HubSpot, HighLevel) all set
// subid: null, so country is the finest-grain key available.

const SPARQL_COMPLAINT_HOTSPOTS = `
SELECT ?country ?total
  (COALESCE(?unsubCount, 0) AS ?unsubscribeCount)
  (COALESCE(?compCount, 0) AS ?complaintCount)
WHERE {
  {
    SELECT ?country (COUNT(?rec) AS ?total) WHERE {
      GRAPH <${G}> {
        ?rec <${rk}> "quality_fact" .
        ?rec <${ctry}> ?country .
      }
    } GROUP BY ?country
  }
  OPTIONAL {
    SELECT ?country (COUNT(?ur) AS ?unsubCount) WHERE {
      GRAPH <${G}> {
        ?ur <${rk}> "quality_fact" .
        ?ur <${ctry}> ?country .
        ?ur <${unsub}> true .
      }
    } GROUP BY ?country
  }
  OPTIONAL {
    SELECT ?country (COUNT(?cr) AS ?compCount) WHERE {
      GRAPH <${G}> {
        ?cr <${rk}> "quality_fact" .
        ?cr <${ctry}> ?country .
        ?cr <${comp}> true .
      }
    } GROUP BY ?country
  }
}
ORDER BY DESC(?total)
LIMIT 20
`.trim();

// ── Preset 6: duplicate / invalid lead rate by platform ───────────────────────
// lead_fact — total, duplicate count, emailValid/phoneValid counts per platform.
// lead_fact adapters (HubSpot, HighLevel) set campaignId: null and subid: null,
// so platform is the finest-grain key that is always present in the graph.

const SPARQL_LEAD_QUALITY = `
SELECT ?platform ?total
  (COALESCE(?dupCount, 0) AS ?duplicates)
  (COALESCE(?evCount, 0) AS ?emailValid)
  (COALESCE(?pvCount, 0) AS ?phoneValid)
WHERE {
  {
    SELECT ?platform (COUNT(?rec) AS ?total) WHERE {
      GRAPH <${G}> {
        ?rec <${rk}> "lead_fact" .
        ?rec <${plat}> ?platform .
      }
    } GROUP BY ?platform
  }
  OPTIONAL {
    SELECT ?platform (COUNT(?dup) AS ?dupCount) WHERE {
      GRAPH <${G}> {
        ?dup <${rk}> "lead_fact" .
        ?dup <${plat}> ?platform .
        ?dup <${dupFlag}> true .
      }
    } GROUP BY ?platform
  }
  OPTIONAL {
    SELECT ?platform (COUNT(?ev) AS ?evCount) WHERE {
      GRAPH <${G}> {
        ?ev <${rk}> "lead_fact" .
        ?ev <${plat}> ?platform .
        ?ev <${emailV}> true .
      }
    } GROUP BY ?platform
  }
  OPTIONAL {
    SELECT ?platform (COUNT(?pv) AS ?pvCount) WHERE {
      GRAPH <${G}> {
        ?pv <${rk}> "lead_fact" .
        ?pv <${plat}> ?platform .
        ?pv <${phoneV}> true .
      }
    } GROUP BY ?platform
  }
}
ORDER BY DESC(?dupCount)
LIMIT 20
`.trim();

// ── Preset 7: spend with no downstream postback ───────────────────────────────
// Cross-type: spend_fact total by campaignId, LEFT-JOINED to postback_fact
// count (any status). Campaigns with low or zero postback coverage have
// an attribution gap. SPARQL 1.1 OPTIONAL subquery handles the left-join.

const SPARQL_SPEND_NO_POSTBACK = `
SELECT ?campaignId ?totalSpend (COALESCE(?pbCount, 0) AS ?postbackCount)
WHERE {
  {
    SELECT ?campaignId (SUM(?s) AS ?totalSpend) WHERE {
      GRAPH <${G}> {
        ?spend <${rk}> "spend_fact" .
        ?spend <${camp}> ?campaignId .
        ?spend <${sp}> ?s .
      }
    } GROUP BY ?campaignId
  }
  OPTIONAL {
    SELECT ?campaignId (COUNT(?pb) AS ?pbCount) WHERE {
      GRAPH <${G}> {
        ?pb <${rk}> "postback_fact" .
        ?pb <${camp}> ?campaignId .
      }
    } GROUP BY ?campaignId
  }
}
ORDER BY ASC(COALESCE(?pbCount, 0)) DESC(?totalSpend)
LIMIT 20
`.trim();

// ── Preset 8: approval rate by platform ──────────────────────────────────────
// postback_fact — total and approved count grouped by platform. Two subqueries
// joined on ?platform; campaigns with no approvals appear via OPTIONAL.

const SPARQL_APPROVAL_BY_PLATFORM = `
SELECT ?platform ?total (COALESCE(?appCount, 0) AS ?approved)
WHERE {
  {
    SELECT ?platform (COUNT(?rec) AS ?total) WHERE {
      GRAPH <${G}> {
        ?rec <${rk}> "postback_fact" .
        ?rec <${plat}> ?platform .
      }
    } GROUP BY ?platform
  }
  OPTIONAL {
    SELECT ?platform (COUNT(?app) AS ?appCount) WHERE {
      GRAPH <${G}> {
        ?app <${rk}> "postback_fact" .
        ?app <${plat}> ?platform .
        ?app <${status}> "approved" .
      }
    } GROUP BY ?platform
  }
}
ORDER BY DESC(COALESCE(?appCount, 0))
LIMIT 20
`.trim();

// ── Preset 9: cross-surface activity by platform (UNION) ─────────────────────
// Unifies click_fact, lead_fact, and postback_fact record counts per platform
// into one ranked table via SPARQL UNION, with a ?surface discriminator column
// so the caller can distinguish the three surfaces in a single result set.
// No aggregation library constructs beyond basic GROUP BY + COUNT are needed;
// UNION replaces three separate queries with one.

const SPARQL_CROSS_SURFACE_ACTIVITY = `
SELECT ?surface ?platform (COUNT(?rec) AS ?count)
WHERE {
  {
    GRAPH <${G}> {
      ?rec <${rk}> "click_fact" .
      ?rec <${plat}> ?platform .
    }
    BIND("click" AS ?surface)
  }
  UNION
  {
    GRAPH <${G}> {
      ?rec <${rk}> "lead_fact" .
      ?rec <${plat}> ?platform .
    }
    BIND("lead" AS ?surface)
  }
  UNION
  {
    GRAPH <${G}> {
      ?rec <${rk}> "postback_fact" .
      ?rec <${plat}> ?platform .
    }
    BIND("postback" AS ?surface)
  }
}
GROUP BY ?surface ?platform
ORDER BY ?surface DESC(?count)
LIMIT 30
`.trim();

// ── Preset registry ───────────────────────────────────────────────────────────

export const PRESETS: PresetType[] = [
  {
    'columns': ['subid', 'total', 'rejected'],
    'description': 'Publishers (sub-IDs) sending high volume but mostly rejected conversions — worst rejection rate first.',
    'id': 'rotten-publishers',
    'label': 'Cheap but Rotten Sources',
    'params': [{ 'default': 5, 'label': 'Minimum postback volume', 'name': 'minVolume' }],
    'sparql': SPARQL_ROTTEN_PUBLISHERS
  },
  {
    'columns': ['country', 'approvedCount', 'totalRevenue'],
    'description': 'Countries with the highest approved conversion revenue — identifies geo pockets worth scaling.',
    'id': 'geo-daypart-pockets',
    'label': 'Geo Value Pockets',
    'params': [],
    'sparql': SPARQL_GEO_DAYPART
  },
  {
    'columns': ['campaignId', 'totalReported', 'approvedPostbacks'],
    'description': 'Campaigns where the ad platform reports many conversions but the affiliate network approved very few — ordered by reporting gap.',
    'id': 'lying-campaigns',
    'label': 'Platform Metrics Lie — Campaign Audit',
    'params': [],
    'sparql': SPARQL_LYING_CAMPAIGNS
  },
  {
    'columns': ['campaignId', 'total', 'approved', 'rejected', 'totalRevenue'],
    'description': 'Campaign-level breakdown of approved vs rejected postbacks and total revenue — identify which campaigns scale cleanly vs poison your funnel.',
    'id': 'poison-vs-scale',
    'label': 'Top Poison vs Top Scale Pockets',
    'params': [],
    'sparql': SPARQL_POISON_VS_SCALE
  },
  {
    'columns': ['country', 'total', 'unsubscribeCount', 'complaintCount'],
    'description': 'Countries with the most suppression signals (unsubscribes and complaints) from quality records.',
    'id': 'complaint-hotspots',
    'label': 'Unsubscribe / Complaint Hotspots',
    'params': [],
    'sparql': SPARQL_COMPLAINT_HOTSPOTS
  },
  {
    'columns': ['platform', 'total', 'duplicates', 'emailValid', 'phoneValid'],
    'description': 'Lead quality breakdown per platform: total leads, duplicates flagged, and contacts with valid email / phone.',
    'id': 'lead-quality-by-campaign',
    'label': 'Duplicate / Invalid Lead Rate by Platform',
    'params': [],
    'sparql': SPARQL_LEAD_QUALITY
  },
  {
    'columns': ['campaignId', 'totalSpend', 'postbackCount'],
    'description': 'Campaigns with ad spend but low or zero downstream postback coverage — likely attribution leaks.',
    'id': 'spend-without-postback',
    'label': 'Spend with No Downstream Postback',
    'params': [],
    'sparql': SPARQL_SPEND_NO_POSTBACK
  },
  {
    'columns': ['platform', 'total', 'approved'],
    'description': 'Total and approved postback counts grouped by traffic platform — overall downstream approval rate per source.',
    'id': 'approval-by-platform',
    'label': 'Approval Rate by Platform',
    'params': [],
    'sparql': SPARQL_APPROVAL_BY_PLATFORM
  },
  {
    'columns': ['surface', 'platform', 'count'],
    'description': 'Record counts from click, lead, and postback surfaces combined into one ranked table per platform — surfaces appear as rows with a discriminator column so volume can be compared across the full funnel.',
    'id': 'cross-surface-activity',
    'label': 'Cross-Surface Activity by Platform',
    'params': [],
    'sparql': SPARQL_CROSS_SURFACE_ACTIVITY
  }
];
