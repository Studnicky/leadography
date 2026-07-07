/**
 * MyrmCapabilities — unified capability registry for the Myrm ReAct agent.
 *
 * Each entry describes one capability the agent may invoke: its name, whether
 * it reads data (query) or dispatches a UI event (command), a description for
 * the agent prompt, and a JSON-Schema for its args.
 *
 * Query capabilities read data into Myrm's scratchpad so it can reason before
 * deciding what to do. Command capabilities dispatch AppEvents that update the
 * application UI for the user. Myrm is non-destructive: it never clears,
 * uploads, or caps data.
 *
 * @module
 */

import { DrillDownConfig } from '../drilldown/schema/DrillDownConfig.js';

export namespace MyrmCapabilities {

  /** Discriminates whether a capability reads data or dispatches UI events. */
  export type CapabilityKindType = 'command' | 'query';

  export type CapabilityType = {
    'aliases'?: string[];
    'argsSchema': Record<string, unknown> & { '$id': string };
    'description': string;
    'name': string;
    'type': CapabilityKindType;
  };

  export const registry: readonly CapabilityType[] = [

    // ── Queries (read data into scratchpad) ─────────────────────────────────

    {
      'aliases': ['why', 'score evidence', 'tier reason', 'pocket evidence'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:evidence',
        'additionalProperties': false,
        'description': 'Args for the evidence query capability.',
        'examples': [{ 'pocketId': 'geo:us:ca:los-angeles' }],
        'properties': {
          'pocketId': {
            'description': 'The pocket identifier to fetch scored lead evidence for.',
            'type': 'string'
          }
        },
        'required': ['pocketId'],
        'type': 'object'
      },
      'description': 'Use when the user asks why a pocket has a particular score or tier. Fetches the scored evidence records for the given pocket and returns them to the scratchpad for reasoning. Prefer this over navigate when the user wants an explanation, not just navigation.',
      'name': 'evidence',
      'type': 'query'
    },

    {
      'aliases': ['breakdown', 'group by', 'filter by', 'sort by', 'discover fields', 'triage data'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:drilldown',
        'additionalProperties': false,
        'description': 'Args for the drilldown query capability.',
        'examples': [
          { 'pocketId': 'geo:us:ca:los-angeles' },
          { 'country': 'US' },
          { 'config': { 'maxDepth': 2, 'propertyPriority': ['device', 'daypart'] }, 'pocketId': 'geo:us:tx:dallas' }
        ],
        'properties': {
          'config': DrillDownConfig.Schema,
          'country': {
            'description': 'ISO 3166-1 alpha-2 country code whose records should be broken down. Use when the user asks for country-level discovery.',
            'type': 'string'
          },
          'pocketId': {
            'description': 'The pocket identifier whose records should be broken down.',
            'type': 'string'
          }
        },
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user wants record-level breakdown or wants to discover which fields explain a pocket or country. Pass either pocketId or country. Omit config to let the DrillDown engine discover groupable fields from the records; author propertyPriority only when the user asks for specific dimensions. Example: pocketId=geo:us:ca:los-angeles with config { maxDepth: 2, propertyPriority: [\'device\', \'daypart\'] } breaks the pocket down by device then daypart. Returns selected grouping, available fields, counters, and top groups to the scratchpad. Use open-drilldown instead to show the panel on screen.',
      'name': 'drilldown',
      'type': 'query'
    },

    {
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:provenance',
        'additionalProperties': false,
        'description': 'Args for the provenance query capability.',
        'examples': [{ 'pocketId': 'geo:us:fl:miami' }],
        'properties': {
          'pocketId': {
            'description': 'The pocket identifier to retrieve provenance metadata for.',
            'type': 'string'
          }
        },
        'required': ['pocketId'],
        'type': 'object'
      },
      'description': 'Use when the user wants to know where a pocket\'s data came from: which upload sessions, vendor tags, or ingestion timestamps contributed. Returns provenance metadata to the scratchpad.',
      'name': 'provenance',
      'type': 'query'
    },

    {
      'aliases': ['find matching records', 'search data', 'similar leads', 'semantic find'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:semantic-search',
        'additionalProperties': false,
        'description': 'Args for the semantic-search query capability.',
        'examples': [
          { 'queryText': 'roofing leads with high approval rate' },
          { 'queryText': 'mobile sources in Texas', 'topK': 20 }
        ],
        'properties': {
          'queryText': {
            'description': 'Natural-language description of the lead profile or pocket to search for.',
            'type': 'string'
          },
          'topK': {
            'description': 'Maximum number of nearest-neighbour results to return. Defaults to the worker\'s configured top-K when omitted.',
            'type': 'number'
          }
        },
        'required': ['queryText'],
        'type': 'object'
      },
      'description': 'Use when the user wants to find pockets or records matching a natural-language description via vector similarity. Returns the top-K semantic hits to the scratchpad for reasoning. Use show-search instead if the user wants the search panel shown on screen.',
      'name': 'semantic-search',
      'type': 'query'
    },

    {
      'aliases': ['report rows', 'analytics rows', 'preset result', 'chart data'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:insight-rows',
        'additionalProperties': false,
        'description': 'Args for the insight-rows query capability.',
        'examples': [
          { 'preset': 'rotten-publishers' },
          { 'params': { 'minLeads': 100 }, 'preset': 'top-sources' }
        ],
        'properties': {
          'params': {
            'additionalProperties': { 'type': ['number', 'string'] },
            'description': 'Optional key-value parameters for the insight preset. Each value must be a number or string. Omit when the preset takes no parameters.',
            'type': 'object'
          },
          'preset': {
            'description': 'The named SPARQL insight preset to run (e.g. rotten-publishers, top-sources). Use list-insights to discover available presets.',
            'type': 'string'
          }
        },
        'required': ['preset'],
        'type': 'object'
      },
      'description': 'Use when the user asks an analytical question that maps to a named insight preset. Runs the preset and returns its result rows to the scratchpad for reasoning and summarisation. Use show-insight instead if the user wants Enrichments shown on screen.',
      'name': 'insight-rows',
      'type': 'query'
    },

    {
      'aliases': ['available reports', 'what insights', 'analytics catalog'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:list-insights',
        'additionalProperties': false,
        'description': 'Args for the list-insights query capability. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks what analytical presets or reports are available. Returns the insight preset catalog to the scratchpad so Myrm can suggest or invoke the appropriate preset.',
      'name': 'list-insights',
      'type': 'query'
    },

    {
      'aliases': ['loaded pockets', 'visible pockets', 'campaign list', 'segments loaded'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:list-pockets',
        'additionalProperties': false,
        'description': 'Args for the list-pockets query capability. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks which pockets are loaded or visible, or before navigating to a pocket by name. Returns all currently loaded pocket IDs and summary metrics to the scratchpad.',
      'name': 'list-pockets',
      'type': 'query'
    },

    {
      'aliases': ['map diagnostics', 'map status', 'current map', 'globe status', 'layer status', 'what am i seeing'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:map-diagnostics',
        'additionalProperties': false,
        'description': 'Args for the map-diagnostics query capability. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks what the current map or globe is showing, which map layers are enabled, what drilldown scope is active, which pocket is selected, or whether map state matches the current filters. Returns deterministic map-mode, layer, drilldown, geohash LOD, trip, tier, and top-pocket diagnostics without dispatching UI events.',
      'name': 'map-diagnostics',
      'type': 'query'
    },

    {
      'aliases': ['fields', 'dimensions', 'data model', 'available properties', 'schema'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:describe-schema',
        'additionalProperties': false,
        'description': 'Args for the describe-schema query capability. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks about the data model, available dimensions, or field meanings. Returns the graph schema and field glossary to the scratchpad for answering structural questions.',
      'name': 'describe-schema',
      'type': 'query'
    },

    {
      'aliases': ['outliers', 'spikes', 'unusual behavior', 'what stands out'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:list-anomalies',
        'additionalProperties': false,
        'description': 'Args for the list-anomalies query capability. Takes no arguments.',
        'examples': [{}, {}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks what anomalies or statistical outliers have been detected in the current data. Returns the full anomaly list (pocket, dimension, z-score, severity) to the scratchpad for reasoning.',
      'name': 'list-anomalies',
      'type': 'query'
    },

    {
      'aliases': ['explain score', 'pocket narrative', 'why is this bad', 'why is this good'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:explain-pocket',
        'additionalProperties': false,
        'description': 'Args for the explain-pocket query capability.',
        'examples': [
          { 'pocketId': 'geo:us:ca:los-angeles' },
          { 'pocketId': 'geo:us:tx:dallas' }
        ],
        'properties': {
          'pocketId': {
            'description': 'The pocket identifier to compose an evidence-grounded narrative for.',
            'type': 'string'
          }
        },
        'required': ['pocketId'],
        'type': 'object'
      },
      'description': 'Use when the user wants a plain-language narrative interpretation of a specific pocket\'s evidence — what the tier, confidence, and signals mean for a media buyer. Fetches the evidence, composes a narrative, and returns it to the scratchpad.',
      'name': 'explain-pocket',
      'type': 'query'
    },

    {
      'aliases': ['identity lineage', 'provenance chain', 'duplicates', 'same entity'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:trace-lineage',
        'additionalProperties': false,
        'description': 'Args for the trace-lineage query capability.',
        'examples': [
          { 'entityIri': 'urn:leadography:record:click:abc123' },
          { 'entityIri': 'urn:leadography:record:lead:xyz789' },
          { 'pocketId': 'geo:us:tx:dallas' }
        ],
        'properties': {
          'entityIri': {
            'description': 'Absolute IRI of the entity or record to trace. Returns its identity cluster (transitive owl:sameAs) and provenance lineage (transitive prov:wasDerivedFrom ancestors).',
            'type': 'string'
          },
          'pocketId': {
            'description': 'A pocket identifier the user can see in the UI (e.g. from the Pockets tab or a map click). When entityIri is omitted, the capability resolves a sample record IRI from this pocket automatically.',
            'type': 'string'
          }
        },
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user wants to understand how a record or entity relates to others — which records are coreferent (the same entity via owl:sameAs) and which records this record was derived from (the provenance ancestry chain). Pass either an explicit entityIri, or a pocketId (the capability resolves a sample record IRI from that pocket automatically — prefer pocketId since users can see pocket ids but not raw entity IRIs). Queries the identity and provenance named graphs using transitive property paths.',
      'name': 'trace-lineage',
      'type': 'query'
    },

    {
      'aliases': ['ad hoc query', 'raw records', 'filter records', 'group records'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:query-graph',
        'additionalProperties': false,
        'description': 'Args for the query-graph query capability.',
        'examples': [
          { 'entityType': 'click_fact', 'filters': [{ 'operator': 'eq', 'predicate': 'urn:leadography:predicate:platform', 'value': 'everflow' }] },
          { 'entityType': 'postback_fact', 'filters': [], 'groupBy': 'urn:leadography:predicate:platform', 'limit': 50 }
        ],
        'properties': {
          'entityType': {
            'description': 'The record type to query.',
            'enum': ['campaign_fact', 'click_fact', 'lead_fact', 'postback_fact', 'quality_fact', 'spend_fact'],
            'type': 'string'
          },
          'filters': {
            'description': 'Equality/substring filters over predicate IRIs, ANDed together. Predicate IRIs follow urn:leadography:predicate:{field} (e.g. urn:leadography:predicate:platform, ...campaignId, ...country). Empty array means no filtering.',
            'items': {
              'additionalProperties': false,
              'properties': {
                'operator': {
                  'description': 'eq = exact match; includes = substring match.',
                  'enum': ['eq', 'includes'],
                  'type': 'string'
                },
                'predicate': {
                  'description': 'Predicate IRI to filter on, e.g. urn:leadography:predicate:platform.',
                  'type': 'string'
                },
                'value': {
                  'description': 'Value to match against.',
                  'type': 'string'
                }
              },
              'required': ['predicate', 'operator', 'value'],
              'type': 'object'
            },
            'maxItems': 5,
            'type': 'array'
          },
          'groupBy': {
            'description': 'Optional predicate IRI to group and count matching records by (aggregated worker-side — SparqlBuilder has no GROUP BY support). Omit for ungrouped row results.',
            'type': 'string'
          },
          'limit': {
            'description': 'Maximum rows returned. Defaults to 100 when omitted.',
            'maximum': 200,
            'minimum': 1,
            'type': 'number'
          }
        },
        'required': ['entityType', 'filters'],
        'type': 'object'
      },
      'description': 'Use for an ad hoc question about raw records that doesn\'t match a named insight preset — filter one entity type (campaign_fact, click_fact, lead_fact, postback_fact, quality_fact, spend_fact) by predicate value, optionally grouped/counted by one predicate. NOT raw SPARQL — filters are simple predicate=value pairs, capped at 5. Returns bound rows to the scratchpad like insight-rows. Prefer insight-rows when a named preset already answers the question.',
      'name': 'query-graph',
      'type': 'query'
    },

    {
      'aliases': ['sparql', 'custom aggregation', 'join records', 'count by', 'sum by'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:compose-sparql',
        'additionalProperties': false,
        'description': 'Args for the compose-sparql query capability.',
        'examples': [
          { 'query': 'SELECT ?platform (COUNT(?rec) AS ?count) WHERE { GRAPH <urn:leadography:graph:data> { ?rec <urn:leadography:predicate:recordType> "click_fact" . ?rec <urn:leadography:predicate:platform> ?platform . } } GROUP BY ?platform ORDER BY DESC(?count) LIMIT 20' },
          { 'query': 'SELECT ?record ?country WHERE { GRAPH <urn:leadography:graph:data> { ?record <urn:leadography:predicate:recordType> "lead_fact" . ?record <urn:leadography:predicate:country> ?country . ?record <urn:leadography:predicate:offerId> ?offerId . } } LIMIT 100' }
        ],
        'properties': {
          'query': {
            'description': 'A complete SPARQL 1.1 SELECT query string against the leadography graph. Must start with SELECT and include a LIMIT of 500 or fewer.',
            'type': 'string'
          }
        },
        'required': ['query'],
        'type': 'object'
      },
      'description': 'Use for a data question query-graph\'s single-entity-type + up-to-5-filters shape cannot express — aggregations (COUNT/SUM/AVG with GROUP BY), multi-hop joins across entity types (e.g. spend_fact joined to postback_fact by campaignId), or arbitrary predicate combinations. AUTHOR a full SPARQL 1.1 SELECT query string yourself: every entity lives in graph <urn:leadography:graph:data>, carries rdf:type <ontology class IRI> and a record-type discriminator triple `?record <urn:leadography:predicate:recordType> "click_fact"` (values: campaign_fact, click_fact, lead_fact, postback_fact, quality_fact, spend_fact), and every field is a triple `?record <urn:leadography:predicate:{field}> ?value` (e.g. ...platform, ...campaignId, ...country, ...device). Worked example — count click_fact records per platform: `SELECT ?platform (COUNT(?rec) AS ?count) WHERE { GRAPH <urn:leadography:graph:data> { ?rec <urn:leadography:predicate:recordType> "click_fact" . ?rec <urn:leadography:predicate:platform> ?platform . } } GROUP BY ?platform ORDER BY DESC(?count) LIMIT 20`. SELECT-only and non-destructive: the query is rejected if it contains INSERT/DELETE/DROP/UPDATE/SERVICE or any other federation/mutation keyword, exceeds 4000 characters, or omits a LIMIT of 500 or fewer. Prefer query-graph for a single filtered/grouped entity type, and insight-rows when a named preset already answers the question — reach for compose-sparql only when those cannot express the question.',
      'name': 'compose-sparql',
      'type': 'query'
    },

    {
      'aliases': ['rejects', 'bad data', 'invalid rows', 'dropped rows', 'data quality'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:explain-bad-data',
        'additionalProperties': false,
        'description': 'Args for the explain-bad-data query capability.',
        'examples': [
          {},
          { 'limit': 50 },
          { 'stage': 'load' },
          { 'limit': 100, 'stage': 'reify' }
        ],
        'properties': {
          'limit': {
            'description': 'Maximum number of reject entries to return. Defaults to 200 when omitted.',
            'minimum': 1,
            'type': 'number'
          },
          'stage': {
            'description': 'Exact pipeline stage to filter on (e.g. "load" or "reify"). Omit to include rejects from all stages.',
            'type': 'string'
          }
        },
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks why data was rejected, what is wrong with their data, about invalid or dropped rows, or wants a summary of data quality issues. Queries the dead-letter graph for all rejected rows and returns structured entries plus aggregated reason/stage counts so Myrm can explain what went wrong and how often.',
      'name': 'explain-bad-data',
      'type': 'query'
    },

    // ── Commands (dispatch AppEvents that update the UI) ─────────────────────

    {
      'aliases': ['go to pocket', 'fly to', 'show location', 'map focus'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:navigate',
        'additionalProperties': false,
        'description': 'Args for the navigate command capability.',
        'examples': [{ 'pocketId': 'geo:us:ca:los-angeles' }],
        'properties': {
          'pocketId': {
            'description': 'The pocket identifier to select and fly to on the map.',
            'type': 'string'
          }
        },
        'required': ['pocketId'],
        'type': 'object'
      },
      'description': 'Use when the user wants to go to or focus on a specific pocket on the map. Selects the pocket and flies the camera to its coordinates. Use select instead if the user only wants to select without camera movement.',
      'name': 'navigate',
      'type': 'command'
    },

    {
      'aliases': ['highlight pocket', 'select segment', 'choose pocket'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:select',
        'additionalProperties': false,
        'description': 'Args for the select command capability.',
        'examples': [{ 'pocketId': 'geo:us:tx:dallas' }],
        'properties': {
          'pocketId': {
            'description': 'The pocket identifier to select without moving the camera.',
            'type': 'string'
          }
        },
        'required': ['pocketId'],
        'type': 'object'
      },
      'description': 'Use when the user wants to select a pocket (highlight it, load its detail panel) without flying the camera to it. Use navigate if camera movement is also desired.',
      'name': 'select',
      'type': 'command'
    },

    {
      'aliases': ['show drilldown', 'apply filter', 'filter campaign', 'show campaign in graph', 'show on map', 'show on globe'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:open-drilldown',
        'additionalProperties': false,
        'description': 'Args for the open-drilldown command capability.',
        'examples': [
          { 'pocketId': 'geo:us:ca:los-angeles' },
          { 'country': 'US' },
          { 'config': { 'propertyPriority': ['source'] }, 'pocketId': 'geo:us:fl:miami' },
          { 'filter': [{ 'operator': 'include', 'property': 'campaignId', 'type': 'value', 'values': ['camp-123'] }], 'view': 'graph' }
        ],
        'properties': {
          'config': DrillDownConfig.Schema,
          'country': {
            'description': 'ISO 3166-1 alpha-2 country code whose drilldown execution state should use.',
            'type': 'string'
          },
          'filter': DrillDownConfig.Schema.properties.filter,
          'pocketId': {
            'description': 'The pocket identifier whose record-level breakdown should become the active drilldown execution state.',
            'type': 'string'
          },
          'view': {
            'description': 'Optional stage view to switch to after activating drilldown. Use graph for relationship graph requests, 3d for globe requests, and 2d for flat map requests.',
            'enum': ['2d', '3d', 'graph'],
            'type': 'string'
          }
        },
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user wants the app to execute drilldown so visual panels, maps, globe, and graph render from that scope/group/sort/filter state. Pass pocketId, country, or filter. Omit config to let the engine discover fields from the records; author propertyPriority only when the user asks for specific dimensions. Use filter for arbitrary discovered fields such as campaignId, offerId, source, device, tier, scores, or derived drilldown fields, and pass view=graph/3d/2d when the user asks to show that filtered data in the graph, globe, or map. Example: country=US, pocketId=geo:us:ca:los-angeles, or filter=[{type:"value",property:"campaignId",operator:"include",values:["camp-123"]}], view=graph activates discovery-driven filtering. Use the drilldown query instead if Myrm only needs to read the rows for reasoning without changing app state.',
      'name': 'open-drilldown',
      'type': 'command'
    },

    {
      'aliases': ['group map', 'group pockets', 'break down by', 'aggregate by'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:set-group-by',
        'additionalProperties': false,
        'description': 'Args for the set-group-by command capability.',
        'examples': [{ 'groupBy': ['source', 'device'] }],
        'properties': {
          'groupBy': {
            'description': 'Non-empty ordered list of dimension names to group aggregate data by. Valid dimensions include source, device, page, offer, daypart.',
            'items': { 'type': 'string' },
            'type': 'array'
          }
        },
        'required': ['groupBy'],
        'type': 'object'
      },
      'description': 'Use when the user wants to change the grouping dimensions for the aggregate map view (e.g. group by source, by device). Dispatches the new grouping to the app.',
      'name': 'set-group-by',
      'type': 'command'
    },

    {
      'aliases': ['map', 'globe', 'graph', '2d', '3d', 'switch view'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:set-map-mode',
        'additionalProperties': false,
        'description': 'Args for the set-map-mode command capability.',
        'examples': [{ 'mode': '3d' }, { 'mode': '2d' }, { 'mode': 'graph' }],
        'properties': {
          'mode': {
            'description': 'Map display mode: 2d for flat top-down view, 3d for perspective globe view, graph for the data-relationship graph explorer.',
            'enum': ['2d', '3d', 'graph'],
            'type': 'string'
          }
        },
        'required': ['mode'],
        'type': 'object'
      },
      'description': 'Use when the user wants to switch the main stage between flat map (2d), perspective globe (3d), and data-graph explorer (graph) views. Pass mode 2d, 3d, or graph.',
      'name': 'set-map-mode',
      'type': 'command'
    },

    {
      'aliases': ['show layer', 'hide layer', 'heatmap', 'arcs', 'drilldown boundary'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:set-map-layer',
        'additionalProperties': false,
        'description': 'Args for the set-map-layer command capability.',
        'examples': [
          { 'layer': 'arcs', 'visible': true },
          { 'layer': 'heatmap', 'visible': false },
          { 'layer': 'drilldownScope', 'visible': true }
        ],
        'properties': {
          'layer': {
            'description': 'Map overlay layer to show or hide.',
            'enum': ['arcs', 'drilldownScope', 'heatmap'],
            'type': 'string'
          },
          'visible': {
            'description': 'Whether the layer should be visible.',
            'type': 'boolean'
          }
        },
        'required': ['layer', 'visible'],
        'type': 'object'
      },
      'description': 'Use when the user asks to show or hide non-destructive map overlays: campaign association arcs, heatmap, or the active drilldown boundary overlay.',
      'name': 'set-map-layer',
      'type': 'command'
    },

    {
      'aliases': ['geohash', 'lod', 'resolution', 'coarse cells', 'fine cells'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:set-geohash-lod',
        'additionalProperties': false,
        'description': 'Args for the set-geohash-lod command capability.',
        'examples': [
          { 'level': 'coarse', 'visible': true },
          { 'level': 'fine', 'visible': false }
        ],
        'properties': {
          'level': {
            'description': 'Geohash aggregation resolution tier.',
            'enum': ['coarse', 'fine'],
            'type': 'string'
          },
          'visible': {
            'description': 'Whether this geohash aggregation tier should be eligible to render.',
            'type': 'boolean'
          }
        },
        'required': ['level', 'visible'],
        'type': 'object'
      },
      'description': 'Use when the user asks to show or hide coarse or fine geohash aggregation cells on the map.',
      'name': 'set-geohash-lod',
      'type': 'command'
    },

    {
      'aliases': ['hide tier', 'show tier', 'poison pockets', 'scale pockets', 'watchlist'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:set-tier-filter',
        'additionalProperties': false,
        'description': 'Args for the set-tier-filter command capability.',
        'examples': [{ 'enabled': false, 'tier': 'poison' }, { 'enabled': true, 'tier': 'scale' }],
        'properties': {
          'enabled': {
            'description': 'true to include this tier in the drilldown scope, false to exclude it.',
            'type': 'boolean'
          },
          'tier': {
            'description': 'The pocket scoring tier to include or exclude through drilldown.',
            'enum': ['poison', 'scale', 'uncertain', 'watchlist'],
            'type': 'string'
          }
        },
        'required': ['tier', 'enabled'],
        'type': 'object'
      },
      'description': 'Use when the user wants to include or exclude a specific pocket tier in the shared drilldown scope (e.g. "hide poison pockets", "show only scale"). Pass tier (poison, scale, uncertain, or watchlist) and enabled (true to include, false to exclude). Map, graph, pocket rows, and drilldown-derived surfaces render from this same drilldown state.',
      'name': 'set-tier-filter',
      'type': 'command'
    },

    {
      'aliases': ['what should i cut', 'cut candidates', 'cut list', 'pause spend', 'stop spend', 'reduce spend', 'bad traffic to cut', 'poison budget'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-cut-playbook',
        'additionalProperties': false,
        'description': 'Args for the cut profit playbook command. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks which traffic to cut, pause, reduce, stop spending on, or remove from the budget. Opens the Pockets profit-action queue and ranks cut recommendations by expected saved spend and evidence strength.',
      'name': 'show-cut-playbook',
      'type': 'command'
    },

    {
      'aliases': ['scale candidates', 'increase budget', 'add budget', 'spend more', 'profitable traffic to scale', 'best budget increases'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-scale-playbook',
        'additionalProperties': false,
        'description': 'Args for the scale profit playbook command. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks which traffic to scale, increase spend on, add budget to, or expand. Opens the Pockets profit-action queue and ranks scale recommendations by expected gain, margin, confidence, and graph/vector lookalike support.',
      'name': 'show-scale-playbook',
      'type': 'command'
    },

    {
      'aliases': ['test candidates', 'geo test candidates', 'holdout candidates', 'what should i test', 'experiment priorities'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-test-playbook',
        'additionalProperties': false,
        'description': 'Args for the test profit playbook command. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks what to test next, which candidates need holdouts, or where experiments should run. Opens the Pockets and experiment context for test recommendations ranked by expected impact and holdout readiness.',
      'name': 'show-test-playbook',
      'type': 'command'
    },

    {
      'aliases': ['investigate candidates', 'missing signal candidates', 'blocked decisions', 'what needs investigation', 'data gaps to resolve'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-investigate-playbook',
        'additionalProperties': false,
        'description': 'Args for the investigate profit playbook command. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks what needs investigation before budget moves, which decisions are blocked by missing signals, or where data gaps affect profit decisions. Opens the Pockets/Data Gaps path for investigate recommendations ranked by expected value unlocked.',
      'name': 'show-investigate-playbook',
      'type': 'command'
    },

    {
      'aliases': ['what should i upload next', 'which data should i upload', 'upload next', 'missing data value', 'data gap expected value', 'highest value data gap', 'which connector resolves the most money'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-data-gap-playbook',
        'additionalProperties': false,
        'description': 'Args for the data-gap expected-value playbook command. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks what data, upload, connector, or missing surface should be resolved next. Opens Data Gaps and ranks missing signals by expected value, spend at risk, and the budget decision unlocked.',
      'name': 'show-data-gap-playbook',
      'type': 'command'
    },

    {
      'aliases': ['makegood', 'make good', 'refund', 'publisher dispute', 'negotiate', 'network credit', 'truth gap claim'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-negotiate-playbook',
        'additionalProperties': false,
        'description': 'Args for the negotiate profit playbook command. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks for makegoods, refunds, publisher disputes, network credits, or negotiation candidates. Opens the Pockets profit-action queue and ranks negotiate recommendations by recoverable impact, postback truth delta, and rejection drag.',
      'name': 'show-negotiate-playbook',
      'type': 'command'
    },

    {
      'aliases': ['queue approved budget actions', 'queue budget activations', 'push approved changes', 'activate approved budget changes', 'send approved cut scale changes', 'prepare budget push'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:queue-budget-activations',
        'additionalProperties': false,
        'description': 'Args for the queue-budget-activations deterministic route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks to queue, push, activate, or prepare approved budget changes. Myrm validates approved cut/scale recommendations against the budget activation manifest and queues them for the browser/server handoff.',
      'name': 'queue-budget-activations',
      'type': 'query'
    },

    {
      'aliases': ['approved actions', 'approved profit actions', 'budget changes', 'budget export', 'approved queue', 'done actions', 'action approvals'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-approved-actions',
        'additionalProperties': false,
        'description': 'Args for the show-approved-actions deterministic route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks to review approved or completed profit actions before exporting or operationalizing budget changes. Opens Pockets and summarizes approved action handoffs.',
      'name': 'show-approved-actions',
      'type': 'query'
    },

    {
      'aliases': ['make me money', 'what should i do', 'profit action', 'profit actions', 'profit leak', 'money leaking', 'action queue', 'budget movement'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-profit-action-queue',
        'additionalProperties': false,
        'description': 'Args for the show-profit-action-queue deterministic route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks for the highest-value money-making action across cut, scale, test, investigate, and negotiate recommendations. Opens the Pockets profit-action queue and ranks recommendations by expected financial impact.',
      'name': 'show-profit-action-queue',
      'type': 'query'
    },

    {
      'aliases': ['truth gap', 'platform truth', 'reported conversions', 'downstream truth', 'postback truth', 'platform fiction'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-truth-gap-playbook',
        'additionalProperties': false,
        'description': 'Args for the show-truth-gap-playbook deterministic route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks where platform-reported performance diverges from downstream postback or approval truth. Opens the Pockets evidence path and ranks truth-gap candidates by rate and expected impact.',
      'name': 'show-truth-gap-playbook',
      'type': 'query'
    },

    {
      'aliases': ['contamination radius', 'blast radius', 'contaminated', 'poison lookalike', 'poison lookalikes', 'bad source spread'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-contamination-playbook',
        'additionalProperties': false,
        'description': 'Args for the show-contamination-playbook deterministic route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks how bad traffic spreads through adjacent pockets, sources, or graph/vector lookalikes. Opens the strongest contamination candidate and summarizes linked contaminated peers.',
      'name': 'show-contamination-playbook',
      'type': 'query'
    },

    {
      'aliases': ['how many leads', 'total leads', 'lead count', 'number of leads', 'loaded lead volume'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-lead-total',
        'additionalProperties': false,
        'description': 'Args for the lead total route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks how many leads, records, campaigns, pockets, or segments are loaded in the current drilldown scope. Opens Pockets and summarizes scoped volume.',
      'name': 'show-lead-total',
      'type': 'query'
    },

    {
      'aliases': ['best campaign', 'top campaign', 'highest scoring pocket', 'top segment', 'best segment'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-best-pocket',
        'additionalProperties': false,
        'description': 'Args for the best pocket route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks for the best campaign, top pocket, highest-scoring segment, or where performance is strongest without naming a specific dimension.',
      'name': 'show-best-pocket',
      'type': 'query'
    },

    {
      'aliases': ['worst campaign', 'lowest scoring pocket', 'bottom segment', 'underperforming segment', 'bad campaign'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-worst-pocket',
        'additionalProperties': false,
        'description': 'Args for the worst pocket route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks for the worst campaign, lowest-scoring pocket, bottom segment, or underperforming traffic without specifically asking for the cut playbook.',
      'name': 'show-worst-pocket',
      'type': 'query'
    },

    {
      'aliases': ['best country', 'top country', 'best region', 'top geo', 'highest performing country'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-best-country',
        'additionalProperties': false,
        'description': 'Args for the best country route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks which country, region, or geo performs best in the current drilldown scope.',
      'name': 'show-best-country',
      'type': 'query'
    },

    {
      'aliases': ['best device', 'top device', 'highest performing device', 'mobile versus desktop'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-best-device',
        'additionalProperties': false,
        'description': 'Args for the best device route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks which device performs best in the current drilldown scope.',
      'name': 'show-best-device',
      'type': 'query'
    },

    {
      'aliases': ['best source', 'top source', 'best platform', 'top traffic source', 'highest performing source'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-best-source',
        'additionalProperties': false,
        'description': 'Args for the best traffic source route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks which traffic source or platform performs best in the current drilldown scope.',
      'name': 'show-best-source',
      'type': 'query'
    },

    {
      'aliases': ['fit map', 'frame data', 'zoom to fit', 'show all'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:fit-view',
        'additionalProperties': false,
        'description': 'Args for the fit-view command capability.',
        'examples': [{}],
        'properties': {},
        'type': 'object'
      },
      'description': 'Use when the user wants to fit or frame all visible data in the active stage view (2d map, 3d globe, or graph explorer). Takes no args.',
      'name': 'fit-view',
      'type': 'command'
    },

    {
      'aliases': ['focus graph', 'center node', 'zoom graph node'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:focus-pocket',
        'additionalProperties': false,
        'description': 'Args for the focus-pocket command capability.',
        'examples': [{ 'pocketId': 'geo:us:tx:dallas' }],
        'properties': {
          'pocketId': {
            'description': 'The pocket identifier whose node to center and zoom on in the graph explorer.',
            'type': 'string'
          }
        },
        'required': ['pocketId'],
        'type': 'object'
      },
      'description': 'Use when the user wants to center and zoom the graph explorer on a specific pocket\'s node. Only takes effect in graph mode.',
      'name': 'focus-pocket',
      'type': 'command'
    },

    {
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:pan-view',
        'additionalProperties': false,
        'description': 'Args for the pan-view command capability.',
        'examples': [{ 'direction': 'up' }, { 'direction': 'left' }],
        'properties': {
          'direction': {
            'description': 'The direction to pan the active stage view one step.',
            'enum': ['down', 'left', 'right', 'up'],
            'type': 'string'
          }
        },
        'required': ['direction'],
        'type': 'object'
      },
      'description': 'Use when the user wants to pan the active stage view (map, globe, or graph) one step up, down, left, or right.',
      'name': 'pan-view',
      'type': 'command'
    },

    {
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:zoom-view',
        'additionalProperties': false,
        'description': 'Args for the zoom-view command capability.',
        'examples': [{ 'direction': 'in' }, { 'direction': 'out' }],
        'properties': {
          'direction': {
            'description': 'Zoom the active stage view in or out one step.',
            'enum': ['in', 'out'],
            'type': 'string'
          }
        },
        'required': ['direction'],
        'type': 'object'
      },
      'description': 'Use when the user wants to zoom the active stage view (map, globe, or graph) in or out one step.',
      'name': 'zoom-view',
      'type': 'command'
    },

    {
      'aliases': ['show insight', 'open report', 'visualize preset', 'chart insight'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-insight',
        'additionalProperties': false,
        'description': 'Args for the show-insight command capability.',
        'examples': [
          { 'preset': 'rotten-publishers' },
          { 'params': { 'minLeads': 50 }, 'preset': 'top-sources' }
        ],
        'properties': {
          'params': {
            'additionalProperties': { 'type': ['number', 'string'] },
            'description': 'Optional key-value parameters for the insight preset. Each value must be a number or string.',
            'type': 'object'
          },
          'preset': {
            'description': 'The named SPARQL insight preset to run and display in Enrichments (e.g. rotten-publishers, top-sources).',
            'type': 'string'
          }
        },
        'required': ['preset'],
        'type': 'object'
      },
      'description': 'Use when the user wants Enrichments populated with a named preset result. Dispatches the insight query and opens Enrichments so chartable rows render visually. Use insight-rows instead only when Myrm needs private scratchpad rows without showing them.',
      'name': 'show-insight',
      'type': 'command'
    },

    {
      'aliases': ['show search', 'visual search', 'semantic results', 'matching records chart'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-search',
        'additionalProperties': false,
        'description': 'Args for the show-search command capability.',
        'examples': [
          { 'queryText': 'roofing leads with high approval rate' },
          { 'queryText': 'mobile sources Florida', 'topK': 10 }
        ],
        'properties': {
          'queryText': {
            'description': 'Natural-language description of the lead profile or pocket to search for.',
            'type': 'string'
          },
          'topK': {
            'description': 'Maximum number of nearest-neighbour results to show. Defaults to the worker\'s configured top-K when omitted.',
            'type': 'number'
          }
        },
        'required': ['queryText'],
        'type': 'object'
      },
      'description': 'Use when the user wants Enrichments populated with semantic results for a natural-language query. Dispatches the search and opens Enrichments so matching records and score charts appear on screen. Use semantic-search instead only when Myrm needs private scratchpad hits without showing them.',
      'name': 'show-search',
      'type': 'command'
    },

    {
      'aliases': ['adjust thresholds', 'signal weights', 'scoring knobs', 'model tuning'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:tune-config',
        'additionalProperties': false,
        'description': 'Args for the tune-config command capability.',
        'examples': [
          { 'config': { 'tierThresholds': { 'scaleFloor': 0.8 } } },
          { 'config': { 'llm': { 'llmConfidenceThreshold': 0.85 }, 'signals': { 'cadence': { 'enabled': false, 'weight': 0 }, 'contamination': { 'enabled': true, 'weight': 0.25 }, 'delayedValue': { 'enabled': true, 'weight': 0.1 }, 'monetization': { 'enabled': true, 'weight': 0.3 }, 'platformTruth': { 'enabled': true, 'weight': 0.2 }, 'suppression': { 'enabled': true, 'weight': 0.15 }, 'validity': { 'enabled': true, 'weight': 0.3 } } } }
        ],
        'properties': {
          'config': {
            'description': 'Deep-partial config patch. Supply only the groups and fields to override; omitted fields remain unchanged. Allowed top-level keys: identity (corefAmbiguousMin, corefAutoThreshold), llm (llmConfidenceThreshold), performance (batchSizeMin, batchSizeMax, recordClampMin, recordClampMax), signals (each of the 7 signals: cadence, contamination, delayedValue, monetization, platformTruth, suppression, validity — each has enabled:boolean and weight:number[0,1]), sourceEval (bucketMs, bucketCount, cvThreshold, driftSigma, etc.), tierThresholds (poisonFloor, watchFloor, scaleFloor — all numbers in [0,1]), vectorCollection (string).',
            'type': 'object'
          }
        },
        'required': ['config'],
        'type': 'object'
      },
      'description': 'Use when the user wants to adjust scoring thresholds, signal weights, LLM confidence gates, or other tuning knobs. Pass a deep-partial config object with only the groups and fields to override. The executor validates and merges the patch.',
      'name': 'tune-config',
      'type': 'command'
    },

    {
      'aliases': ['poison floor', 'watch floor', 'scale floor', 'tier floors'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:set-thresholds',
        'additionalProperties': false,
        'description': 'Args for the set-thresholds command capability.',
        'examples': [{ 'thresholds': { 'poisonFloor': 0.2, 'scaleFloor': 0.8, 'watchFloor': 0.5 } }],
        'properties': {
          'thresholds': {
            'additionalProperties': false,
            'description': 'Tier threshold floors as numbers in [0, 1]. poisonFloor: records below this score are excluded. watchFloor: records between poison and watch are flagged for review. scaleFloor: records at or above this are recommended for scale.',
            'properties': {
              'poisonFloor': {
                'description': 'Score floor for the poison tier. Records below this are excluded.',
                'maximum': 1,
                'minimum': 0,
                'type': 'number'
              },
              'scaleFloor': {
                'description': 'Score floor for the scale tier. Records at or above this are recommended for spending scale.',
                'maximum': 1,
                'minimum': 0,
                'type': 'number'
              },
              'watchFloor': {
                'description': 'Score floor for the watch tier. Records between poisonFloor and watchFloor are flagged for review.',
                'maximum': 1,
                'minimum': 0,
                'type': 'number'
              }
            },
            'required': ['poisonFloor', 'scaleFloor', 'watchFloor'],
            'type': 'object'
          }
        },
        'required': ['thresholds'],
        'type': 'object'
      },
      'description': 'Use when the user wants to adjust only the tier threshold floors (poison, watch, scale) without touching other config groups. More targeted than tune-config when only thresholds need changing.',
      'name': 'set-thresholds',
      'type': 'command'
    },

    {
      'aliases': ['rescore', 'apply tuning', 'rerun scoring'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:retune',
        'additionalProperties': false,
        'description': 'Args for the retune command capability. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user wants to trigger a full re-score of all loaded data using the current config. Dispatches RETUNE to the worker. Use after tune-config or set-thresholds to apply the new settings.',
      'name': 'retune',
      'type': 'command'
    },

    {
      'aliases': ['download', 'export csv', 'save file'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:export-download',
        'additionalProperties': false,
        'description': 'Args for the export-download command capability. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user wants to download the current scored dataset. Dispatches GENERATE_DOWNLOAD so the app prepares and offers the file. Myrm does not modify or filter the data before export.',
      'name': 'export-download',
      'type': 'command'
    },

    {
      'aliases': ['experiment', 'holdout', 'ab test', 'a/b test', 'creative angle', 'landing page', 'funnel', 'lift'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:run-experiment',
        'additionalProperties': false,
        'description': 'Args for the experiment enrichment refresh command capability.',
        'examples': [
          { 'analysis': 'holdout' },
          { 'analysis': 'creative', 'params': { 'dimensionField': 'platform', 'signal': 'approvedLeadRate' } }
        ],
        'properties': {
          'analysis': {
            'description': 'Which experiment enrichment to refresh: holdout (A/B holdout comparison), creative (creative-angle performance correlation), or landing (landing-page funnel analysis).',
            'enum': ['creative', 'holdout', 'landing'],
            'type': 'string'
          },
          'params': {
            'additionalProperties': { 'type': 'string' },
            'description': 'Optional string key-value parameters forwarded to the analyzer. For creative: dimensionField (default platform) and signal (default approvedLeadRate).',
            'type': 'object'
          }
        },
        'required': ['analysis'],
        'type': 'object'
      },
      'description': 'Use when the user wants to refresh or inspect experiment enrichment on the current data. Dispatches the selected enrichment (holdout, creative, or landing) to the worker and opens Enrichments so the analysis-specific chart renders.',
      'name': 'run-experiment',
      'type': 'command'
    },

    {
      'aliases': ['holdout', 'retest', 'a/b', 'ab test', 'experiment priorities', 'geo test'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:run-holdout-experiment',
        'additionalProperties': false,
        'description': 'Args for the holdout experiment enrichment route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks for holdout, retest, A/B, or geo-test enrichment. Opens Enrichments, refreshes the holdout analyzer, and emits the result into the enrichment surface.',
      'name': 'run-holdout-experiment',
      'type': 'query'
    },

    {
      'aliases': ['creative', 'creative angle', 'ad copy', 'copy test', 'angle test'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:run-creative-experiment',
        'additionalProperties': false,
        'description': 'Args for the creative experiment enrichment route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks for creative, angle, or ad-copy enrichment. Opens Enrichments and refreshes the creative correlation analyzer.',
      'name': 'run-creative-experiment',
      'type': 'query'
    },

    {
      'aliases': ['landing page', 'landing-page', 'funnel', 'page lift', 'landing conversion'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:run-landing-experiment',
        'additionalProperties': false,
        'description': 'Args for the landing experiment enrichment route. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks to compare landing pages, funnel performance, or page conversion lift. Opens Enrichments and refreshes the landing-page analyzer.',
      'name': 'run-landing-experiment',
      'type': 'query'
    },

    {
      'aliases': ['open tab', 'open panel', 'bottom drawer', 'show panel'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:set-bottom-tab',
        'additionalProperties': false,
        'description': 'Args for the set-bottom-tab command capability.',
        'examples': [
          { 'tab': 'anomalies' },
          { 'tab': 'enrichments' },
          { 'tab': 'pockets' }
        ],
        'properties': {
          'tab': {
            'description': 'The bottom panel to open. Valid values: anomalies, data-gaps, enrichments, pockets, rejects, tuning.',
            'enum': ['anomalies', 'data-gaps', 'enrichments', 'pockets', 'rejects', 'tuning'],
            'type': 'string'
          }
        },
        'required': ['tab'],
        'type': 'object'
      },
      'description': 'Use when the user wants to open or switch to a specific bottom panel view (anomalies, data-gaps, enrichments, pockets, rejects, tuning). Dispatches SET_BOTTOM_TAB so the app navigates there.',
      'name': 'set-bottom-tab',
      'type': 'command'
    },

    {
      'aliases': ['sort table', 'paginate', 'table filter', 'select row', 'column filter'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:set-table-view',
        'additionalProperties': false,
        'description': 'Args for the set-table-view command capability.',
        'examples': [
          { 'id': 'rejects', 'patch': { 'sorting': [{ 'desc': true, 'id': 'rowIndex' }] } },
          { 'id': 'pockets', 'patch': { 'pagination': { 'pageIndex': 0, 'pageSize': 50 } } },
          { 'id': 'insights', 'patch': { 'columnFilters': [{ 'id': 'source', 'value': 'meta' }] } }
        ],
        'properties': {
          'id': {
            'description': 'Stable table-view id used by the panel.',
            'type': 'string'
          },
          'patch': {
            'additionalProperties': false,
            'description': 'Partial table view state patch.',
            'properties': {
              'columnFilters': {
                'items': {
                  'additionalProperties': false,
                  'properties': {
                    'id': { 'type': 'string' },
                    'value': {}
                  },
                  'required': ['id', 'value'],
                  'type': 'object'
                },
                'type': 'array'
              },
              'pagination': {
                'additionalProperties': false,
                'properties': {
                  'pageIndex': { 'minimum': 0, 'type': 'integer' },
                  'pageSize': { 'minimum': 1, 'type': 'integer' }
                },
                'required': ['pageIndex', 'pageSize'],
                'type': 'object'
              },
              'rowSelection': {
                'additionalProperties': { 'type': 'boolean' },
                'type': 'object'
              },
              'sorting': {
                'items': {
                  'additionalProperties': false,
                  'properties': {
                    'desc': { 'type': 'boolean' },
                    'id': { 'type': 'string' }
                  },
                  'required': ['id', 'desc'],
                  'type': 'object'
                },
                'type': 'array'
              }
            },
            'type': 'object'
          }
        },
        'required': ['id', 'patch'],
        'type': 'object'
      },
      'description': 'Use when the user asks to sort, paginate, filter, or select rows in a table view. This changes only table presentation state and does not filter the global drilldown control plane.',
      'name': 'set-table-view',
      'type': 'command'
    },

    {
      'aliases': ['explain this', 'explain row', 'visible context', 'why this anomaly'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:explain-context',
        'additionalProperties': false,
        'description': 'Args for the explain-context command capability.',
        'examples': [
          { 'context': 'Pocket geo:us:ca:los-angeles was flagged for high rejected lead rate.' }
        ],
        'properties': {
          'context': {
            'description': 'Concise context string to route into the Myrm panel explanation flow.',
            'type': 'string'
          }
        },
        'required': ['context'],
        'type': 'object'
      },
      'description': 'Use when the user asks Myrm to explain a specific visible context, anomaly, table row, or panel item. Dispatches MYRM_EXPLAIN so the Myrm panel handles the explanation request.',
      'name': 'explain-context',
      'type': 'command'
    },

    {
      'aliases': ['date range', 'time range', 'from date', 'to date', 'window'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:set-date-window',
        'additionalProperties': false,
        'description': 'Args for the set-date-window command capability.',
        'examples': [
          { 'endDate': '2024-03-31', 'startDate': '2024-01-01' },
          { 'endDate': null, 'startDate': '2024-06-15' },
          { 'endDate': null, 'startDate': null }
        ],
        'properties': {
          'endDate': {
            'description': 'ISO date string (e.g. "2024-03-31") for the end of the window, or null for an open/unbounded end.',
            'type': ['string', 'null']
          },
          'startDate': {
            'description': 'ISO date string (e.g. "2024-01-01") for the start of the window, or null for an open/unbounded start.',
            'type': ['string', 'null']
          }
        },
        'required': ['startDate', 'endDate'],
        'type': 'object'
      },
      'description': 'Use when the user wants to narrow the active drilldown and map overlays to traffic from a specific absolute date or date range, or clear that filter. Dispatches SET_DRILLDOWN_DATE_RANGE so the date window stays part of the drilldown config. Pass both startDate and endDate as null to remove the date filter.',
      'name': 'set-date-window',
      'type': 'command'
    },

    {
      'aliases': ['clear filters', 'reset filters', 'reset drilldown', 'all data'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:reset-drilldown',
        'additionalProperties': false,
        'description': 'Args for the reset-drilldown command capability. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks to reset drilldown back to the unfiltered, ungrouped, unsorted all-data state. This is non-destructive and does not clear loaded data.',
      'name': 'reset-drilldown',
      'type': 'command'
    },

    {
      'aliases': ['timeline', 'animate', 'spread over time', 'campaign rollout', 'conversions over time', 'performance over time'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:show-timeline',
        'additionalProperties': false,
        'description': 'Args for the show-timeline command capability.',
        'examples': [
          { 'view': '3d' },
          { 'filter': [{ 'operator': 'include', 'property': 'campaignId', 'type': 'value', 'values': ['camp-123'] }], 'view': '2d' },
          { 'config': { 'propertyPriority': ['occurredAtEpochMs', 'campaignId'] }, 'country': 'US', 'view': '3d' }
        ],
        'properties': {
          'config': DrillDownConfig.Schema,
          'country': {
            'description': 'ISO 3166-1 alpha-2 country code whose records should drive the timeline projection.',
            'type': 'string'
          },
          'filter': DrillDownConfig.Schema.properties.filter,
          'pocketId': {
            'description': 'The pocket identifier whose records should drive the timeline projection.',
            'type': 'string'
          },
          'view': {
            'description': 'Map projection for the animated timeline. Use 2d for a flat map and 3d for globe spread.',
            'enum': ['2d', '3d'],
            'type': 'string'
          }
        },
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user asks to show campaign spread, conversions over time, performance movement, temporal rollout, or other time-sensitive spatial patterns. Pass the same drilldown filter/config/country/pocketId language as open-drilldown, then the app loads a timeline projection from that active drilldown state. Use view=3d for globe spread and view=2d for flat map playback. Invoke play-timeline after the timeline is loaded when the user asks to play the animation.',
      'name': 'show-timeline',
      'type': 'command'
    },

    {
      'aliases': ['play animation', 'pause animation', 'stop animation', 'timeline playback'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:play-timeline',
        'additionalProperties': false,
        'description': 'Args for the play-timeline command capability.',
        'examples': [
          { 'action': 'play' },
          { 'action': 'pause' },
          { 'action': 'stop' }
        ],
        'properties': {
          'action': {
            'description': 'Playback control for the loaded timeline projection.',
            'enum': ['pause', 'play', 'stop'],
            'type': 'string'
          }
        },
        'required': ['action'],
        'type': 'object'
      },
      'description': 'Use after show-timeline or an already-loaded timeline when the user asks to play, pause, or stop the animated timeline projection.',
      'name': 'play-timeline',
      'type': 'command'
    },

    {
      'aliases': ['seek animation', 'jump timeline', 'timeline cursor', 'go to timestamp'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:seek-timeline',
        'additionalProperties': false,
        'description': 'Args for the seek-timeline command capability.',
        'examples': [
          { 'cursorMs': 1711929600000 }
        ],
        'properties': {
          'cursorMs': {
            'description': 'Absolute timeline cursor timestamp in epoch milliseconds.',
            'type': 'number'
          }
        },
        'required': ['cursorMs'],
        'type': 'object'
      },
      'description': 'Use when the user asks to jump the loaded timeline animation to a specific timestamp. Use show-timeline first when no timeline is loaded.',
      'name': 'seek-timeline',
      'type': 'command'
    },

    {
      'aliases': ['trips', 'paths', 'click to lead', 'lead motion'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:toggle-trips',
        'additionalProperties': false,
        'description': 'Args for the toggle-trips command capability.',
        'examples': [
          { 'visible': true },
          { 'visible': false }
        ],
        'properties': {
          'visible': {
            'description': 'Set to true to request and display click-to-lead trip paths on the map (REQUEST_TRIPS); set to false to hide them (SET_TRIPS_VISIBLE).',
            'type': 'boolean'
          }
        },
        'required': ['visible'],
        'type': 'object'
      },
      'description': 'Use when the user wants to show or hide the animated click→lead trip paths on the map. Pass visible=true to load and display trips; pass visible=false to hide them.',
      'name': 'toggle-trips',
      'type': 'command'
    },

    {
      'aliases': ['theme', 'palette', 'color scheme', 'colour scheme', 'sauron', 'mordor', 'dark red', 'black and red'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:set-theme',
        'additionalProperties': false,
        'description': 'Args for the set-theme command capability.',
        'examples': [
          { 'mode': 'dark', 'seeds': ['#000000', '#DB5C5C'] },
          { 'mode': 'light', 'seed': '#5CDBBB' },
          { 'mode': 'dark' }
        ],
        'properties': {
          'mode': {
            'description': 'Colour mode: dark or light.',
            'enum': ['dark', 'light'],
            'type': 'string'
          },
          'seed': {
            'description': 'Single palette seed as a "#rrggbb" hex color. Omit when passing seeds.',
            'type': 'string'
          },
          'seeds': {
            'description': 'One or more palette seeds as "#rrggbb" hex colors. Use this for multi-color requests.',
            'items': { 'type': 'string' },
            'minItems': 1,
            'type': 'array'
          }
        },
        'required': ['mode'],
        'type': 'object'
      },
      'description': 'Use when the user wants to change the app colour theme. Pass mode (dark or light) and optional #rrggbb hex seed/seeds. Dispatches SET_THEME to apply the new palette.',
      'name': 'set-theme',
      'type': 'command'
    },

    // ── Source / schema confirmation commands ────────────────────────────────

    {
      'aliases': ['accept source', 'confirm vendor', 'source detection', 'upload vendor'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:confirm-source',
        'additionalProperties': false,
        'description': 'Args for the confirm-source command capability. All fields optional — defaults resolve from pending state.',
        'examples': [
          {},
          { 'uploadId': 'upload-1' },
          { 'model': 'everflow', 'uploadId': 'upload-1' }
        ],
        'properties': {
          'model': {
            'description': 'Vendor/model to confirm for the upload. Defaults to the detected model from the pending source-confirmation entry when omitted.',
            'type': 'string'
          },
          'uploadId': {
            'description': 'The upload identifier awaiting source confirmation. Defaults to the single pending upload (or the first, if several) when omitted.',
            'type': 'string'
          }
        },
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user wants to accept the detected source/vendor for an upload still awaiting confirmation. Omit uploadId/model to accept the detected values for the pending upload automatically. Dispatches CONFIRM_SOURCE.',
      'name': 'confirm-source',
      'type': 'command'
    },

    {
      'aliases': ['accept mapping', 'confirm columns', 'schema mapping', 'column mapping'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:confirm-mapping',
        'additionalProperties': false,
        'description': 'Args for the confirm-mapping command capability. All fields optional — defaults resolve from pending state.',
        'examples': [
          {},
          { 'uploadId': 'upload-1' },
          { 'mapping': { 'clickId': 'urn:leadography:ontology:clickId' }, 'uploadId': 'upload-1' }
        ],
        'properties': {
          'mapping': {
            'additionalProperties': { 'type': 'string' },
            'description': 'Column name to predicate IRI mapping. Defaults to the suggested mapping from the pending schema-mapping proposal when omitted.',
            'type': 'object'
          },
          'uploadId': {
            'description': 'The upload identifier awaiting schema mapping confirmation. Defaults to the single pending upload (or the first, if several) when omitted.',
            'type': 'string'
          }
        },
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user wants to accept the suggested column mapping for an upload still awaiting confirmation. Omit uploadId/mapping to accept the suggested mapping for the pending upload automatically. Dispatches CONFIRM_MAPPING.',
      'name': 'confirm-mapping',
      'type': 'command'
    },

    {
      'aliases': ['generate demo', 'sample data', 'synthetic data', 'load demo'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:generate-demo',
        'additionalProperties': false,
        'description': 'Args for the generate-demo command capability.',
        'examples': [
          {},
          { 'count': 3000, 'platforms': ['everflow', 'google', 'meta'] },
          { 'count': 10000, 'platforms': ['everflow'] }
        ],
        'properties': {
          'count': {
            'description': 'Number of synthetic records to generate across all selected platforms. Defaults to 5000 (the GOOD_SAMPLE value). Valid range: 100–50000.',
            'maximum': 50000,
            'minimum': 100,
            'type': 'number'
          },
          'platforms': {
            'description': 'Platform IDs to include in the demo bundle. Valid values: cake, everflow, google, highlevel, hubspot, klaviyo, mailchimp, meta, redtrack, taboola, tiktok, tune. Defaults to [everflow, google] from the GOOD_SAMPLE config.',
            'items': {
              'enum': ['cake', 'everflow', 'google', 'highlevel', 'hubspot', 'klaviyo', 'mailchimp', 'meta', 'redtrack', 'taboola', 'tiktok', 'tune'],
              'type': 'string'
            },
            'minItems': 1,
            'type': 'array'
          }
        },
        'required': [],
        'type': 'object'
      },
      'description': 'Use during onboarding or demo to generate synthetic lead data and load it into the app. Applies the GOOD_SAMPLE configuration (seed 1337, 5000 records, everflow+google, blankFillRate 0.12, all other knobs at defaults) unless overridden by count or platforms args. GOOD_SAMPLE is a transparent config — all values are set via GEN_CONFIG_CHANGE so they appear in the UI. Safe for demo use — does not touch or overwrite real user data.',
      'name': 'generate-demo',
      'type': 'command'
    },

    {
      'aliases': ['demo settings', 'generation config', 'synthetic settings', 'seed', 'record count'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:set-gen-config',
        'additionalProperties': false,
        'description': 'Args for the set-gen-config command capability. All fields are optional — supply only what you want to change.',
        'examples': [
          { 'seed': 42 },
          { 'count': 8000, 'geoClusterProb': 0.9 },
          { 'approvalRateTierA': 0.85, 'approvalRateTierB': 0.70, 'seed': 1337 },
          { 'payoutMax': 100, 'payoutMin': 20, 'revenueMax': 150, 'revenueMin': 30 }
        ],
        'properties': {
          'anchorJitterDeg': {
            'description': 'Jitter radius in degrees (±) applied to geo anchor positions. Range [0, 5].',
            'maximum': 5,
            'minimum': 0,
            'type': 'number'
          },
          'approvalRateTierA': {
            'description': 'Postback approval probability for US (Tier-A) markets. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'approvalRateTierB': {
            'description': 'Postback approval probability for CA/GB/AU (Tier-B) markets. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'blankFillRate': {
            'anyOf': [
              { 'type': 'null' },
              { 'maximum': 0.9, 'minimum': 0, 'type': 'number' }
            ],
            'description': 'Fixed optional-field emptiness rate override, or null to use the random per-run draw in [emptyRateMin, emptyRateMax].'
          },
          'count': {
            'description': 'Total number of synthetic records. Range [0, 50000].',
            'maximum': 50000,
            'minimum': 0,
            'type': 'integer'
          },
          'emptyRateMax': {
            'description': 'Upper bound of the random per-run empty-field rate when blankFillRate is null. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'emptyRateMin': {
            'description': 'Lower bound of the random per-run empty-field rate when blankFillRate is null. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'geoClusterProb': {
            'description': 'Probability of clustering clicks around campaign geo anchors. Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'geoTierBias': {
            'description': 'Fraction of ad-platform breakdown rows using Tier-1 geo markets (US/CA/GB/AU). Range [0, 1].',
            'maximum': 1,
            'minimum': 0,
            'type': 'number'
          },
          'gzip': {
            'description': 'Whether to gzip-compress the output files.',
            'type': 'boolean'
          },
          'payoutMax': {
            'description': 'Upper bound of affiliate payout per approved conversion ($). Range [0, 10000].',
            'maximum': 10000,
            'minimum': 0,
            'type': 'number'
          },
          'payoutMin': {
            'description': 'Lower bound of affiliate payout per approved conversion ($). Range [0, 10000].',
            'maximum': 10000,
            'minimum': 0,
            'type': 'number'
          },
          'revenueMax': {
            'description': 'Upper bound of gross revenue per approved conversion ($). Range [0, 10000].',
            'maximum': 10000,
            'minimum': 0,
            'type': 'number'
          },
          'revenueMin': {
            'description': 'Lower bound of gross revenue per approved conversion ($). Range [0, 10000].',
            'maximum': 10000,
            'minimum': 0,
            'type': 'number'
          },
          'seed': {
            'description': 'Deterministic RNG seed. Same seed always produces byte-identical output. Range [0, 2147483647].',
            'maximum': 2147483647,
            'minimum': 0,
            'type': 'integer'
          },
          'targetCountries': {
            'description': 'ISO 3166-1 alpha-2 country codes to bias geo distribution toward. Pass empty array to use the weighted tier-1 distribution.',
            'items': { 'type': 'string' },
            'type': 'array'
          }
        },
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user wants to change any generation config knob — seed, geo clustering, approval rates, payout/revenue ranges, empty-field rate, gzip, target countries, or record count — without triggering generation. Dispatches GEN_CONFIG_CHANGE with only the supplied fields; all others remain unchanged. Supply only the knobs you want to set; omit the rest. After setting config, the user can say "generate" to trigger ingestion.',
      'name': 'set-gen-config',
      'type': 'command'
    },

    // ── LLM backend commands ────────────────────────────────────────────────

    {
      'aliases': ['use ollama', 'switch model', 'llm backend', 'turn off llm', 'use anthropic', 'use gemini'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:set-llm-backend',
        'additionalProperties': false,
        'description': 'Args for the set-llm-backend command capability.',
        'examples': [
          { 'backend': 'ollama' },
          { 'backend': 'anthropic' },
          { 'backend': 'none' }
        ],
        'properties': {
          'backend': {
            'description': 'The LLM backend to activate. Valid values: gemini-nano, gemini-api, web-llm, groq, cerebras, mistral, openrouter, anthropic, ollama, or none to disable the LLM.',
            'enum': ['gemini-nano', 'gemini-api', 'web-llm', 'groq', 'cerebras', 'mistral', 'openrouter', 'anthropic', 'ollama', 'none'],
            'type': 'string'
          }
        },
        'required': ['backend'],
        'type': 'object'
      },
      'description': 'Use when the user wants to switch the active LLM backend used for Myrm\'s own reasoning (e.g. "use ollama", "switch to anthropic", "turn off the LLM"). Dispatches SET_LLM_BACKEND. Does not configure API keys — those remain a manual step in the Config tab.',
      'name': 'set-llm-backend',
      'type': 'command'
    },

    {
      'aliases': ['recheck models', 'refresh backends', 'probe llm', 'check ollama'],
      'argsSchema': {
        '$id': 'urn:leadography:myrm:args:recheck-llm-backends',
        'additionalProperties': false,
        'description': 'Args for the recheck-llm-backends command capability. Takes no arguments.',
        'examples': [{}],
        'properties': {},
        'required': [],
        'type': 'object'
      },
      'description': 'Use when the user wants to re-probe which LLM backends are currently available/runnable (e.g. after installing Ollama or entering an API key). Dispatches RECHECK_LLM_BACKENDS so the Config tab re-checks backend status.',
      'name': 'recheck-llm-backends',
      'type': 'command'
    }

  ] as const satisfies CapabilityType[];

  /** Stable list of capability names in registry order. */
  export const names: readonly string[] = registry.map((c) => { const result = c.name; return result; });

  /** Look up a capability by name. Returns undefined when the name is not registered. */
  export function byName(name: string): CapabilityType | undefined {
    const result = registry.find((c) => {return c.name === name;});
    return result;
  }

}
