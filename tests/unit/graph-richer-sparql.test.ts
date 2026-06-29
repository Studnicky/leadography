/**
 * graph-richer-sparql.test.ts — proves UNION / FILTER / OPTIONAL / property
 * paths work end-to-end through N3StoreAdapter + Comunica.
 *
 * The adapter already uses the full @comunica/query-sparql-rdfjs engine;
 * these tests close the loop by verifying (a) the SparqlBuilder emits the
 * correct SPARQL for each construct and (b) Comunica executes the queries
 * correctly against a seeded in-memory N3 store.
 *
 * Seed graph:
 *   ex:Alice  rdf:type ex:Employee ; foaf:name "Alice" ; foaf:knows ex:Bob ;
 *             foaf:email "alice@example.org" .
 *   ex:Bob    rdf:type ex:Contractor ; foaf:name "Bob" ; foaf:knows ex:Carol .
 *   ex:Carol  rdf:type ex:Employee ; foaf:name "Carol" .
 *   ex:Dave   rdf:type ex:Visitor ; foaf:name "Dave" .
 *
 * Run: npx tsx --test tests/unit/graph-richer-sparql.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { N3StoreAdapter } from '../../src/graph/adapters/N3StoreAdapter.js';
import { SparqlBuilder } from '../../src/graph/sparql/SparqlBuilder.js';
import { SparqlTerm } from '../../src/graph/sparql/SparqlTerm.js';

// ── Namespace prefixes ────────────────────────────────────────────────────────

const RDF  = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const FOAF = 'http://xmlns.com/foaf/0.1/';
const EX   = 'http://example.org/';

// ── Helpers ───────────────────────────────────────────────────────────────────

function seedStore(): N3StoreAdapter {
  const adapter = new N3StoreAdapter();
  adapter.parseTurtle(`
    @prefix rdf:  <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
    @prefix foaf: <http://xmlns.com/foaf/0.1/> .
    @prefix ex:   <http://example.org/> .

    ex:Alice  rdf:type ex:Employee ;
              foaf:name "Alice" ;
              foaf:knows ex:Bob ;
              foaf:email "alice@example.org" .

    ex:Bob    rdf:type ex:Contractor ;
              foaf:name "Bob" ;
              foaf:knows ex:Carol .

    ex:Carol  rdf:type ex:Employee ;
              foaf:name "Carol" .

    ex:Dave   rdf:type ex:Visitor ;
              foaf:name "Dave" .
  `);
  return adapter;
}

function extractValues(
  data: readonly { bindings: Record<string, { value: string }> }[],
  key: string
): string[] {
  return data
    .map((row) => row.bindings[key]?.value)
    .filter((v): v is string => v !== undefined)
    .sort();
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('richer SPARQL via Comunica (UNION / FILTER / OPTIONAL / property paths)', () => {

  it('UNION: matches Employee OR Contractor, excludes Visitor', async () => {
    const adapter = seedStore();

    const query = SparqlBuilder.select({
      'variables': [SparqlTerm.variable('person'), SparqlTerm.variable('name')],
      'where': {
        'triples': [
          {
            'object':    SparqlTerm.variable('name'),
            'predicate': SparqlTerm.iri(`${FOAF}name`),
            'subject':   SparqlTerm.variable('person'),
          },
        ],
        'unions': [
          SparqlTerm.union([
            {
              'triples': [{
                'object':    SparqlTerm.iri(`${EX}Employee`),
                'predicate': SparqlTerm.iri(`${RDF}type`),
                'subject':   SparqlTerm.variable('person'),
              }],
            },
            {
              'triples': [{
                'object':    SparqlTerm.iri(`${EX}Contractor`),
                'predicate': SparqlTerm.iri(`${RDF}type`),
                'subject':   SparqlTerm.variable('person'),
              }],
            },
          ]),
        ],
      },
    });

    const result = await adapter.sparqlSelect(query);
    assert.ok(result.success, 'query should succeed');
    assert.ok(result.data !== null, 'data should be present');

    const names = extractValues(result.data, 'name');
    assert.deepEqual(names, ['Alice', 'Bob', 'Carol'], 'Employee + Contractor, not Visitor');
  });

  it('FILTER: filterStrEq restricts to matching literal', async () => {
    const adapter = seedStore();

    const query = SparqlBuilder.select({
      'variables': [SparqlTerm.variable('name')],
      'where': {
        'filters': [
          SparqlTerm.filterStrEq(SparqlTerm.variable('name'), SparqlTerm.lit('Alice')),
        ],
        'triples': [
          {
            'object':    SparqlTerm.variable('name'),
            'predicate': SparqlTerm.iri(`${FOAF}name`),
            'subject':   SparqlTerm.variable('person'),
          },
        ],
      },
    });

    const result = await adapter.sparqlSelect(query);
    assert.ok(result.success);
    assert.ok(result.data !== null);

    const names = extractValues(result.data, 'name');
    assert.deepEqual(names, ['Alice'], 'only Alice should pass the FILTER');
  });

  it('OPTIONAL: email bound for Alice, absent for others', async () => {
    const adapter = seedStore();

    const query = SparqlBuilder.select({
      'variables': [SparqlTerm.variable('name'), SparqlTerm.variable('email')],
      'where': {
        'optionals': [
          {
            'triples': [{
              'object':    SparqlTerm.variable('email'),
              'predicate': SparqlTerm.iri(`${FOAF}email`),
              'subject':   SparqlTerm.variable('person'),
            }],
          },
        ],
        'triples': [
          {
            'object':    SparqlTerm.variable('name'),
            'predicate': SparqlTerm.iri(`${FOAF}name`),
            'subject':   SparqlTerm.variable('person'),
          },
        ],
      },
    });

    const result = await adapter.sparqlSelect(query);
    assert.ok(result.success);
    assert.ok(result.data !== null);

    // All four people are returned (OPTIONAL does not filter)
    const names = extractValues(result.data, 'name');
    assert.deepEqual(names, ['Alice', 'Bob', 'Carol', 'Dave'], 'all people returned');

    // Only Alice has an email binding
    const emails = extractValues(result.data, 'email');
    assert.deepEqual(emails, ['alice@example.org'], 'only Alice has email bound');
  });

  it('property path (sequence foaf:knows/foaf:name): traverses one hop', async () => {
    const adapter = seedStore();

    const query = SparqlBuilder.select({
      'variables': [SparqlTerm.variable('name'), SparqlTerm.variable('friendName')],
      'where': {
        'triples': [
          {
            'object':    SparqlTerm.variable('name'),
            'predicate': SparqlTerm.iri(`${FOAF}name`),
            'subject':   SparqlTerm.variable('person'),
          },
          {
            'object':    SparqlTerm.variable('friendName'),
            // foaf:knows/foaf:name  ─  sequence path
            'predicate': SparqlTerm.pathSeq([
              SparqlTerm.iri(`${FOAF}knows`),
              SparqlTerm.iri(`${FOAF}name`),
            ]),
            'subject':   SparqlTerm.variable('person'),
          },
        ],
      },
    });

    const result = await adapter.sparqlSelect(query);
    assert.ok(result.success);
    assert.ok(result.data !== null);

    // Alice knows Bob (name "Bob"); Bob knows Carol (name "Carol"); Carol and Dave know nobody
    const pairs = result.data
      .map((row) => `${row.bindings['name']?.value ?? '?'}→${row.bindings['friendName']?.value ?? '?'}`)
      .sort();
    assert.deepEqual(pairs, ['Alice→Bob', 'Bob→Carol'], 'sequence path resolves one hop correctly');
  });

  it('combined: UNION + FILTER + OPTIONAL + property path in one query', async () => {
    const adapter = seedStore();

    // Query: people who are Employee OR Contractor (UNION), named Alice (FILTER),
    // optionally with email (OPTIONAL), and their foaf:knows/foaf:name friend (property path).
    const query = SparqlBuilder.select({
      'variables': [
        SparqlTerm.variable('name'),
        SparqlTerm.variable('email'),
        SparqlTerm.variable('friendName'),
      ],
      'where': {
        'filters': [
          SparqlTerm.filterStrEq(SparqlTerm.variable('name'), SparqlTerm.lit('Alice')),
        ],
        'optionals': [
          {
            'triples': [{
              'object':    SparqlTerm.variable('email'),
              'predicate': SparqlTerm.iri(`${FOAF}email`),
              'subject':   SparqlTerm.variable('person'),
            }],
          },
        ],
        'triples': [
          {
            'object':    SparqlTerm.variable('name'),
            'predicate': SparqlTerm.iri(`${FOAF}name`),
            'subject':   SparqlTerm.variable('person'),
          },
          {
            'object':    SparqlTerm.variable('friendName'),
            'predicate': SparqlTerm.pathSeq([
              SparqlTerm.iri(`${FOAF}knows`),
              SparqlTerm.iri(`${FOAF}name`),
            ]),
            'subject':   SparqlTerm.variable('person'),
          },
        ],
        'unions': [
          SparqlTerm.union([
            {
              'triples': [{
                'object':    SparqlTerm.iri(`${EX}Employee`),
                'predicate': SparqlTerm.iri(`${RDF}type`),
                'subject':   SparqlTerm.variable('person'),
              }],
            },
            {
              'triples': [{
                'object':    SparqlTerm.iri(`${EX}Contractor`),
                'predicate': SparqlTerm.iri(`${RDF}type`),
                'subject':   SparqlTerm.variable('person'),
              }],
            },
          ]),
        ],
      },
    });

    const result = await adapter.sparqlSelect(query);
    assert.ok(result.success, 'combined query should succeed');
    assert.ok(result.data !== null);
    assert.equal(result.data.length, 1, 'exactly one result row (Alice)');

    const row = result.data[0];
    assert.ok(row !== undefined);
    assert.equal(row.bindings['name']?.value, 'Alice');
    assert.equal(row.bindings['friendName']?.value, 'Bob', 'property path resolves Alice→Bob');
    assert.equal(row.bindings['email']?.value, 'alice@example.org', 'OPTIONAL email bound');
  });

  // ── filterStrEqOrUnbound ──────────────────────────────────────────────────────

  it('filterStrEqOrUnbound: emits correct SPARQL string', () => {
    const expr = SparqlTerm.filterStrEqOrUnbound(
      SparqlTerm.variable('country'),
      SparqlTerm.lit('ZZ')
    );
    assert.equal(expr.sparql, 'FILTER(!BOUND(?country) || STR(?country) = "ZZ")');
    assert.equal(expr.type, 'filterExpr');
  });

  it('filterStrEqOrUnbound: escapes hostile literal (quote + brace injection)', () => {
    const expr = SparqlTerm.filterStrEqOrUnbound(
      SparqlTerm.variable('country'),
      SparqlTerm.lit('a" ) } INJECT')
    );
    // The " must be escaped; the ) and } are not special inside "…" in SPARQL
    assert.equal(expr.sparql, 'FILTER(!BOUND(?country) || STR(?country) = "a\\" ) } INJECT")');
  });

  it('filterStrEqOrUnbound: matches absent binding (unbound branch)', async () => {
    // Seed: only Alice has a foaf:email; others are absent
    const adapter = seedStore();

    // Filter on email = "nobody@example.org" OR unbound — should match Bob, Carol, Dave
    const query = SparqlBuilder.select({
      'variables': [SparqlTerm.variable('name'), SparqlTerm.variable('email')],
      'where': {
        'filters': [
          SparqlTerm.filterStrEqOrUnbound(
            SparqlTerm.variable('email'),
            SparqlTerm.lit('nobody@example.org')  // no record has this exact value
          ),
        ],
        'optionals': [{
          'triples': [{
            'object':    SparqlTerm.variable('email'),
            'predicate': SparqlTerm.iri(`${FOAF}email`),
            'subject':   SparqlTerm.variable('person'),
          }],
        }],
        'triples': [{
          'object':    SparqlTerm.variable('name'),
          'predicate': SparqlTerm.iri(`${FOAF}name`),
          'subject':   SparqlTerm.variable('person'),
        }],
      },
    });

    const result = await adapter.sparqlSelect(query);
    assert.ok(result.success);
    assert.ok(result.data !== null);

    // Bob, Carol, Dave have no email — match !BOUND; Alice has email but it ≠ sentinel → excluded
    const names = extractValues(result.data, 'name');
    assert.deepEqual(names, ['Bob', 'Carol', 'Dave'], 'unbound branch matches absent email');
  });

  it('filterStrEqOrUnbound: matches bound value that equals the literal', async () => {
    const adapter = seedStore();

    // Filter on email = "alice@example.org" OR unbound — should match Alice (equal) + Bob/Carol/Dave (unbound)
    const query = SparqlBuilder.select({
      'variables': [SparqlTerm.variable('name'), SparqlTerm.variable('email')],
      'where': {
        'filters': [
          SparqlTerm.filterStrEqOrUnbound(
            SparqlTerm.variable('email'),
            SparqlTerm.lit('alice@example.org')
          ),
        ],
        'optionals': [{
          'triples': [{
            'object':    SparqlTerm.variable('email'),
            'predicate': SparqlTerm.iri(`${FOAF}email`),
            'subject':   SparqlTerm.variable('person'),
          }],
        }],
        'triples': [{
          'object':    SparqlTerm.variable('name'),
          'predicate': SparqlTerm.iri(`${FOAF}name`),
          'subject':   SparqlTerm.variable('person'),
        }],
      },
    });

    const result = await adapter.sparqlSelect(query);
    assert.ok(result.success);
    assert.ok(result.data !== null);

    const names = extractValues(result.data, 'name');
    assert.deepEqual(names, ['Alice', 'Bob', 'Carol', 'Dave'],
      'equal branch matches Alice; unbound branch matches the rest');
  });

  // ── filterUnbound ─────────────────────────────────────────────────────────────

  it('filterUnbound: emits correct SPARQL string', () => {
    const expr = SparqlTerm.filterUnbound(SparqlTerm.variable('device'));
    assert.equal(expr.sparql, 'FILTER(!BOUND(?device))');
    assert.equal(expr.type, 'filterExpr');
  });

  it('filterUnbound: matches only absent bindings (Bob, Carol, Dave have no email)', async () => {
    const adapter = seedStore();

    const query = SparqlBuilder.select({
      'variables': [SparqlTerm.variable('name'), SparqlTerm.variable('email')],
      'where': {
        'filters': [
          SparqlTerm.filterUnbound(SparqlTerm.variable('email')),
        ],
        'optionals': [{
          'triples': [{
            'object':    SparqlTerm.variable('email'),
            'predicate': SparqlTerm.iri(`${FOAF}email`),
            'subject':   SparqlTerm.variable('person'),
          }],
        }],
        'triples': [{
          'object':    SparqlTerm.variable('name'),
          'predicate': SparqlTerm.iri(`${FOAF}name`),
          'subject':   SparqlTerm.variable('person'),
        }],
      },
    });

    const result = await adapter.sparqlSelect(query);
    assert.ok(result.success);
    assert.ok(result.data !== null);

    // Only those with no email binding pass (Alice is excluded because she has one)
    const names = extractValues(result.data, 'name');
    assert.deepEqual(names, ['Bob', 'Carol', 'Dave'], 'filterUnbound excludes Alice who has email');
  });

  it('raw SPARQL with UNION + FILTER + OPTIONAL + property path executes via adapter', async () => {
    const adapter = seedStore();

    // Bypasses the builder — proves the Comunica engine handles all constructs
    // when the query arrives as a plain string (e.g. from a template literal).
    const rawQuery = `
      PREFIX rdf:  <${RDF}>
      PREFIX foaf: <${FOAF}>
      PREFIX ex:   <${EX}>

      SELECT ?name ?friendName ?email WHERE {
        { ?person rdf:type ex:Employee }
        UNION
        { ?person rdf:type ex:Contractor }
        ?person foaf:name ?name .
        FILTER(STR(?name) = "Bob")
        OPTIONAL { ?person foaf:email ?email }
        ?person foaf:knows/foaf:name ?friendName .
      }
    `;

    const result = await adapter.sparqlSelect(rawQuery);
    assert.ok(result.success);
    assert.ok(result.data !== null);
    assert.equal(result.data.length, 1);

    const row = result.data[0];
    assert.ok(row !== undefined);
    assert.equal(row.bindings['name']?.value, 'Bob');
    assert.equal(row.bindings['friendName']?.value, 'Carol', 'property path Bob→Carol');
    // Bob has no email — binding should be absent
    assert.equal(row.bindings['email'], undefined, 'email absent for Bob (OPTIONAL not bound)');
  });
});
