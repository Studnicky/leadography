import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';

import { VendorVocabulary } from '../../src/app/panels/VendorVocabulary.js';
import { TaxonomyBadge } from '../../src/app/templates/vocab/TaxonomyBadge.js';
import { TaxonomyLegendRow } from '../../src/app/templates/vocab/TaxonomyLegendRow.js';
import { ExperimentAnalysisVocab } from '../../src/app/vocab/ExperimentAnalysisVocab.js';
import { SeverityVocab } from '../../src/app/vocab/SeverityVocab.js';
import { SummaryBadgeList } from '../../src/app/vocab/SummaryBadgeList.js';
import { TierVocab } from '../../src/app/vocab/TierVocab.js';

test('tier vocabulary owns order, action copy, badge classes, and legend swatches', () => {
  const tiers = TierVocab.all();
  assert.deepEqual(tiers.map((entry) => { return entry.tier; }), ['scale', 'watchlist', 'uncertain', 'poison']);
  assert.equal(TierVocab.get('poison').action, 'Suppress segment');
  assert.ok(TierVocab.get('scale').badgeClassName.includes('--tier-scale'));
  assert.equal(TierVocab.legend(null)[0]?.label, 'Scale');
  assert.deepEqual(TierVocab.resolve('watchlist', null), [255, 205, 60, 235]);
});

test('severity and experiment vocabularies expose stable orders and labels', () => {
  assert.deepEqual(SeverityVocab.all().map((entry) => { return entry.severity; }), ['critical', 'high', 'medium']);
  assert.equal(SeverityVocab.get('high').action, 'Review before scaling');
  assert.deepEqual(ExperimentAnalysisVocab.all().map((entry) => { return entry.analysis; }), ['holdout', 'landing', 'creative']);
  assert.equal(ExperimentAnalysisVocab.label('landing'), 'Landing Page Diff');
});

test('vendor vocabulary normalizes unknown and detected source states', () => {
  const unknown = VendorVocabulary.get('ambiguous');
  assert.equal(unknown.slug, 'unknown');
  assert.equal(unknown.status, 'unknown');
  assert.equal(unknown.action, 'Confirm source manually');
  assert.equal(VendorVocabulary.all()[0]?.slug, 'unknown');
});

test('vocabulary templates render badges and legend rows with selected and disabled state', () => {
  const badge = renderToStaticMarkup(React.createElement(TaxonomyBadge, { 'className': TierVocab.get('scale').badgeClassName, 'label': 'Scale', 'selected': true }));
  const row = renderToStaticMarkup(
    <TaxonomyLegendRow
      label='Critical'
      meaning={SeverityVocab.get('critical').meaning}
      action={SeverityVocab.get('critical').action}
      swatch='var(--severity-critical)'
      disabled
    />
  );

  assert.ok(badge.includes('data-selected="true"'));
  assert.ok(badge.includes('Scale'));
  assert.ok(row.includes('aria-disabled="true"'));
  assert.ok(row.includes('Investigate immediately'));
});

test('summary badge list renders taxonomy badge counts through shared utility framing', () => {
  const markup = renderToStaticMarkup(
    <SummaryBadgeList
      activeKey='scale'
      title='By tier'
      items={[{
        'badgeClassName': TierVocab.get('scale').badgeClassName,
        'count': 7,
        'hint': TierVocab.get('scale').action,
        'key': 'scale',
        'label': TierVocab.get('scale').label
      }]}
    />
  );

  assert.ok(markup.includes('By tier'));
  assert.ok(markup.includes('data-selected="true"'));
  assert.ok(markup.includes('Increase spend'));
});
