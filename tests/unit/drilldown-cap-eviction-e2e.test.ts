/**
 * drilldown-cap-eviction-e2e.test.ts — F-U-11: "No records in this pocket" is
 * definitionally impossible for a pocket whose own counters show records —
 * root-cause investigation + regression coverage for the S0 report.
 *
 * FOUR independent root causes were found and characterized (in the order
 * they were ruled in/out):
 *
 * 1. pocket scope format (the '::'-joined key from `SegmentFoldGather.pocketIdFor`,
 *    F-X-19) — RULED OUT. The worker resolves a pocket scope through the
 *    accumulator key and reads the bucket's `dimensionKey` field directly —
 *    nothing anywhere re-parses the pocketId string back into dimensions.
 *    Confirmed by this file's own under-cap
 *    control test: every non-sentinel pocket in a normal session drills
 *    correctly regardless of pocketId format.
 *
 * 2. Retention-cap eviction — CONFIRMED, real, reproduced below. The eviction
 *    itself is by design, not a bug: `activeMetrics` (the fold accumulator
 *    behind every pocket's counters/tier/score) is populated from EVERY
 *    ingested record, uncapped — but `activeSampleRecords` (the ONLY source
 *    ReifyStage ever reifies into the graph, per worker.ts's
 *    `IngestAndPost.#run`) is a single FIFO ring shared across the whole
 *    session, capped at `StageConfig.resolve().recordClamp` and trimmed with
 *    `.shift()` the moment it's pushed over cap. Once a session's total
 *    ingested records exceed the cap, whichever records get shifted out
 *    before their own upload's `ReifyStage.run(activeSampleRecords)` call
 *    never receive graph quads — ever (there is no un-reify: already-reified
 *    records survive later eviction from the ring, but never-yet-reified
 *    ones evicted before their own reify call are permanently absent from
 *    the graph). FIXED (the honesty half, not the eviction itself — decision
 *    was "honest partial drilldown, no accumulator synthesis"):
 *    Drilldown payloads return `retainedCount` (how many of the pocket's
 *    records are present in the retained row ring) alongside the existing
 *    `counters.totalCount` (the pocket's true, uncapped count) in
 *    `Protocol.DrilldownPayloadType`. `DrilldownPanel` renders whatever
 *    records WERE retained, plus `DrilldownMetrics.retentionCapBannerText`'s
 *    "Showing N of M records…" banner whenever `retainedCount < totalCount`
 *    — replacing "No records in this pocket" entirely when zero were
 *    retained, since that copy is now reserved for a pocket that is
 *    genuinely empty (root causes 3 and 4 below made that case real for the
 *    first time — before their fixes, "genuinely empty" and "evicted" were
 *    indistinguishable from a false "No records" claim).
 *
 * 3. Enrichment/schema-projection gaps — CONFIRMED, FIXED (the dominant cause:
 *    reproduces on ANY session, even trivially under cap — most likely what
 *    the live S0 report actually hit). Two distinct gaps, both in the path
 *    between "a value the fold/scorer resolved" and "a quad the graph
 *    actually has":
 *      a. `EnrichGeoNode.ts` derived `country`/`lat`/`lng`/`timezone` onto a
 *         separate `enrichment` object and (unlike `geohash`/`localHour`,
 *         which WERE already merged back) never copied them onto the flat
 *         canonical record. `ReifyStage.run`'s deferred reify calls
 *         `LeadographyRegistry.toQuads` directly on that record — bypassing
 *         `ProjectEnrichmentNode` (a graph-DAG-only node) entirely — so a
 *         derived-not-provided country/coordinate was invisible to the
 *         graph forever, even though `ScoreRecordNode` (which builds the
 *         pocket's `dimensionKey`) read the same `enrichment.country`
 *         directly and bucketed the record correctly. Fixed: `EnrichGeoNode.
 *         ts` now merges `country`/`latitude`/`longitude`/`timezone` onto
 *         `canonicalRecord`, mirroring the existing geohash precedent.
 *      b. `PostbackEntity`/`LeadEntity`/`QualityEntity`'s JSON schemas never
 *         declared a `device` property (only `ClickEntity`/`SpendEntity`
 *         did), so `LeadographyRegistry.toQuads`/`fromQuads` silently
 *         ignored `device` for those record types even when the canonical
 *         record had it directly from the source file (no derivation
 *         needed). Fixed: added the same `device` property (DevicePrimitive)
 *         already used on Click/Spend to Postback/Lead/Quality.
 *    Live measurement (99-pocket ingest, seed=808080, no cap involved):
 *    37 pockets had counters>0 but groupRoot=null before any fix; 32 after
 *    fixing (a) alone; 4 after fixing (a) and (b) together — a 99→95/99
 *    (~96%) resolution.
 *
 * 4. Unresolved-geo sentinel bucket — CONFIRMED, FIXED (completes the
 *    fix set; was the remaining 4/99 failures after root cause 3's fixes).
 *    `ScoreRecordNode.buildDimensionKey` substitutes the string sentinels
 *    'ZZ'/'000' when country/coords can't be resolved at all, but the graph
 *    represents "unresolved" as an ABSENT triple (no quad written), never
 *    the literal string '000'/'ZZ'. `DrilldownQuery.build`'s geohash pattern
 *    was a REQUIRED exact-literal-match triple with no absent-or-equals
 *    handling for this one field — even though the SPARQL layer already had
 *    purpose-built `SparqlTerm.filterStrEqOrUnbound`/`filterUnbound` helpers
 *    (their own doc comments name country/localHour/device/offerId/region as
 *    intended callers) that `DrilldownQuery.build` never wired up for
 *    geohash. Fixed: for `dk.geohash === '000'`, `DrilldownQuery.build` now
 *    OPTIONAL-binds geohash and uses `SparqlTerm.filterUnbound` to select
 *    records with no geohash triple at all, anchoring `?record` on
 *    `recordType` (required on every fact entity's `SourceBlock`) since
 *    geohash is no longer the narrowing triple in that branch. Values still
 *    flow through the same injection-safe term builders — no string concat,
 *    no `SparqlBuilder` redesign, just completing wiring the helpers were
 *    already built for.
 *
 * `StageConfig.resolve()` is monkey-patched (same precedented pattern as
 * ingest-error-surfacing-e2e.test.ts's collaborator patch) to force a small
 * `recordClamp` for the cap-eviction repro — on a real dev machine the clamp
 * is RAM-derived and floors at 10,000 (`ConfigEntity.CONFIG_DEFAULTS.
 * performance.recordClampMin`), which the live S0 report's exact numbers
 * (16,012 ingested / 10,000 retained) match precisely — but reproducing that
 * scale directly would make this test impractically slow. Only the clamp
 * value is faked; the real worker.ts, real ingest, real ReifyStage, and real
 * DrillDown engine all run unmodified throughout this file.
 *
 * Run: npx tsx --test tests/unit/drilldown-cap-eviction-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { StageConfig } from '../../src/orchestration/StageConfig.js';
import { buildInProcessTransport, buildQueryClient, ingestBundleWithPockets, sendClear } from '../support/inProcessWorker.js';

function pocketScope(pocketId: string): Protocol.DrilldownScopeType {
  return { 'kind': 'pocket', 'pocketId': pocketId };
}

test('over-cap session: reproduces both eviction shapes (fully-evicted and partially-evicted pockets) with correct retainedCount/totalCount', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const originalResolve = StageConfig.resolve;
  StageConfig.resolve = (input): StageConfig.ResolvedType => {
    return { ...originalResolve(input), 'recordClamp': 40 };
  };

  try {
    // Two-platform bundle (everflow + meta, per ingestBundleWithPockets) —
    // well over the patched 40-record clamp, and genuinely multi-upload
    // (two separate 'upload' messages), matching the live report's shape.
    const pockets = await ingestBundleWithPockets(transport, { 'count': 150, 'seed': 909090 });
    assert.ok(pockets.length > 0, 'ingest must produce at least one pocket');

    const totalRecords = pockets.reduce((sum, p) => { return sum + p.count; }, 0);
    assert.ok(
      totalRecords > 40,
      `test setup must exceed the patched 40-record clamp; got totalRecords=${String(totalRecords)}`
    );

    const queryClient = buildQueryClient(transport);
    let fullyEvictedPocket: { 'payload': Protocol.DrilldownPayloadType; 'pocketId': string } | null = null;
    let partiallyEvictedPocket: { 'payload': Protocol.DrilldownPayloadType; 'pocketId': string } | null = null;

    for (const pocket of pockets) {
      if (pocket.count === 0) { continue; }
      const result = await queryClient.query(
        { 'drilldownConfig': DrillDownConfig.DEFAULT, 'queryVariant': 'drilldown', 'scope': pocketScope(pocket.pocketId) },
        30_000
      );
      const payload = result.payload as Protocol.DrilldownPayloadType | null;
      if (payload === null) { continue; }
      if (payload.groupRoot === null && fullyEvictedPocket === null) {
        fullyEvictedPocket = { payload, 'pocketId': pocket.pocketId };
      }
      if (
        payload.groupRoot !== null &&
        payload.retainedCount > 0 &&
        payload.retainedCount < payload.counters.totalCount &&
        partiallyEvictedPocket === null
      ) {
        partiallyEvictedPocket = { payload, 'pocketId': pocket.pocketId };
      }
      if (fullyEvictedPocket !== null && partiallyEvictedPocket !== null) { break; }
    }

    assert.ok(
      fullyEvictedPocket !== null,
      'expected at least one pocket with counters.totalCount > 0 but groupRoot === null ' +
      '(records evicted from the FIFO ring before their own upload\'s reify call) — ' +
      'if this does NOT reproduce, the eviction hypothesis is wrong and needs re-examination'
    );
    if (fullyEvictedPocket !== null) {
      // F-U-11 residual 1: the panel needs retainedCount/totalCount, not just
      // groupRoot===null, to render the honest "0 of N retained" banner
      // instead of the old (now genuinely false for this case) "No records".
      assert.equal(
        fullyEvictedPocket.payload.retainedCount, 0,
        `fully-evicted pocket ${fullyEvictedPocket.pocketId} must report retainedCount=0`
      );
      assert.ok(
        fullyEvictedPocket.payload.counters.totalCount > 0,
        `fully-evicted pocket ${fullyEvictedPocket.pocketId} must still report its true (non-zero) totalCount`
      );
    }

    assert.ok(
      partiallyEvictedPocket !== null,
      'expected at least one pocket where SOME but not all records were evicted ' +
      '(0 < retainedCount < totalCount) — the panel must render the retained records ' +
      'AND show the honest partial-retention banner for this case, not just the all-or-nothing case'
    );
  } finally {
    StageConfig.resolve = originalResolve;
  }
});

test('under-cap session: every pocket — including the unresolved-geo "000"/"ZZ" sentinel bucket — drills successfully', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  // No StageConfig patch — uses this machine's real (large) resolved clamp,
  // so nothing in this small ingest is ever evicted from the ring. Any
  // failure here is NOT a cap-eviction artifact.
  const pockets = await ingestBundleWithPockets(transport, { 'count': 80, 'seed': 808080 });
  assert.ok(pockets.length > 0, 'ingest must produce at least one pocket');

  const queryClient = buildQueryClient(transport);
  // No sentinel exclusion — DrilldownQuery.build now OPTIONAL-binds geohash
  // with a filterUnbound branch for the '000'/'ZZ' bucket (F-U-11's second
  // residual, now wired), so EVERY pocket with records must drill correctly,
  // not just the ones with resolvable geo.
  const pocketsWithRecords = pockets.filter((p) => { return p.count > 0; });
  assert.ok(pocketsWithRecords.length > 0, 'test needs at least one pocket with records');

  const stillFailing: string[] = [];
  for (const pocket of pocketsWithRecords) {
    const result = await queryClient.query(
      { 'drilldownConfig': DrillDownConfig.DEFAULT, 'queryVariant': 'drilldown', 'scope': pocketScope(pocket.pocketId) },
      30_000
    );
    const payload = result.payload as Protocol.DrilldownPayloadType | null;
    if (payload === null || payload.groupRoot === null) {
      stillFailing.push(pocket.pocketId);
    }
  }

  assert.deepEqual(
    stillFailing,
    [],
    `pockets with counters>0 and resolvable geo returned groupRoot=null: ${stillFailing.join(', ')} — ` +
    'this would mean the enrichment-merge or entity-schema fix regressed'
  );
});
