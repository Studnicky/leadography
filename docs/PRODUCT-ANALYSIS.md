# Leadography - Product and Market Analysis

## Goal fit

Leadography meets the contest's core product goals: it is a hosted, browser-first
operator tool for media buyers; it ingests realistic ad, postback, CRM, and ESP-style
exports; it normalizes those rows into a shared model; it scores traffic pockets with
deterministic evidence; it renders the result on a map; and Myrm explains and navigates
the operator through the same scoped report state.

The current build is strongest against the challenge criteria where the criteria ask
for problem selection and functional execution. The product is built for exactly the
paid traffic stack named in the challenge: Google, Meta, Taboola, TikTok, affiliate
postbacks, lead-gen funnels, and data optimization. It does not chase creative
generation or generic reporting. It answers the more valuable operator question:
where platform-reported performance disagrees with downstream truth.

The remaining gaps are productization gaps, not thesis gaps:

- Direct platform connectors are still future work. The app proves the workflow through
  CSV, JSON, and NDJSON exports.
- The browser worker architecture makes the static demo possible, but large ingest and
  graph/vector enrichment still run better on stronger hardware than a typical browser
  session.
- Per-signal evidence exists in worker-side scoring and evidence queries, but the main
  pocket wire format intentionally stays compact. Deeper score-component inspection is
  a next evidence-view layer.
- Multi-user persistence, scheduled imports, warehouse sync, and alerting are roadmap
  work for a server-backed product.

## Market map

Market references checked on July 5, 2026:

| Category | Examples | What they do well | Where Leadography differs |
| --- | --- | --- | --- |
| Attribution and measurement suites | [Rockerbox](https://www.rockerbox.com/), [Northbeam](https://www.northbeam.io/), [Triple Whale](https://www.triplewhale.com/), [HYROS](https://hyros.com/) | Multi-touch attribution, incrementality, MMM, ecommerce or revenue attribution, and executive reporting. | Leadography starts from messy operator exports and postback truth, then scores geo x local-time traffic pockets. It is less mature as a measurement suite, but more direct as a media-buyer investigation tool for poisoned or underfed traffic segments. |
| Marketing data hubs | [Funnel](https://funnel.io/), [Supermetrics](https://supermetrics.com/), [Improvado](https://improvado.io/), [Adverity](https://www.adverity.com/) | Hundreds of connectors, governed data pipelines, warehouse delivery, dashboards, and AI query layers over unified marketing data. | Leadography is not a connector hub. It uses the unified data to produce an opinionated traffic-quality map, deterministic scoring, graph lineage, drilldown, and Myrm-guided investigation without requiring warehouse prep. |
| Affiliate and performance trackers | [RedTrack](https://www.redtrack.io/), [Voluum](https://voluum.com/), [CAKE](https://getcake.com/) | Click/conversion tracking, server-side postbacks, affiliate campaign optimization, routing, and operational attribution. | Leadography consumes tracker-like evidence but is not primarily a tracker. It joins tracker output with ad-platform, CRM, ESP, geo, and local-time context to find pockets that look good upstream and fail downstream, or look expensive upstream and monetize downstream. |
| Geospatial BI and map tooling | [CARTO](https://carto.com/), [Tableau Maps](https://www.tableau.com/solutions/maps), [Kepler.gl](https://kepler.gl/) | Powerful spatial visualization, GIS workflows, large point clouds, trips, and spatial analytics. | Leadography uses map interaction as the operator surface, but the domain model is media-buying truth: source, campaign, device, offer, postback, CRM quality, local hour, tier, evidence, and drilldown all share one scoped report state. |
| Platform-native dashboards | Meta Ads, Google Ads, TikTok Ads, Taboola, affiliate-network dashboards | Fast operational reporting inside the buying platform. | They stop at their own event horizon. Leadography exists because platform CPL, reported conversions, postback approval, CRM quality, unsubscribes, and revenue often disagree. |

## What Leadography does better

- It is closer to the media buyer's Monday workflow than a generic BI or attribution
  platform: export the messy bundle, load it, find the bad pockets, explain the evidence,
  and decide what to cut, scale, or inspect.
- It treats geography and local time as first-class analytical dimensions, not as a
  dashboard decoration.
- It keeps deterministic scoring as the system of record. Myrm narrates and navigates;
  it does not invent findings.
- It has one drilldown control plane for map, graph, charts, exports, timeline, and Myrm
  commands. Filtering, grouping, date scoping, and visual scope belong to drilldown.
- It is static-deployable and demoable without connector approval, warehouse access, or
  a backend.

## What the market does better

- Mature attribution suites already have connector coverage, identity graphs, MMM,
  incrementality workflows, teams, permissions, and long-lived customer history.
- Marketing data hubs are better at governed extraction, warehouse delivery, semantic
  modeling, and data quality operations across hundreds of sources.
- Affiliate trackers own live click routing, server-side postbacks, conversion APIs,
  campaign automation, and production-grade event collection.
- GIS tools handle very large geospatial datasets, enterprise spatial joins, enrichment,
  routing, and spatial modeling better than a browser-first contest app.

## What Leadography does uniquely

Leadography's unique wedge is the combination of all five traits in one workflow:

1. postback and CRM truth are treated as more important than platform-reported CPL,
2. every finding is scored at traffic-pocket granularity,
3. every pocket is spatial and local-time aware,
4. every visual surface obeys the same drilldown state,
5. the AI assistant is an operator guide over deterministic evidence, not the source of
   the answer.

That makes Leadography less like a dashboard and more like a traffic-quality
investigation console: a buyer can see where a campaign is poisoning a region after
midnight, where expensive traffic is quietly profitable, and which missing data surfaces
make a recommendation low-confidence.

## Release assessment

The current release is a credible contest-grade product and a strong wedge for a larger
product. It is not yet a commercial replacement for Rockerbox, Northbeam, Funnel,
Supermetrics, RedTrack, or CARTO. It is better framed as the missing analyst workstation
between those systems: the place a performance operator brings fragmented exports to
turn cross-system truth into a scoped, evidence-backed map.
