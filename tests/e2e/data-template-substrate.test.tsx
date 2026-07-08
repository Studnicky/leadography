import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';

import type { TableViewStateType } from '../../src/app/machine/TableViewStateType.js';

import { DataExport } from '../../src/app/lib/DataExport.js';
import { DataSort } from '../../src/app/lib/DataSort.js';
import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { ChartDataEquivalent } from '../../src/app/templates/chart/ChartDataEquivalent.js';
import { DataValueCell } from '../../src/app/templates/data/DataValueCell.js';
import { ResultWindowFooter } from '../../src/app/templates/data/ResultWindowFooter.js';
import { BottomDrawerExportRows } from '../../src/app/panels/BottomDrawerExportRows.js';
import { DrilldownExportRows } from '../../src/app/panels/DrilldownExportRows.js';
import { tableView } from '../../src/app/react/tableView.js';
import { Badge } from '../../src/app/ui/badge.js';
import { Button } from '../../src/app/ui/button.js';
import { Tabs } from '../../src/app/ui/Tabs.js';
import { TabsList } from '../../src/app/ui/TabsList.js';
import { TabsTrigger } from '../../src/app/ui/TabsTrigger.js';

test('tableView exposes defaults and dispatches resolved TanStack patches', () => {
  const events: unknown[] = [];
  const slice: TableViewStateType = tableView.defaults();
  const adapter = tableView('rejects', slice, (event) => {
    events.push(event);
  });

  adapter.onPaginationChange((previous) => {
    return { ...previous, 'pageIndex': previous.pageIndex + 1 };
  });
  adapter.onSortingChange([{ 'desc': true, 'id': 'score' }]);

  assert.deepEqual(adapter.state, {
    'columnFilters': [],
    'pagination': { 'pageIndex': 0, 'pageSize': 25 },
    'rowSelection': {},
    'sorting': []
  });
  assert.deepEqual(events, [
    { 'id': 'rejects', 'patch': { 'pagination': { 'pageIndex': 1, 'pageSize': 25 } }, 'type': 'TABLE_VIEW_CHANGED' },
    { 'id': 'rejects', 'patch': { 'sorting': [{ 'desc': true, 'id': 'score' }] }, 'type': 'TABLE_VIEW_CHANGED' }
  ]);
});

test('DataSort and DataExport preserve stable analytical table behavior', () => {
  const rows = [{ 'name': 'b', 'score': 2 }, { 'name': 'a', 'score': 1 }];
  assert.deepEqual(DataSort.by(rows, (row) => { return row.name; }, 'asc').map((row) => { return row.name; }), ['a', 'b']);
  assert.deepEqual(DataSort.nextSort(null, 'score'), { 'direction': 'asc', 'key': 'score' });
  assert.equal(DataExport.toCsv(rows, ['name', 'score']), 'name,score\r\nb,2\r\na,1');
});

test('data and chart templates render compact value, footer, and table equivalents', () => {
  const value = renderToStaticMarkup(React.createElement(DataValueCell, { 'format': 'percent', 'value': 0.125 }));
  const footer = renderToStaticMarkup(<ResultWindowFooter visibleCount={5} totalCount={12} label='lead' />);
  const chart = renderToStaticMarkup(<ChartDataEquivalent caption='Chart data' rows={[{ 'label': 'A', 'value': 3 }]} />);

  assert.ok(value.includes('12.5%'));
  assert.ok(footer.includes('5 of 12 leads'));
  assert.ok(chart.includes('<caption class="sr-only">Chart data</caption>'));
  assert.ok(chart.includes('<td'));
});

test('shared controls wrap direct text labels in shrinkable spans', () => {
  const button = renderToStaticMarkup(<Button type='button'>Long action label</Button>);
  const badge = renderToStaticMarkup(<Badge>Long status label</Badge>);
  const tab = renderToStaticMarkup(
    <Tabs defaultValue='reasoning'>
      <TabsList>
        <TabsTrigger value='reasoning'>Reasoning</TabsTrigger>
      </TabsList>
    </Tabs>
  );

  assert.ok(button.includes('min-w-0 truncate'));
  assert.ok(badge.includes('min-w-0 truncate'));
  assert.ok(tab.includes('min-w-0 truncate'));
});

