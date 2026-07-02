/**
 * drilldown-counters-e2e.test.ts — per-node drilldown signal-metrics coverage.
 *
 * Closes F-B-5 (drilldown tree showed only record counts, never CPL/spend/
 * approved-rate/margin). Verifies the worker's `DrilldownSerializer` computes
 * `Protocol.DrilldownCountersType` bottom-up for every node in the tree:
 *
 *   - real ingest → real pockets → real drilldown query (`WorkerQueryClient`,
 *     in-process worker harness — no mocks, no hand-authored payloads)
 *   - a parent node's counters equal the elementwise sum of its children's
 *     counters (structural invariant, checked recursively over the whole tree)
 *   - a leaf grouped by `recordType` correctly classifies its records (every
 *     click_fact / lead_fact / postback_fact / spend_fact / quality_fact leaf
 *     carries non-zero counts only in the fields that record type can produce)
 *   - a node whose children only partially cover its records (`groupOutliers:
 *     false`, some residue left in the node's own `ungrouped`) still reports
 *     the full record count — the mixed grouped+ungrouped node case
 *   - the empty-pocket fallback payload (`pocketId` not found) carries
 *     `counters.revenue: 0` now that `revenue` is part of the wire shape
 *
 * No Ollama dependency — pure ingest + query + assertion, no LLM calls.
 *
 * Run: npx tsx --test tests/unit/drilldown-counters-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { DrillDownConfigType } from '../../src/drilldown/types/index.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

import {
  buildInProcessTransport,
  buildQueryClient,
  ingestBundleWithPockets
} from '../support/inProcessWorker.js';

// ── Module-level setup: boot worker + ingest once ─────────────────────────────

const transport = await buildInProcessTransport();
const pockets = await ingestBundleWithPockets(transport, { 'count': 150, 'seed': 2024 });
const queryClient = buildQueryClient(transport);

if (pockets.length === 0) {
  throw new Error('drilldown-counters-e2e: ingest produced no pockets — check worker boot and generator');
}

/**
 * Scan pockets in descending volume order and pick the first whose real
 * drilldown query reconstructs a non-null tree. The hottest pocket can be
 * dominated by IRI collisions the graph decode path cannot reconstruct (see
 * drilldown-e2e.test.ts suite 3b) — probing avoids landing on one of those.
 */
async function findReconstructablePocket(
  candidates: readonly Protocol.GeoSegmentMetricsType[]
): Promise<Protocol.GeoSegmentMetricsType> {
  const sorted = [...candidates].sort((a, b) => b.count - a.count);
  for (const candidate of sorted) {
    const res = await queryClient.query(
      { 'drilldownConfig': { 'propertyPriority': ['recordType'] }, 'pocketId': candidate.pocketId, 'queryVariant': 'drilldown' },
      30_000
    );
    const payload = asDrilldownPayload(res.payload);
    if (payload !== null && payload.groupRoot !== null) {
      return candidate;
    }
  }
  throw new Error('drilldown-counters-e2e: no pocket reconstructed a non-null drilldown tree');
}

const targetPocket = await findReconstructablePocket(pockets);

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Narrow a query:result payload to DrilldownPayloadType via its unique field. */
function asDrilldownPayload(
  payload: Protocol.DrilldownPayloadType | Protocol.EvidencePayloadType | null
): Protocol.DrilldownPayloadType | null {
  return payload !== null && 'groupRoot' in payload ? payload : null;
}

const EMPTY_COUNTERS: Protocol.DrilldownCountersType = {
  'approvedCount': 0,
  'clickCount': 0,
  'leadCount': 0,
  'postbackCount': 0,
  'rejectedCount': 0,
  'revenue': 0,
  'spend': 0,
  'totalCount': 0
};

function sumChildCounters(children: Protocol.DrilldownGroupNodeType[]): Protocol.DrilldownCountersType {
  return children.reduce<Protocol.DrilldownCountersType>((acc, child) => ({
    'approvedCount': acc.approvedCount + child.counters.approvedCount,
    'clickCount': acc.clickCount + child.counters.clickCount,
    'leadCount': acc.leadCount + child.counters.leadCount,
    'postbackCount': acc.postbackCount + child.counters.postbackCount,
    'rejectedCount': acc.rejectedCount + child.counters.rejectedCount,
    'revenue': acc.revenue + child.counters.revenue,
    'spend': acc.spend + child.counters.spend,
    'totalCount': acc.totalCount + child.counters.totalCount
  }), EMPTY_COUNTERS);
}

