import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AdapterRegistry } from '../../src/adapters/AdapterRegistry.js';

type CaseType = {
  readonly 'expected': string;
  readonly 'id': string;
  readonly 'row': Record<string, string>;
};

const CASES: readonly CaseType[] = [
  {
    'expected': '2024-05-01T00:00:00.000Z',
    'id': 'google',
    'row': {
      'Cost': '$12.34',
      'Day': '2024-05-01'
    }
  },
  {
    'expected': '2024-05-01T00:00:00.000Z',
    'id': 'meta',
    'row': {
      'Amount spent (USD)': '12.34',
      'Link clicks': '5',
      'Reporting starts': '2024-05-01',
      'Result indicator': 'purchase'
    }
  },
  {
    'expected': '2024-05-01T12:34:56.000Z',
    'id': 'taboola',
    'row': {
      'campaign': 'cmp-1',
      'cpa_conversions': '1',
      'date': '2024-05-01 12:34:56.0',
      'spent': '12.34'
    }
  },
  {
    'expected': '2024-05-01T00:00:00.000Z',
    'id': 'tiktok',
    'row': {
      'Cost': '12.34',
      'Date': '05/01/2024'
    }
  },
  {
    'expected': '2024-05-01T12:34:56.000Z',
    'id': 'highlevel',
    'row': {
      'Contact Id': 'contact-1',
      'Created': '2024-05-01T12:34:56Z',
      'DND': 'false',
      'Pipeline Stage': 'New Lead'
    }
  },
  {
    'expected': '2024-05-01T00:00:00.000Z',
    'id': 'highlevel',
    'row': {
      'Contact Id': 'contact-2',
      'Created': '05/01/2024',
      'DND': 'false',
      'Pipeline Stage': 'Qualified'
    }
  },
  {
    'expected': '2024-05-01T12:34:56.000Z',
    'id': 'hubspot',
    'row': {
      'Create Date': '2024-05-01T12:34:56Z',
      'Email Validation Status': 'true',
      'Lead Status': 'NEW',
      'Record ID': 'record-1'
    }
  },
  {
    'expected': '2024-05-01T00:00:00.000Z',
    'id': 'hubspot',
    'row': {
      'Create Date': '2024-05-01',
      'Email Validation Status': 'true',
      'Lead Status': 'OPEN',
      'Record ID': 'record-2'
    }
  },
  {
    'expected': '2024-05-01T12:34:56.000Z',
    'id': 'mailchimp',
    'row': {
      'Email Address': 'a@example.com',
      'MEMBER_RATING': '1',
      'OPTIN_TIME': '2024-05-01T12:34:56Z',
      'UNSUB_REASON': 'NORMAL'
    }
  },
  {
    'expected': '2024-05-01T12:34:56.000Z',
    'id': 'klaviyo',
    'row': {
      'Email': 'a@example.com',
      'Email Marketing Consent': 'SUBSCRIBED',
      'Klaviyo ID': 'k-1',
      'Last Open': '2024-05-01T12:34:56Z',
      'Suppression Reason': 'NEWSLETTER'
    }
  },
  {
    'expected': '2024-05-01T00:00:00.000Z',
    'id': 'cake',
    'row': {
      'Approval Date': '2024-05-01T12:34:56.000Z',
      'Conversion Date': '05/01/2024',
      'Conversion Status': 'Approved',
      'Price Paid': '12.34'
    }
  },
  {
    'expected': '2024-05-01T12:34:56.000Z',
    'id': 'everflow',
    'row': {
      'Click Date': '2024-05-01 12:34:56',
      'Conversion Date': '',
      'Conversion ID': 'conversion-1',
      'Transaction ID': 'transaction-1'
    }
  },
  {
    'expected': '2024-05-01T12:34:56.000Z',
    'id': 'redtrack',
    'row': {
      'campaign_id': 'campaign-1',
      'clickid': 'click-1',
      'datetime': '2024-05-01T08:34:56-04:00',
      'type': 'click'
    }
  },
  {
    'expected': '2024-05-01T12:34:56.000Z',
    'id': 'tune',
    'row': {
      'Stat.conversion_status': 'approved',
      'Stat.datetime': '2024-05-01 12:34:56',
      'Stat.payout': '12.34'
    }
  }
] as const;

test('adapter decode normalizes timestamp fields at ingest', () => {
  for (const testCase of CASES) {
    const adapter = AdapterRegistry.byId({ 'id': testCase.id });
    assert.ok(adapter, `missing adapter ${testCase.id}`);

    const outcome = adapter.decode({ 'row': testCase.row });
    assert.equal(outcome.ok, true, `${testCase.id} decode must succeed`);
    if (outcome.ok !== true) {
      continue;
    }

    assert.equal(outcome.value['occurredAt'], testCase.expected, `${testCase.id} must normalize occurredAt`);
    assert.equal(outcome.value['occurredAtUtc'], testCase.expected, `${testCase.id} must emit occurredAtUtc during decode`);
  }
});

test('adapter decode normalizes scalar fields through schema-selected normalizers', () => {
  const google = AdapterRegistry.byId({ 'id': 'google' });
  assert.ok(google);
  const googleOutcome = google.decode({
    'row': {
      'Conv. value': '$2,345.67',
      'Cost': '$1,234.56',
      'Currency code': 'usd',
      'Day': '2024-05-01',
      'Device': 'Mobile'
    }
  });
  assert.equal(googleOutcome.ok, true);
  if (googleOutcome.ok === true) {
    assert.equal(googleOutcome.value['currency'], 'USD');
    assert.equal(googleOutcome.value['device'], 'mobile');
    assert.equal(googleOutcome.value['saleValue'], 2345.67);
    assert.equal(googleOutcome.value['spend'], 1234.56);
  }

  const highlevel = AdapterRegistry.byId({ 'id': 'highlevel' });
  assert.ok(highlevel);
  const highlevelOutcome = highlevel.decode({
    'row': {
      'Contact Id': ' contact-3 ',
      'Created': '2024-05-01T12:34:56Z',
      'DND': 'false',
      'Email Valid': 'yes',
      'Latitude': ' 38.8977 ',
      'Lead Value': '$1,234.50',
      'Longitude': ' -77.0365 ',
      'Phone Valid': '0',
      'Pipeline Stage': 'Qualified'
    }
  });
  assert.equal(highlevelOutcome.ok, true);
  if (highlevelOutcome.ok === true) {
    assert.equal(highlevelOutcome.value['emailValid'], true);
    assert.equal(highlevelOutcome.value['latitude'], 38.8977);
    assert.equal(highlevelOutcome.value['leadId'], 'contact-3');
    assert.equal(highlevelOutcome.value['longitude'], -77.0365);
    assert.equal(highlevelOutcome.value['phoneValid'], false);
    assert.equal(highlevelOutcome.value['saleValue'], 1234.5);
  }

  const everflow = AdapterRegistry.byId({ 'id': 'everflow' });
  assert.ok(everflow);
  const everflowOutcome = everflow.decode({
    'row': {
      'Click Date': '2024-05-01T12:34:56Z',
      'Conversion Date': '2024-05-01T12:35:56Z',
      'Conversion ID': 'conversion-2',
      'Payout': '$10.25',
      'Revenue': '$20.50',
      'Status': 'Declined',
      'Transaction ID': 'transaction-2'
    }
  });
  assert.equal(everflowOutcome.ok, true);
  if (everflowOutcome.ok === true) {
    assert.equal(everflowOutcome.value['payout'], 10.25);
    assert.equal(everflowOutcome.value['revenue'], 20.5);
    assert.equal(everflowOutcome.value['status'], 'rejected');
  }
});
