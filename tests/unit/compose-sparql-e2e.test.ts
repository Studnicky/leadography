/**
 * compose-sparql-e2e.test.ts — F-Y-13 remediation: Myrm's compose-sparql
 * capability composes a real SPARQL 1.1 SELECT query and executes it against
 * the same graph store `query-graph`/insight presets use.
 *
 * Drives the real worker.ts message dispatcher via the in-process harness
 * after a real ingest, matching this repo's E2E-only style: no mocks of our
 * own deterministic code. Also exercises SparqlGuard's rejection paths
 * (UPDATE/INSERT forms, LIMIT ceiling) without requiring ingested data.
 *
 * Run: npx tsx --test tests/unit/compose-sparql-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { LeadographyIris } from '../../src/ontology/LeadographyIris.js';
import { buildInProcessTransport, ingestBundleWithPockets, sendClear } from '../support/inProcessWorker.js';

function composeSparql(
  transport: Awaited<ReturnType<typeof buildInProcessTransport>>,
  query: string
): Promise<Protocol.ComposeSparqlResultMsgType> {
  const queryId = `cs-${String(Date.now())}-${String(Math.random())}`;
  return new Promise<Protocol.ComposeSparqlResultMsgType>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error('compose-sparql:query timed out after 30 s'));
    }, 30_000);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'compose-sparql:result' && msg.queryId === queryId) {
        clearTimeout(timer);
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ 'query': query, 'queryId': queryId, 'type': 'compose-sparql:query' });
  });
}

test('compose-sparql:query counts real ingested click_fact records per platform via GROUP BY', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);
  const pockets = await ingestBundleWithPockets(transport, { 'count': 200, 'seed': 424242 });
  assert.ok(pockets.length > 0, 'ingest must produce at least one pocket to make this test meaningful');

  const query = `
SELECT ?platform (COUNT(?rec) AS ?count)
WHERE {
  GRAPH <${LeadographyIris.dataGraph}> {
    ?rec <${LeadographyIris.recordTypePred}> "click_fact" .
    ?rec <${LeadographyIris.platformPred}> ?platform .
  }
}
GROUP BY ?platform
ORDER BY DESC(?count)
LIMIT 20
`.trim();

  const result = await composeSparql(transport, query);

  assert.equal(result.error, null);
  assert.deepEqual(result.columns, ['platform', 'count']);
  assert.ok(result.rows.length > 0, 'grouping real ingested click_fact records by platform must produce at least one group');
  for (const row of result.rows) {
    assert.ok(typeof row['count'] === 'number' && row['count'] > 0, 'every group must have a positive numeric count');
    assert.ok(typeof row['platform'] === 'string' && row['platform'].length > 0);
  }
});

test('compose-sparql:query joins two predicate filters on one entity type and returns matching rows', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);
  await ingestBundleWithPockets(transport, { 'count': 150, 'seed': 424243 });

  const query = `
SELECT ?record ?platform ?device
WHERE {
  GRAPH <${LeadographyIris.dataGraph}> {
    ?record <${LeadographyIris.recordTypePred}> "click_fact" .
    ?record <${LeadographyIris.platformPred}> ?platform .
    ?record <${LeadographyIris.platformPred}> "everflow" .
    ?record <${LeadographyIris.devicePred}> ?device .
  }
}
LIMIT 50
`.trim();

  const result = await composeSparql(transport, query);

  assert.equal(result.error, null);
  assert.ok(result.columns.includes('record'));
  assert.ok(result.columns.includes('platform'));
  assert.ok(result.columns.includes('device'));
  for (const row of result.rows) {
    assert.equal(row['platform'], 'everflow', 'every returned row must match the platform filter it was queried with');
  }
});

test('compose-sparql:query with an unmatched predicate value returns zero rows, not an error', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);
  await ingestBundleWithPockets(transport, { 'count': 50, 'seed': 424244 });

  const query = `
SELECT ?record
WHERE {
  GRAPH <${LeadographyIris.dataGraph}> {
    ?record <${LeadographyIris.recordTypePred}> "click_fact" .
    ?record <${LeadographyIris.platformPred}> "urn:test:no-such-platform-value" .
  }
}
LIMIT 10
`.trim();

  const result = await composeSparql(transport, query);

  assert.equal(result.error, null);
  assert.deepEqual(result.rows, []);
});

test('compose-sparql:query rejects an INSERT DATA query instead of executing it', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const query = `INSERT DATA { GRAPH <${LeadographyIris.dataGraph}> { <urn:test:x> <urn:test:p> "y" } }`;

  const result = await composeSparql(transport, query);

  assert.notEqual(result.error, null);
  assert.match(result.error ?? '', /must start with SELECT|forbidden keyword/i);
  assert.deepEqual(result.columns, []);
  assert.deepEqual(result.rows, []);
});

test('compose-sparql:query rejects a DELETE WHERE query instead of executing it', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const query = `DELETE WHERE { GRAPH <${LeadographyIris.dataGraph}> { ?s ?p ?o } } LIMIT 10`;

  const result = await composeSparql(transport, query);

  assert.notEqual(result.error, null);
  assert.match(result.error ?? '', /must start with SELECT|forbidden keyword/i);
  assert.deepEqual(result.rows, []);
});

test('compose-sparql:query rejects a SERVICE (federated) query instead of executing it', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const query = `SELECT ?s WHERE { SERVICE <http://example.com/sparql> { ?s ?p ?o } } LIMIT 10`;

  const result = await composeSparql(transport, query);

  assert.notEqual(result.error, null);
  assert.match(result.error ?? '', /forbidden keyword "SERVICE"/i);
  assert.deepEqual(result.rows, []);
});

test('compose-sparql:query rejects a query whose LIMIT exceeds the 500 ceiling', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const query = `SELECT ?s WHERE { GRAPH <${LeadographyIris.dataGraph}> { ?s ?p ?o } } LIMIT 5000`;

  const result = await composeSparql(transport, query);

  assert.notEqual(result.error, null);
  assert.match(result.error ?? '', /LIMIT/i);
  assert.deepEqual(result.rows, []);
});

test('compose-sparql:query rejects a query missing a LIMIT clause entirely', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const query = `SELECT ?s WHERE { GRAPH <${LeadographyIris.dataGraph}> { ?s ?p ?o } }`;

  const result = await composeSparql(transport, query);

  assert.notEqual(result.error, null);
  assert.match(result.error ?? '', /LIMIT/i);
  assert.deepEqual(result.rows, []);
});

test('compose-sparql:query rejects a query that does not start with SELECT', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const query = `ASK { GRAPH <${LeadographyIris.dataGraph}> { ?s ?p ?o } }`;

  const result = await composeSparql(transport, query);

  assert.notEqual(result.error, null);
  assert.match(result.error ?? '', /must start with SELECT/i);
});

test('compose-sparql:query rejects a query exceeding the character length cap', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const padding = '?p a ?o . '.repeat(500);
  const query = `SELECT ?s WHERE { GRAPH <${LeadographyIris.dataGraph}> { ${padding} } } LIMIT 10`;

  const result = await composeSparql(transport, query);

  assert.notEqual(result.error, null);
  assert.match(result.error ?? '', /length cap/i);
});