/**
 * Recursively asserts, for every node with grouped children, that the node's
 * own counters equal the elementwise sum of its children's counters, and that
 * recordCount stays derived from counters.totalCount at every level.
 */
function assertParentEqualsSumOfChildren(node: Protocol.DrilldownGroupNodeType, ctx: string): void {
  assert.equal(
    node.recordCount,
    node.counters.totalCount,
    `${ctx}: node.recordCount must equal node.counters.totalCount`
  );
  if (node.grouped === null) {
    return;
  }
  const summed = sumChildCounters(node.grouped);
  assert.deepEqual(
    node.counters,
    summed,
    `${ctx}: node counters must equal the elementwise sum of its children's counters`
  );
  for (const child of node.grouped) {
    assertParentEqualsSumOfChildren(child, ctx);
  }
}

/** Per-recordType classification expectations for a leaf's counters. */
const RECORD_TYPE_EXPECTATIONS: Record<string, (counters: Protocol.DrilldownCountersType, ctx: string) => void> = {
  'click_fact': (c, ctx) => {
    assert.equal(c.clickCount, c.totalCount, `${ctx}: click_fact leaf clickCount must equal totalCount`);
    assert.equal(c.leadCount, 0, `${ctx}: click_fact leaf leadCount must be 0`);
    assert.equal(c.postbackCount, 0, `${ctx}: click_fact leaf postbackCount must be 0`);
    assert.equal(c.approvedCount, 0, `${ctx}: click_fact leaf approvedCount must be 0`);
    assert.equal(c.rejectedCount, 0, `${ctx}: click_fact leaf rejectedCount must be 0`);
    assert.equal(c.spend, 0, `${ctx}: click_fact leaf spend must be 0`);
    assert.equal(c.revenue, 0, `${ctx}: click_fact leaf revenue must be 0`);
  },
  'lead_fact': (c, ctx) => {
    assert.equal(c.leadCount, c.totalCount, `${ctx}: lead_fact leaf leadCount must equal totalCount`);
    assert.equal(c.clickCount, 0, `${ctx}: lead_fact leaf clickCount must be 0`);
    assert.equal(c.postbackCount, 0, `${ctx}: lead_fact leaf postbackCount must be 0`);
    assert.equal(c.approvedCount, 0, `${ctx}: lead_fact leaf approvedCount must be 0`);
    assert.equal(c.rejectedCount, 0, `${ctx}: lead_fact leaf rejectedCount must be 0`);
    assert.equal(c.spend, 0, `${ctx}: lead_fact leaf spend must be 0`);
    assert.equal(c.revenue, 0, `${ctx}: lead_fact leaf revenue must be 0`);
  },
  'postback_fact': (c, ctx) => {
    assert.equal(c.postbackCount, c.totalCount, `${ctx}: postback_fact leaf postbackCount must equal totalCount`);
    assert.equal(c.clickCount, 0, `${ctx}: postback_fact leaf clickCount must be 0`);
    assert.equal(c.leadCount, 0, `${ctx}: postback_fact leaf leadCount must be 0`);
    assert.equal(c.spend, 0, `${ctx}: postback_fact leaf spend must be 0`);
    assert.ok(
      c.approvedCount + c.rejectedCount <= c.totalCount,
      `${ctx}: postback_fact leaf approved+rejected must not exceed totalCount`
    );
    assert.ok(c.revenue >= 0, `${ctx}: postback_fact leaf revenue must be non-negative`);
  },
  'quality_fact': (c, ctx) => {
    assert.equal(c.clickCount, 0, `${ctx}: quality_fact leaf clickCount must be 0`);
    assert.equal(c.leadCount, 0, `${ctx}: quality_fact leaf leadCount must be 0`);
    assert.equal(c.postbackCount, 0, `${ctx}: quality_fact leaf postbackCount must be 0`);
    assert.equal(c.spend, 0, `${ctx}: quality_fact leaf spend must be 0`);
    assert.equal(c.revenue, 0, `${ctx}: quality_fact leaf revenue must be 0`);
    assert.ok(
      c.approvedCount + c.rejectedCount <= c.totalCount,
      `${ctx}: quality_fact leaf approved+rejected must not exceed totalCount`
    );
  },
  'spend_fact': (c, ctx) => {
    assert.equal(c.postbackCount, 0, `${ctx}: spend_fact leaf postbackCount must be 0`);
    assert.equal(c.leadCount, 0, `${ctx}: spend_fact leaf leadCount must be 0`);
    assert.equal(c.approvedCount, 0, `${ctx}: spend_fact leaf approvedCount must be 0`);
    assert.equal(c.rejectedCount, 0, `${ctx}: spend_fact leaf rejectedCount must be 0`);
    assert.equal(c.revenue, 0, `${ctx}: spend_fact leaf revenue must be 0`);
    assert.ok(c.clickCount >= 0, `${ctx}: spend_fact leaf clickCount must be non-negative`);
    assert.ok(c.spend >= 0, `${ctx}: spend_fact leaf spend must be non-negative`);
  }
};

