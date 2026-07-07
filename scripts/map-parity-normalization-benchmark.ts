import { performance } from 'node:perf_hooks';

import { AdapterRegistry } from '../src/adapters/AdapterRegistry.js';
import type { AdapterModule } from '../src/adapters/types/AdapterModule.js';
import type { JsonSchemaType } from '../src/coinsort/types/JsonSchemaInterface.js';

import { SchemaValidator } from '../src/coinsort/validators/SchemaValidator.js';

type SampleType = {
  readonly 'id': string;
  readonly 'row': Record<string, string>;
};

type BenchResultType = {
  readonly 'hz': number;
  readonly 'ms': number;
  readonly 'name': string;
  readonly 'rows': number;
};

const SAMPLE_ROWS: readonly SampleType[] = [
  {
    'id': 'meta',
    'row': {
      'Amount spent (USD)': '12.34',
      'Link clicks': '5',
      'Reporting starts': '2024-05-01',
      'Result indicator': 'purchase'
    }
  },
  {
    'id': 'google',
    'row': {
      'Avg. CPC': '0.42',
      'Conv. value': '31.00',
      'Cost': '12.34',
      'Day': '2024-05-01',
      'Impr.': '100'
    }
  },
  {
    'id': 'tiktok',
    'row': {
      'CPM': '2.00',
      'CTR (%)': '1.1',
      'Cost': '12.34',
      'Cost per conversion': '4.50',
      'Date': '05/01/2024'
    }
  },
  {
    'id': 'taboola',
    'row': {
      'campaign': 'cmp-1',
      'cpa_conversions': '1',
      'date': '2024-05-01 12:34:56.0',
      'spent': '12.34'
    }
  },
  {
    'id': 'everflow',
    'row': {
      'Click Date': '2024-05-01 12:34:56',
      'Conversion Date': '',
      'Conversion ID': 'conversion-1',
      'Transaction ID': 'transaction-1'
    }
  },
  {
    'id': 'tune',
    'row': {
      'Stat.conversion_status': 'approved',
      'Stat.datetime': '2024-05-01 12:34:56',
      'Stat.payout': '12.34'
    }
  },
  {
    'id': 'cake',
    'row': {
      'Approval Date': '2024-05-01T12:34:56.000Z',
      'Conversion Date': '05/01/2024',
      'Conversion Status': 'Approved',
      'Price Paid': '12.34',
      'Request Date': '2024-05-01T12:34:56.000Z'
    }
  },
  {
    'id': 'redtrack',
    'row': {
      'campaign_id': 'campaign-1',
      'clickid': 'click-1',
      'datetime': '2024-05-01T08:34:56-04:00',
      'type': 'click'
    }
  },
  {
    'id': 'hubspot',
    'row': {
      'Create Date': '2024-05-01T12:34:56Z',
      'Email Validation Status': 'true',
      'Lead Status': 'NEW',
      'Record ID': 'record-1'
    }
  },
  {
    'id': 'highlevel',
    'row': {
      'Contact Id': 'contact-1',
      'Created': '2024-05-01T12:34:56Z',
      'DND': 'false',
      'Pipeline Stage': 'New Lead'
    }
  },
  {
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
    'id': 'mailchimp',
    'row': {
      'Email Address': 'a@example.com',
      'MEMBER_RATING': '1',
      'OPTIN_TIME': '2024-05-01T12:34:56Z',
      'UNSUB_REASON': 'NORMAL'
    }
  }
];

function rowCountFromArgs(): number {
  const arg = process.argv.find((value) => {
    return value.startsWith('--rows=');
  });
  if (arg === undefined) {
    return 120_000;
  }
  const value = Number(arg.slice('--rows='.length));
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 120_000;
}

function buildBatch(rows: number): readonly SampleType[] {
  const batch: SampleType[] = [];
  for (let index = 0; index < rows; index += 1) {
    batch.push(SAMPLE_ROWS[index % SAMPLE_ROWS.length] as SampleType);
  }
  return batch;
}

function schemasById(): Record<string, JsonSchemaType> {
  const schemas: Record<string, JsonSchemaType> = {};
  for (const adapter of AdapterRegistry.all()) {
    schemas[adapter.id] = { ...adapter.detectionSchema, '$id': `urn:leadography:detection:${adapter.id}` };
  }
  return schemas;
}

function adaptersBySample(batch: readonly SampleType[]): readonly AdapterModule.Type[] {
  return batch.map((sample) => {
    const adapter = AdapterRegistry.byId({ 'id': sample.id });
    if (adapter === undefined) {
      throw new Error(`missing adapter ${sample.id}`);
    }
    return adapter;
  });
}

function bench(name: string, rows: number, fn: () => number): BenchResultType {
  const started = performance.now();
  const checksum = fn();
  const ms = performance.now() - started;
  if (checksum <= 0) {
    throw new Error(`${name} produced an invalid checksum`);
  }
  return {
    'hz': Math.round(rows / (ms / 1_000)),
    'ms': Number(ms.toFixed(3)),
    'name': name,
    'rows': rows
  };
}

function main(): void {
  const rows = rowCountFromArgs();
  const batch = buildBatch(rows);
  const adapters = adaptersBySample(batch);
  const schemas = schemasById();
  const validator = SchemaValidator.create({ 'cacheSize': 512 });

  const results = [
    bench('exact-known-adapter-map-dispatch', rows, () => {
      let checksum = 0;
      for (const sample of batch) {
        if (AdapterRegistry.byId({ 'id': sample.id }) !== undefined) {
          checksum += 1;
        }
      }
      return checksum;
    }),
    bench('shape-vector-classify', rows, () => {
      let checksum = 0;
      for (const sample of batch) {
        checksum += AdapterRegistry.classify({ 'record': sample.row }).passCount;
      }
      return checksum;
    }),
    bench('stream-prioritized-shape-classify', rows, () => {
      let checksum = 0;
      const classifier = AdapterRegistry.createClassifier();
      for (const sample of batch) {
        checksum += classifier.classify({ 'record': sample.row }).passCount;
      }
      return checksum;
    }),
    bench('schema-validator-all-adapters', rows, () => {
      let checksum = 0;
      for (const sample of batch) {
        checksum += validator.classify(sample.row, schemas).passCount;
      }
      return checksum;
    }),
    bench('exact-known-adapter-decode', rows, () => {
      let checksum = 0;
      for (let index = 0; index < batch.length; index += 1) {
        const outcome = adapters[index]?.decode({ 'row': batch[index]?.row ?? {} });
        checksum += outcome?.ok === true ? 1 : 0;
      }
      return checksum;
    }),
    bench('stream-classify-then-decode', rows, () => {
      let checksum = 0;
      const classifier = AdapterRegistry.createClassifier();
      for (const sample of batch) {
        const result = classifier.classify({ 'record': sample.row });
        const adapter = result.passCount === 1 ? AdapterRegistry.byId({ 'id': result.model }) : undefined;
        const outcome = adapter?.decode({ 'row': sample.row });
        checksum += outcome?.ok === true ? 1 : 0;
      }
      return checksum;
    })
  ];

  const schemaBaseline = results.find((result) => {
    return result.name === 'schema-validator-all-adapters';
  });
  const ratios = Object.fromEntries(results.map((result) => {
    return [
      result.name,
      schemaBaseline === undefined ? null : Number((schemaBaseline.ms / result.ms).toFixed(3))
    ];
  }));

  console.log(JSON.stringify({
    'ratiosVsSchemaValidator': ratios,
    'results': results,
    'rows': rows
  }, null, 2));
}

main();