test('drilldown export rows are shared by drawer actions and drilldown tables', () => {
  const rows = DrilldownExportRows.fromTree({
    'counters': { 'approvedCount': 5, 'clickCount': 10, 'leadCount': 10, 'postbackCount': 0, 'rejectedCount': 0, 'revenue': 50, 'spend': 20, 'totalCount': 10 },
    'grouped': [{
      'counters': { 'approvedCount': 2, 'clickCount': 4, 'leadCount': 4, 'postbackCount': 0, 'rejectedCount': 0, 'revenue': 25, 'spend': 8, 'totalCount': 4 },
      'grouped': [],
      'property': 'source',
      'recordCount': 4,
      'richValue': null,
      'signals': {
        'confidence': 0.75,
        'sampleSize': 4,
        'signals': {
          'cadence': 0.5,
          'contamination': 0.1,
          'delayedValue': 0.2,
          'monetization': 0.8,
          'platformTruth': 0.6,
          'suppression': 0.05,
          'validity': 0.7
        },
        'tier': 'watchlist',
        'trafficQuality': 0.65
      },
      'value': 'google'
    }],
    'property': null,
    'recordCount': 10,
    'richValue': null,
    'signals': null,
    'value': null
  });

  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    'approvedRate': 0.5,
    'cpl': 2,
    'group': 'google',
    'margin': 0.68,
    'records': 4,
    'share': 0.4,
    'signalCadence': 0.5,
    'signalConfidence': 0.75,
    'signalContamination': 0.1,
    'signalDelayedValue': 0.2,
    'signalMonetization': 0.8,
    'signalPlatformTruth': 0.6,
    'signalSampleSize': 4,
    'signalScore': 0.65,
    'signalSuppression': 0.05,
    'signalTier': 'watchlist',
    'signalValidity': 0.7,
    'spend': 8
  });
});

test('bottom drawer export rows follow the active report tab', () => {
  const state = new AppMachine().getInitialState();
  state.drilldownTree = {
    'counters': { 'approvedCount': 5, 'clickCount': 10, 'leadCount': 10, 'postbackCount': 0, 'rejectedCount': 0, 'revenue': 50, 'spend': 20, 'totalCount': 10 },
    'grouped': [{
      'counters': { 'approvedCount': 2, 'clickCount': 4, 'leadCount': 4, 'postbackCount': 0, 'rejectedCount': 0, 'revenue': 25, 'spend': 8, 'totalCount': 4 },
      'grouped': [],
      'property': 'source',
      'recordCount': 4,
      'richValue': null,
      'signals': null,
      'value': 'google'
    }],
    'property': null,
    'recordCount': 10,
    'richValue': null,
    'signals': null,
    'value': null
  };
  state.rejects = [{ 'raw': { 'source': 'google' }, 'reason': 'invalid row', 'rowIndex': 7, 'uploadId': 'upload-1' }];
  state.pockets.set('pocket-1', {
    'campaignIds': [],
    'count': 4,
    'country': 'US',
    'daypart': null,
    'device': null,
    'geoType': 'provided',
    'geohashCell': 'dr5regegr',
    'lat': 40.71,
    'lng': -74,
    'offer': null,
    'page': null,
    'pocketId': 'pocket-1',
    'sampleIris': [],
    'score': 0.8,
    'source': 'google',
    'sourceRows': [],
    'tier': 'scale'
  });

  state.ui = { ...state.ui, 'bottomTab': 'pockets' };
  assert.equal(BottomDrawerExportRows.fromState(state).filenameBase, 'pockets');
  assert.ok('pocketId' in BottomDrawerExportRows.fromState(state).rows[0]!);

  state.ui = { ...state.ui, 'bottomTab': 'rejects' };
  const rejects = BottomDrawerExportRows.fromState(state);
  assert.equal(rejects.filenameBase, 'rejects');
  assert.deepEqual(rejects.rows, [{ 'reason': 'invalid row', 'rowIndex': 7, 'source': 'google', 'uploadId': 'upload-1' }]);
});