// ── Suite 1: pocket-level counters carry revenue ──────────────────────────────

describe('DrilldownPayloadType.counters — revenue is part of the wire shape', () => {
  it('a real drilldown query result includes a numeric, non-negative revenue counter', async () => {
    const res = await queryClient.query(
      { 'drilldownConfig': { 'propertyPriority': ['recordType'] }, 'pocketId': targetPocket.pocketId, 'queryVariant': 'drilldown' },
      30_000
    );
    const payload = asDrilldownPayload(res.payload);
    assert.ok(payload !== null, 'drilldown query must return a DrilldownPayloadType');
    assert.equal(typeof payload.counters.revenue, 'number', 'counters.revenue must be a number');
    assert.ok(payload.counters.revenue >= 0, 'counters.revenue must be non-negative');
  });

  it('the empty-pocket fallback (unknown pocketId) reports counters.revenue: 0 and a null groupRoot', async () => {
    const res = await queryClient.query(
      { 'drilldownConfig': { 'propertyPriority': ['recordType'] }, 'pocketId': 'nonexistent-pocket-id-xyz', 'queryVariant': 'drilldown' },
      30_000
    );
    const payload = asDrilldownPayload(res.payload);
    assert.ok(payload !== null, 'even an unknown pocketId must return a DrilldownPayloadType (not null)');
    assert.deepEqual(payload.counters, EMPTY_COUNTERS, 'unknown-pocket counters must be all-zero, including revenue');
    assert.equal(payload.groupRoot, null, 'unknown-pocket groupRoot must be null');
  });
});

// ── Suite 2: per-node counters sum correctly bottom-up ─────────────────────────

describe('DrilldownSerializer — per-node counters sum bottom-up', () => {
  it('every node in a single-level (recordType) tree has counters equal to the sum of its children', async () => {
    const res = await queryClient.query(
      { 'drilldownConfig': { 'propertyPriority': ['recordType'] }, 'pocketId': targetPocket.pocketId, 'queryVariant': 'drilldown' },
      30_000
    );
    const payload = asDrilldownPayload(res.payload);
    assert.ok(payload !== null, 'drilldown query must return a DrilldownPayloadType');
    if (payload.groupRoot === null) {
      // A pocket with zero decodable records is a valid (if unlikely) outcome —
      // nothing to check in that case.
      return;
    }
    assertParentEqualsSumOfChildren(payload.groupRoot, 'single-level(recordType)');
  });

  it('every node in a two-level (platform, recordType) tree has counters equal to the sum of its children', async () => {
    const config: DrillDownConfigType = { 'maxDepth': 2, 'propertyPriority': ['platform', 'recordType'] };
    const res = await queryClient.query(
      { 'drilldownConfig': config, 'pocketId': targetPocket.pocketId, 'queryVariant': 'drilldown' },
      30_000
    );
    const payload = asDrilldownPayload(res.payload);
    assert.ok(payload !== null, 'drilldown query must return a DrilldownPayloadType');
    if (payload.groupRoot === null) {
      return;
    }
    assertParentEqualsSumOfChildren(payload.groupRoot, 'two-level(platform,recordType)');
  });
});

