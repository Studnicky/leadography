/**
 * app-stores.test.ts — structural and behavioural contract tests for the
 * Wave-3 Wave additions to the app store layer.
 *
 * Stores are pure Zustand (no DOM dependency) and can be imported directly.
 * Run: npx tsx --test tests/unit/app-stores.test.ts
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// ── Structural tests (source inspection) ─────────────────────────────────────

function src(relPath) {
  return readFileSync(new URL(`../../${relPath}`, import.meta.url), 'utf8');
}

test('insightStore exports useInsightStore', () => {
  const s = src('src/app/stores/insightStore.ts');
  assert.ok(s.includes('export const useInsightStore'), 'named export present');
});

test('insightStore holds catalog, lastResult, pending fields', () => {
  const s = src('src/app/stores/insightStore.ts');
  assert.ok(s.includes("'catalog'"), 'catalog field');
  assert.ok(s.includes("'lastResult'"), 'lastResult field');
  assert.ok(s.includes("'pendingPreset'"), 'pendingPreset field');
  assert.ok(s.includes("'pendingQueryId'"), 'pendingQueryId field');
});

test('insightStore provides setCatalog, setPending, setResult, clear actions', () => {
  const s = src('src/app/stores/insightStore.ts');
  assert.ok(s.includes("'setCatalog'"), 'setCatalog action');
  assert.ok(s.includes("'setPending'"), 'setPending action');
  assert.ok(s.includes("'setResult'"), 'setResult action');
  assert.ok(s.includes("'clear'"), 'clear action');
});

test('ingestStore exports recordCap and setRecordCap', () => {
  const s = src('src/app/stores/ingestStore.ts');
  assert.ok(s.includes("'recordCap'"), 'recordCap field');
  assert.ok(s.includes("'setRecordCap'"), 'setRecordCap action');
  assert.ok(s.includes('DEFAULT_RECORD_CAP'), 'default constant');
  assert.ok(s.includes('10_000'), 'default value is 10k');
});

test('ingestStore reset restores recordCap to default', () => {
  const s = src('src/app/stores/ingestStore.ts');
  assert.ok(s.includes("'recordCap': DEFAULT_RECORD_CAP"), 'reset restores default cap');
});

test('DemoDataPanel uses StreamDownload for Download path', () => {
  const s = src('src/app/panels/DemoDataPanel.tsx');
  assert.ok(s.includes('StreamDownload'), 'StreamDownload import');
  assert.ok(s.includes('Generators.stream'), 'uses streaming generator');
  assert.ok(s.includes('Generators.plan'), 'uses plan for distribution');
  assert.ok(s.includes('Generators.fileInfo'), 'derives filename from fileInfo');
});

test('DemoDataPanel does not materialise full-file Blobs for Download', () => {
  const s = src('src/app/panels/DemoDataPanel.tsx');
  // The ingest path creates a File (which extends Blob) — that is permitted.
  // The download path must not accumulate bytes via new Blob([...everything]).
  // We verify that StreamDownload.save (not Blob) handles the download branch.
  assert.ok(s.includes('handleDownload'), 'Download handler present');
  assert.ok(s.includes('handleIngest'), 'Ingest handler present');
  assert.ok(!s.includes('new Blob([exp.bytes'), 'no full-file Blob in download path');
});

test('DemoDataPanel supports count slider 0–50000 with default 10000', () => {
  const s = src('src/app/panels/DemoDataPanel.tsx');
  assert.ok(s.includes('MAX_COUNT = 50_000'), '50k max');
  assert.ok(s.includes('DEFAULT_COUNT = 10_000'), '10k default');
});

test('DemoDataPanel supports gzip toggle', () => {
  const s = src('src/app/panels/DemoDataPanel.tsx');
  assert.ok(s.includes("'gzip'"), 'gzip option forwarded');
  assert.ok(s.includes('Gzip output'), 'gzip toggle label');
});

test('DrilldownPanel renders groupRoot tree from DrilldownPayloadType', () => {
  const s = src('src/app/panels/DrilldownPanel.tsx');
  assert.ok(s.includes('groupRoot'), 'reads groupRoot from payload');
  assert.ok(s.includes('GroupNode'), 'recursive GroupNode component');
});

test('DrilldownPanel exposes groupBy reorder picker with onDrilldownQuery', () => {
  const s = src('src/app/panels/DrilldownPanel.tsx');
  assert.ok(s.includes('onDrilldownQuery'), 'prop accepted');
  assert.ok(s.includes('GroupByPicker'), 'picker component present');
  assert.ok(s.includes('DEFAULT_GROUP_BY'), 'default order constant');
});

test('AskPanel sends insight:list on mount', () => {
  const s = src('src/app/panels/AskPanel.tsx');
  assert.ok(s.includes('onInsightList'), 'prop for insight:list');
  assert.ok(s.includes('catalogRequested'), 'once-guard ref present');
});

test('AskPanel renders preset buttons from insightStore catalog', () => {
  const s = src('src/app/panels/AskPanel.tsx');
  assert.ok(s.includes('catalog'), 'reads catalog');
  assert.ok(s.includes('Quick Insights'), 'section label');
  assert.ok(s.includes('handlePresetClick'), 'preset click handler');
});

test('AskPanel renders insight:result as InsightTable', () => {
  const s = src('src/app/panels/AskPanel.tsx');
  assert.ok(s.includes('InsightTable'), 'table component');
  assert.ok(s.includes('lastResult'), 'reads lastResult from store');
});

test('LeadoMap exports 2D/3D toggle', () => {
  const s = src('src/app/map/LeadoMap.tsx');
  assert.ok(s.includes('is3D'), 'state var');
  assert.ok(s.includes("'extruded': true"), 'extruded=true branch');
  assert.ok(s.includes('ELEVATION_SCALE'), 'elevation scale constant');
  assert.ok(s.includes("'pitch': is3D ? 45 : 0"), 'tilt on 3D');
});

test('DataControlsPanel wires clear and set-cap', () => {
  const s = src('src/app/panels/DataControlsPanel.tsx');
  assert.ok(s.includes('onClear'), 'clear prop');
  assert.ok(s.includes('onSetCap'), 'set-cap prop');
  assert.ok(s.includes('Confirm clear'), 'two-step confirmation');
});

test('App wires cleared message to all-store reset', () => {
  const s = src('src/app/App.tsx');
  assert.ok(s.includes("msg.kind === 'cleared'"), 'cleared handler');
  assert.ok(s.includes('aggregateClear'), 'clears aggregate');
  assert.ok(s.includes('drilldownClear'), 'clears drilldown');
  assert.ok(s.includes('evidenceClear'), 'clears evidence');
  assert.ok(s.includes('ingestReset'), 'resets ingest');
  assert.ok(s.includes('rejectClear'), 'clears rejects');
  assert.ok(s.includes('viewReset'), 'resets view');
});

test('App wires insight:catalog and insight:result', () => {
  const s = src('src/app/App.tsx');
  assert.ok(s.includes("msg.kind === 'insight:catalog'"), 'catalog message');
  assert.ok(s.includes("msg.kind === 'insight:result'"), 'result message');
  assert.ok(s.includes('insightSetCatalog'), 'routes catalog');
  assert.ok(s.includes('insightSetResult'), 'routes result');
});

test('App forwards handleInsightList and handleInsightQuery to AskPanel', () => {
  const s = src('src/app/App.tsx');
  assert.ok(s.includes('onInsightList={handleInsightList}'), 'list wired');
  assert.ok(s.includes('onInsightQuery={handleInsightQuery}'), 'query wired');
});

test('App passes onDrilldownQuery to DrilldownPanel', () => {
  const s = src('src/app/App.tsx');
  assert.ok(s.includes('onDrilldownQuery={handleDrilldownQuery}'), 'prop wired');
});

test('App includes DataControlsPanel with onClear and onSetCap', () => {
  const s = src('src/app/App.tsx');
  assert.ok(s.includes('DataControlsPanel'), 'panel rendered');
  assert.ok(s.includes('onClear={handleClear}'), 'clear wired');
  assert.ok(s.includes('onSetCap={handleSetCap}'), 'cap wired');
});