// ── Suite 3: leaf classification by recordType ─────────────────────────────────

describe('DrilldownSerializer — leaf counters correctly classify mixed recordType records', () => {
  it('each recordType-grouped leaf carries non-zero counts only in the fields that recordType can produce', async () => {
    const res = await queryClient.query(
      { 'drilldownConfig': { 'propertyPriority': ['recordType'] }, 'pocketId': targetPocket.pocketId, 'queryVariant': 'drilldown' },
      30_000
    );
    const payload = asDrilldownPayload(res.payload);
    assert.ok(payload !== null, 'drilldown query must return a DrilldownPayloadType');
    assert.ok(payload.groupRoot !== null, 'the target (highest-volume) pocket must have decodable records');

    const children = payload.groupRoot.grouped ?? [];
    assert.ok(children.length > 0, 'grouping the target pocket by recordType must produce at least one child node');

    let checkedAtLeastOne = false;
    for (const child of children) {
      assert.equal(child.property, 'recordType', 'each top-level child must be grouped by recordType');
      assert.ok(child.value !== null, 'each recordType group must carry a scalar string value');
      const expectation = child.value !== null ? RECORD_TYPE_EXPECTATIONS[child.value] : undefined;
      if (expectation === undefined) {
        continue;
      }
      expectation(child.counters, `recordType=${String(child.value)}`);
      checkedAtLeastOne = true;
    }
    assert.ok(checkedAtLeastOne, 'at least one child must match a known recordType classification');
  });
});

// ── Suite 4: mixed grouped+ungrouped node — full record count is preserved ────

describe('DrilldownSerializer — a node with both matched children and residual ungrouped records reports its full count', () => {
  it('groupOutliers=false on recordType (partial explicit match) preserves the same total as full auto-grouping', async () => {
    const flatRes = await queryClient.query(
      { 'drilldownConfig': { 'propertyPriority': ['recordType'] }, 'pocketId': targetPocket.pocketId, 'queryVariant': 'drilldown' },
      30_000
    );
    const flatPayload = asDrilldownPayload(flatRes.payload);
    assert.ok(flatPayload !== null, 'flat drilldown query must return a DrilldownPayloadType');
    assert.ok(flatPayload.groupRoot !== null, 'the target pocket must have decodable records');

    const flatChildren = flatPayload.groupRoot.grouped ?? [];
    assert.ok(flatChildren.length > 0, 'flat grouping must produce at least one recordType child');
    const matchValue = flatChildren[0]!.value;
    assert.ok(matchValue !== null, 'the first recordType child must carry a scalar string value');

    // Explicit rule matching only ONE recordType value, with groupOutliers=false:
    // matched records land in a grouped child, everything else lands in the root's
    // own `ungrouped` residue — exercising the mixed grouped+ungrouped node shape.
    const mixedConfig: DrillDownConfigType = {
      'rules': {
        'group': [{
          'groupOutliers': false,
          'property': 'recordType',
          'values': [{ 'match': matchValue, 'type': 'string' }]
        }]
      }
    };
    const mixedRes = await queryClient.query(
      { 'drilldownConfig': mixedConfig, 'pocketId': targetPocket.pocketId, 'queryVariant': 'drilldown' },
      30_000
    );
    const mixedPayload = asDrilldownPayload(mixedRes.payload);
    assert.ok(mixedPayload !== null, 'mixed-config drilldown query must return a DrilldownPayloadType');
    assert.ok(mixedPayload.groupRoot !== null, 'the target pocket must have decodable records under the mixed config too');

    // Both configs run against the identical underlying record fetch for the
    // same pocketId — the total record count (and counters.totalCount) must
    // match regardless of how the tree is shaped, including when the root
    // carries both a matched grouped child AND its own ungrouped residue.
    assert.equal(
      mixedPayload.groupRoot.recordCount,
      flatPayload.groupRoot.recordCount,
      'a root with both grouped children and ungrouped residue must report the same total record count as full auto-grouping'
    );
    assert.equal(
      mixedPayload.groupRoot.counters.totalCount,
      flatPayload.groupRoot.counters.totalCount,
      'a root with both grouped children and ungrouped residue must report the same total counters.totalCount as full auto-grouping'
    );
  });
});
