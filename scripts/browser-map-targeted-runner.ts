import { mkdirSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

import type { Browser, BrowserContext, ConsoleMessage, Page } from 'playwright';
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import type { PreviewServer } from 'vite';

const DEFAULT_OUT = 'docs/perf/MAP-PARITY-browser-targeted.json';
const DEFAULT_FRAME_BUDGET_OUT = 'docs/perf/MAP-PARITY-browser-frame-budget.json';
const DEFAULT_RECORD_CACHE_OUT = 'docs/perf/MAP-PARITY-browser-record-cache.json';
const DEFAULT_RELOAD_HYDRATION_OUT = 'docs/perf/MAP-PARITY-browser-reload-hydration.json';
const MAPLIBRE_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const PAGE_LOAD_TIMEOUT_MS = 45_000;
const TARGET_TIMEOUT_MS = 45_000;
const FRAME_SAMPLE_COUNT = 24;
const FRAME_SAMPLE_MAX_DURATION_MS = 5_000;
const FRAME_P95_REFERENCE_MS = 100;
const FRAME_BUDGET_2D_P95_MS = 250;
const FRAME_BUDGET_2D_MIN_SAMPLES = 12;
const FRAME_BUDGET_3D_P95_MS = 2_500;
const FRAME_BUDGET_3D_MIN_SAMPLES = 4;
const MAP_FRAME_DIAGNOSTIC_EVENT = 'leadography:map-frame-diagnostic';
const PAYLOAD_TRANSFER_BUDGET_BYTES = 20_000_000;
const VIEWPORT = { 'height': 900, 'width': 1440 };

const LOCAL_MAPLIBRE_STYLE = {
  'layers': [
    {
      'id': 'acceptance-background',
      'paint': { 'background-color': '#f3efe2' },
      'type': 'background'
    }
  ],
  'name': 'leadography-geohash-targeted-local',
  'sources': {},
  'version': 8
};

type MapModeType = '2d' | '3d';

type MapLayerDiagnosticType = {
  readonly 'geohashCoarseCellCount': number;
  readonly 'geohashCoarseEnabled': boolean;
  readonly 'geohashFineCellCount': number;
  readonly 'geohashFineEnabled': boolean;
  readonly 'frameAverageMs': number;
  readonly 'frameMaxMs': number;
  readonly 'frameMode': MapModeType | 'unknown';
  readonly 'frameOverBudgetCount': number;
  readonly 'frameP95Ms': number;
  readonly 'frameSamples': number;
  readonly 'frameSeq': number;
  readonly 'frameTimedOut': boolean;
  readonly 'layerSignatureChangeCount': number;
  readonly 'layerIds': readonly string[];
  readonly 'mode': MapModeType;
  readonly 'pickTargetId': string | null;
  readonly 'pickTargetX': number | null;
  readonly 'pickTargetY': number | null;
  readonly 'persistenceSavedAt': number | null;
  readonly 'persistenceStateVersion': number | null;
  readonly 'persistenceStatus': string;
  readonly 'pocketCount': number;
  readonly 'recordCacheHitCount': number;
  readonly 'recordCacheMax': number;
  readonly 'recordCacheMissCount': number;
  readonly 'recordCacheRequestCount': number;
  readonly 'recordCacheSize': number;
  readonly 'recordCacheTrimCount': number;
  readonly 'recordLodEnabled': boolean;
  readonly 'selectedPocketId': string | null;
  readonly 'stagePhase': string;
  readonly 'viewportCenterLng': number | null;
  readonly 'viewportLngIntervalCount': number;
  readonly 'viewportLngIntervals': string;
  readonly 'visiblePocketCount': number;
  readonly 'zoom': number | null;
};

type ConsoleEntryType = {
  readonly 'location': string;
  readonly 'text': string;
  readonly 'type': string;
};

type NetworkEntryType = {
  readonly 'method': string;
  readonly 'status': number | null;
  readonly 'type': 'failed' | 'response';
  readonly 'url': string;
};

type WorkerMessageEntryType = {
  readonly 'direction': 'inbound' | 'outbound';
  readonly 'message': unknown;
  readonly 'timeMs': number;
  readonly 'type': string;
  readonly 'workerUrl': string;
};

type ModeArtifactType = {
  readonly 'diagnostic': MapLayerDiagnosticType;
  readonly 'mode': MapModeType;
  readonly 'readyMs': number;
};

type DiagnosticSnapshotType = {
  readonly 'diagnostic': MapLayerDiagnosticType;
  readonly 'label': string;
};

type FrameStatsType = {
  readonly 'averageMs': number;
  readonly 'durationLimitMs': number;
  readonly 'label': string;
  readonly 'maxMs': number;
  readonly 'p95Ms': number;
  readonly 'referenceP95Ms': number;
  readonly 'samples': number;
  readonly 'timedOut': boolean;
};

type PayloadEntryType = {
  readonly 'encodedBodySize': number;
  readonly 'initiatorType': string;
  readonly 'name': string;
  readonly 'transferSize': number;
};

type PayloadStatsType = {
  readonly 'budgetTransferBytes': number;
  readonly 'entries': readonly PayloadEntryType[];
  readonly 'scriptTransferBytes': number;
  readonly 'stylesheetTransferBytes': number;
  readonly 'totalTransferBytes': number;
};

type TargetedMapArtifactType = {
  readonly 'console': readonly ConsoleEntryType[];
  readonly 'durationMs': number;
  readonly 'errors': readonly string[];
  readonly 'frames': readonly FrameStatsType[];
  readonly 'mapLibreStyle': 'local-geohash-targeted-style';
  readonly 'modes': readonly ModeArtifactType[];
  readonly 'network': readonly NetworkEntryType[];
  readonly 'payload': PayloadStatsType | null;
  readonly 'snapshots': readonly DiagnosticSnapshotType[];
  readonly 'viewport': typeof VIEWPORT;
  readonly 'workerMessages': readonly WorkerMessageEntryType[];
};

function outPath(): string {
  const outArg = process.argv.find((arg) => { return arg.startsWith('--out='); });
  return resolve(process.cwd(), outArg?.slice('--out='.length) ?? (frameBudgetOnly() ? DEFAULT_FRAME_BUDGET_OUT : recordCacheOnly() ? DEFAULT_RECORD_CACHE_OUT : reloadHydrationOnly() ? DEFAULT_RELOAD_HYDRATION_OUT : DEFAULT_OUT));
}

function frameBudgetOnly(): boolean {
  return process.argv.includes('--frame-budget-only');
}

function recordCacheOnly(): boolean {
  return process.argv.includes('--record-cache-only');
}

function reloadHydrationOnly(): boolean {
  return process.argv.includes('--reload-hydration-only');
}

async function startPreview(): Promise<{ readonly 'server': PreviewServer; readonly 'url': string }> {
  await build({ 'logLevel': 'error' });
  const server = await preview({
    'logLevel': 'error',
    'preview': {
      'host': '127.0.0.1',
      'port': 0,
      'strictPort': false
    }
  });
  const address = server.httpServer?.address();
  if (address === undefined || address === null || typeof address === 'string') {
    throw new Error('Vite preview did not expose a TCP listener address.');
  }
  return {
    'server': server,
    'url': `http://127.0.0.1:${(address as AddressInfo).port}/`
  };
}

async function closePreview(server: PreviewServer): Promise<void> {
  await new Promise<void>((resolvePromise, reject) => {
    server.httpServer.close((error) => {
      if (error !== undefined) {
        reject(error);
        return;
      }
      resolvePromise();
    });
  });
}

async function createBrowser(): Promise<Browser> {
  return await chromium.launch({
    'args': [
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=swiftshader'
    ],
    'headless': true
  });
}

async function createContext(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext({
    'deviceScaleFactor': 1,
    'reducedMotion': 'reduce',
    'viewport': VIEWPORT
  });
  await context.addInitScript(() => {
    window.localStorage.setItem('leadography-llm-backend', JSON.stringify({
      'expiresAt': Date.now() + 24 * 60 * 60 * 1_000,
      'value': 'none'
    }));
  });
  return context;
}

async function preparePage(context: BrowserContext, consoleEntries: ConsoleEntryType[], networkEntries: NetworkEntryType[], errors: string[]): Promise<Page> {
  const page = await context.newPage();
  await page.addInitScript(`
    (() => {
      window.__leadographyMapPerfDiagnosticsEnabled = true;
      window.__leadographyMapWorkerMessages = [];
      const record = (direction, message, workerUrl) => {
        if (message === null || typeof message !== 'object' || typeof message.type !== 'string') {
          return;
        }
        if (message.type === 'log') {
          const line = typeof message.line === 'string' ? message.line : '';
          if (!line.includes('records:viewport') && !line.includes('viewport-records')) {
            return;
          }
        } else {
          if (
            message.type !== 'pockets:geohash-lod'
            && message.type !== 'pockets:geohash-lod:result'
            && message.type !== 'aggregate:delta'
            && message.type !== 'embed:complete'
            && message.type !== 'load:complete'
            && message.type !== 'persistence:status'
            && message.type !== 'query:error'
            && message.type !== 'records:viewport'
            && message.type !== 'records:viewport:result'
            && message.type !== 'worker-send-error'
          ) {
            return;
          }
        }
        window.__leadographyMapWorkerMessages.push({
          direction,
          message,
          timeMs: Math.round(performance.now()),
          type: message.type,
          workerUrl
        });
      };
      const NativeWorker = window.Worker;
      window.Worker = class LeadographyTargetedWorker extends NativeWorker {
        constructor(url, options) {
          super(url, options);
          this.__leadographyWorkerUrl = String(url);
          this.addEventListener('message', (event) => {
            record('inbound', event.data, this.__leadographyWorkerUrl);
          });
        }
        postMessage(message, transferOrOptions) {
          record('outbound', message, this.__leadographyWorkerUrl);
          try {
            if (arguments.length > 1) {
              return super.postMessage(message, transferOrOptions);
            }
            return super.postMessage(message);
          } catch (error) {
            record('outbound', {
              message: error instanceof Error ? error.message : String(error),
              name: error instanceof Error ? error.name : 'Error',
              type: 'worker-send-error'
            }, this.__leadographyWorkerUrl);
            throw error;
          }
        }
      };
    })();
  `);
  page.setDefaultTimeout(TARGET_TIMEOUT_MS);
  page.on('console', (message: ConsoleMessage) => {
    const location = message.location();
    const entry = {
      'location': `${location.url}:${location.lineNumber}:${location.columnNumber}`,
      'text': message.text(),
      'type': message.type()
    };
    consoleEntries.push(entry);
    if (message.type() === 'error') {
      errors.push(`console error: ${entry.text}`);
    }
  });
  page.on('pageerror', (error) => {
    errors.push(`page error: ${error.message}`);
  });
  page.on('requestfailed', (request) => {
    networkEntries.push({
      'method': request.method(),
      'status': null,
      'type': 'failed',
      'url': request.url()
    });
  });
  page.on('response', (response) => {
    const url = response.url();
    if (!url.includes('/assets/') && url !== MAPLIBRE_STYLE_URL) {
      return;
    }
    networkEntries.push({
      'method': response.request().method(),
      'status': response.status(),
      'type': 'response',
      'url': url
    });
  });
  await page.route(MAPLIBRE_STYLE_URL, async (route) => {
    await route.fulfill({
      'body': JSON.stringify(LOCAL_MAPLIBRE_STYLE),
      'contentType': 'application/json',
      'status': 200
    });
  });
  return page;
}

async function readWorkerMessages(page: Page): Promise<WorkerMessageEntryType[]> {
  return await page.evaluate((): WorkerMessageEntryType[] => {
    const state = window as typeof window & { '__leadographyMapWorkerMessages'?: WorkerMessageEntryType[] };
    return state.__leadographyMapWorkerMessages ?? [];
  });
}

async function measureFrames(page: Page, label: string): Promise<FrameStatsType> {
  const sample = await page.evaluate(`
    new Promise((resolvePromise) => {
      const values = [];
      let previous = performance.now();
      const startedAt = previous;
      const tick = (now) => {
        values.push(now - previous);
        previous = now;
        if (values.length >= ${FRAME_SAMPLE_COUNT} || now - startedAt >= ${FRAME_SAMPLE_MAX_DURATION_MS}) {
          resolvePromise({
            values,
            timedOut: values.length < ${FRAME_SAMPLE_COUNT}
          });
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })
  `) as { readonly 'timedOut': boolean; readonly 'values': number[] };
  const deltas = sample.values;
  const sorted = [...deltas].sort((left, right) => { return left - right; });
  const p95Index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * 0.95) - 1));
  const average = deltas.reduce((sum, value) => { return sum + value; }, 0) / Math.max(1, deltas.length);
  const max = sorted[sorted.length - 1] ?? 0;
  const p95 = sorted[p95Index] ?? 0;
  return {
    'averageMs': Math.round(average),
    'durationLimitMs': FRAME_SAMPLE_MAX_DURATION_MS,
    'label': label,
    'maxMs': Math.round(max),
    'p95Ms': Math.round(p95),
    'referenceP95Ms': FRAME_P95_REFERENCE_MS,
    'samples': deltas.length,
    'timedOut': sample.timedOut
  };
}

async function readPayloadStats(page: Page): Promise<PayloadStatsType> {
  return await page.evaluate((budgetTransferBytes): PayloadStatsType => {
    const entries = performance.getEntriesByType('resource')
      .map((entry): PayloadEntryType => {
        const resource = entry as PerformanceResourceTiming;
        return {
          'encodedBodySize': Math.max(0, Math.round(resource.encodedBodySize)),
          'initiatorType': resource.initiatorType,
          'name': resource.name,
          'transferSize': Math.max(0, Math.round(resource.transferSize))
        };
      });
    const totalTransferBytes = entries.reduce((sum, entry) => { return sum + entry.transferSize; }, 0);
    const scriptTransferBytes = entries
      .filter((entry) => { return entry.initiatorType === 'script'; })
      .reduce((sum, entry) => { return sum + entry.transferSize; }, 0);
    const stylesheetTransferBytes = entries
      .filter((entry) => { return entry.initiatorType === 'link' || entry.name.endsWith('.css'); })
      .reduce((sum, entry) => { return sum + entry.transferSize; }, 0);
    return {
      'budgetTransferBytes': budgetTransferBytes,
      'entries': entries,
      'scriptTransferBytes': scriptTransferBytes,
      'stylesheetTransferBytes': stylesheetTransferBytes,
      'totalTransferBytes': totalTransferBytes
    };
  }, PAYLOAD_TRANSFER_BUDGET_BYTES);
}

async function selectMapMode(page: Page, mode: MapModeType): Promise<void> {
  const labels = {
    '2d': '2D map',
    '3d': '3D globe'
  } as const;
  await page.getByRole('button', { 'name': labels[mode] }).click();
}

async function readMapLayerDiagnostic(page: Page): Promise<MapLayerDiagnosticType> {
  return await page.evaluate((): MapLayerDiagnosticType => {
    const element = document.querySelector<HTMLElement>('[data-map-surface="leadography-map"]');
    if (element === null) {
      throw new Error('Map diagnostic surface is missing.');
    }
    const mode = element.getAttribute('data-map-mode');
    if (mode !== '2d' && mode !== '3d') {
      throw new Error(`Unexpected map diagnostic mode: ${String(mode)}`);
    }
    const pocketCount = Number(element.getAttribute('data-map-pocket-count') ?? '0');
    const visiblePocketCount = Number(element.getAttribute('data-map-visible-pocket-count') ?? '0');
    const geohashCoarseCellCount = Number(element.getAttribute('data-map-geohash-coarse-cell-count') ?? '0');
    const geohashFineCellCount = Number(element.getAttribute('data-map-geohash-fine-cell-count') ?? '0');
    const frameAverageMs = Number(element.getAttribute('data-map-frame-average-ms') ?? '0');
    const frameMaxMs = Number(element.getAttribute('data-map-frame-max-ms') ?? '0');
    const frameModeRaw = element.getAttribute('data-map-frame-mode') ?? 'unknown';
    const frameOverBudgetCount = Number(element.getAttribute('data-map-frame-over-budget-count') ?? '0');
    const frameP95Ms = Number(element.getAttribute('data-map-frame-p95-ms') ?? '0');
    const frameSamples = Number(element.getAttribute('data-map-frame-samples') ?? '0');
    const frameSeq = Number(element.getAttribute('data-map-frame-seq') ?? '0');
    const layerSignatureChangeCount = Number(element.getAttribute('data-map-layer-signature-change-count') ?? '0');
    const persistenceSavedAt = Number(element.getAttribute('data-map-persistence-saved-at') ?? 'NaN');
    const persistenceStateVersion = Number(element.getAttribute('data-map-persistence-state-version') ?? 'NaN');
    const pickTargetId = element.getAttribute('data-map-pick-target-id');
    const pickTargetX = Number(element.getAttribute('data-map-pick-target-x') ?? 'NaN');
    const pickTargetY = Number(element.getAttribute('data-map-pick-target-y') ?? 'NaN');
    const recordCacheHitCount = Number(element.getAttribute('data-map-record-cache-hit-count') ?? '0');
    const recordCacheMax = Number(element.getAttribute('data-map-record-cache-max') ?? '0');
    const recordCacheMissCount = Number(element.getAttribute('data-map-record-cache-miss-count') ?? '0');
    const recordCacheRequestCount = Number(element.getAttribute('data-map-record-cache-request-count') ?? '0');
    const recordCacheSize = Number(element.getAttribute('data-map-record-cache-size') ?? '0');
    const recordCacheTrimCount = Number(element.getAttribute('data-map-record-cache-trim-count') ?? '0');
    const selectedPocketId = element.getAttribute('data-map-selected-pocket-id');
    const viewportCenterLng = Number(element.getAttribute('data-map-viewport-center-lng') ?? 'NaN');
    const viewportLngIntervalCount = Number(element.getAttribute('data-map-viewport-lng-interval-count') ?? '0');
    const zoom = Number(element.getAttribute('data-map-zoom') ?? 'NaN');
    return {
      'geohashCoarseCellCount': Number.isFinite(geohashCoarseCellCount) ? geohashCoarseCellCount : 0,
      'geohashCoarseEnabled': element.getAttribute('data-map-geohash-coarse-enabled') === 'true',
      'geohashFineCellCount': Number.isFinite(geohashFineCellCount) ? geohashFineCellCount : 0,
      'geohashFineEnabled': element.getAttribute('data-map-geohash-fine-enabled') === 'true',
      'frameAverageMs': Number.isFinite(frameAverageMs) ? frameAverageMs : 0,
      'frameMaxMs': Number.isFinite(frameMaxMs) ? frameMaxMs : 0,
      'frameMode': frameModeRaw === '2d' || frameModeRaw === '3d' ? frameModeRaw : 'unknown',
      'frameOverBudgetCount': Number.isFinite(frameOverBudgetCount) ? frameOverBudgetCount : 0,
      'frameP95Ms': Number.isFinite(frameP95Ms) ? frameP95Ms : 0,
      'frameSamples': Number.isFinite(frameSamples) ? frameSamples : 0,
      'frameSeq': Number.isFinite(frameSeq) ? frameSeq : 0,
      'frameTimedOut': element.getAttribute('data-map-frame-timed-out') === 'true',
      'layerSignatureChangeCount': Number.isFinite(layerSignatureChangeCount) ? layerSignatureChangeCount : 0,
      'layerIds': (element.getAttribute('data-map-layer-ids') ?? '').split(' ').filter((id) => { return id.length > 0; }),
      'mode': mode,
      'pickTargetId': pickTargetId !== null && pickTargetId.length > 0 ? pickTargetId : null,
      'pickTargetX': Number.isFinite(pickTargetX) ? pickTargetX : null,
      'pickTargetY': Number.isFinite(pickTargetY) ? pickTargetY : null,
      'persistenceSavedAt': Number.isFinite(persistenceSavedAt) ? persistenceSavedAt : null,
      'persistenceStateVersion': Number.isFinite(persistenceStateVersion) ? persistenceStateVersion : null,
      'persistenceStatus': element.getAttribute('data-map-persistence-status') ?? 'unknown',
      'pocketCount': Number.isFinite(pocketCount) ? pocketCount : 0,
      'recordCacheHitCount': Number.isFinite(recordCacheHitCount) ? recordCacheHitCount : 0,
      'recordCacheMax': Number.isFinite(recordCacheMax) ? recordCacheMax : 0,
      'recordCacheMissCount': Number.isFinite(recordCacheMissCount) ? recordCacheMissCount : 0,
      'recordCacheRequestCount': Number.isFinite(recordCacheRequestCount) ? recordCacheRequestCount : 0,
      'recordCacheSize': Number.isFinite(recordCacheSize) ? recordCacheSize : 0,
      'recordCacheTrimCount': Number.isFinite(recordCacheTrimCount) ? recordCacheTrimCount : 0,
      'recordLodEnabled': element.getAttribute('data-map-record-lod-enabled') === 'true',
      'selectedPocketId': selectedPocketId !== null && selectedPocketId.length > 0 ? selectedPocketId : null,
      'stagePhase': element.getAttribute('data-map-stage-phase') ?? 'unknown',
      'viewportCenterLng': Number.isFinite(viewportCenterLng) ? viewportCenterLng : null,
      'viewportLngIntervalCount': Number.isFinite(viewportLngIntervalCount) ? viewportLngIntervalCount : 0,
      'viewportLngIntervals': element.getAttribute('data-map-viewport-lng-intervals') ?? '',
      'visiblePocketCount': Number.isFinite(visiblePocketCount) ? visiblePocketCount : 0,
      'zoom': Number.isFinite(zoom) ? zoom : null
    };
  });
}

function verifyGeohashLayers(mode: MapModeType, diagnostic: MapLayerDiagnosticType): void {
  const required = [
    'geohash-lod-coarse',
    'geohash-lod-fine',
    'geohash-lod-coarse-label',
    'geohash-lod-fine-label'
  ];
  const missing = required.filter((id) => { return !diagnostic.layerIds.includes(id); });
  if (diagnostic.mode !== mode) {
    throw new Error(`Expected ${mode} diagnostic, saw ${diagnostic.mode}.`);
  }
  if (diagnostic.stagePhase !== 'ready') {
    throw new Error(`${mode} map is not ready: ${diagnostic.stagePhase}.`);
  }
  if (diagnostic.pocketCount <= 0 || diagnostic.visiblePocketCount <= 0) {
    throw new Error(`${mode} map has no visible data-backed pockets.`);
  }
  if (!diagnostic.geohashCoarseEnabled || !diagnostic.geohashFineEnabled) {
    throw new Error(`${mode} geohash toggles are not both enabled.`);
  }
  if (diagnostic.geohashCoarseCellCount <= 0 || diagnostic.geohashFineCellCount <= 0) {
    throw new Error(`${mode} geohash query returned empty cells: coarse=${diagnostic.geohashCoarseCellCount}, fine=${diagnostic.geohashFineCellCount}.`);
  }
  if (missing.length > 0) {
    throw new Error(`${mode} map is missing geohash layers: ${missing.join(', ')}. Current layers: ${diagnostic.layerIds.join(', ')}.`);
  }
  const lastFill = Math.max(diagnostic.layerIds.indexOf('geohash-lod-coarse'), diagnostic.layerIds.indexOf('geohash-lod-fine'));
  const firstLabel = Math.min(diagnostic.layerIds.indexOf('geohash-lod-coarse-label'), diagnostic.layerIds.indexOf('geohash-lod-fine-label'));
  if (firstLabel <= lastFill) {
    throw new Error(`${mode} geohash labels render below geohash fills.`);
  }
}

function verifyLayerSignatureBudget(before: MapLayerDiagnosticType, after: MapLayerDiagnosticType, maxDelta: number, label: string): void {
  const delta = after.layerSignatureChangeCount - before.layerSignatureChangeCount;
  if (delta < 0 || delta > maxDelta) {
    throw new Error(`${label} changed the layer signature ${delta} times; expected 0..${maxDelta}. Before=${JSON.stringify(before)} After=${JSON.stringify(after)}`);
  }
}

function verifyRecordCacheBounds(diagnostic: MapLayerDiagnosticType): void {
  if (diagnostic.recordCacheMax <= 0) {
    throw new Error(`Record cache max is not exposed: ${JSON.stringify(diagnostic)}`);
  }
  if (diagnostic.recordCacheSize > diagnostic.recordCacheMax) {
    throw new Error(`Record cache exceeded max size: ${diagnostic.recordCacheSize} > ${diagnostic.recordCacheMax}.`);
  }
  if (diagnostic.recordCacheMissCount < diagnostic.recordCacheRequestCount) {
    throw new Error(`Record cache misses cannot be lower than worker requests: misses=${diagnostic.recordCacheMissCount}, requests=${diagnostic.recordCacheRequestCount}.`);
  }
  if (diagnostic.recordCacheTrimCount < 0 || diagnostic.recordCacheHitCount < 0) {
    throw new Error(`Record cache counters are invalid: ${JSON.stringify(diagnostic)}`);
  }
}

async function clickDpad(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { 'name': name }).click();
  await page.waitForTimeout(280);
}

async function waitForRecordCacheAfterRequest(
  page: Page,
  requireInsertion: boolean,
  diagnostic: MapLayerDiagnosticType
): Promise<MapLayerDiagnosticType> {
  let observedDiagnostic = diagnostic;
  for (let waitAttempt = 0; waitAttempt < 40; waitAttempt += 1) {
    const pendingDiagnostic = await readMapLayerDiagnostic(page);
    verifyRecordCacheBounds(pendingDiagnostic);
    observedDiagnostic = pendingDiagnostic;
    if (pendingDiagnostic.recordCacheSize > 0) {
      return pendingDiagnostic;
    }
    await page.waitForTimeout(500);
  }
  if (requireInsertion) {
    const messages = await readWorkerMessages(page);
    throw new Error(`Record cache request did not produce a cached result. Diagnostic: ${JSON.stringify(observedDiagnostic)} Worker messages: ${JSON.stringify(messages)}`);
  }
  return observedDiagnostic;
}

async function verifyRecordCacheBehavior(page: Page, requireInsertion: boolean): Promise<MapLayerDiagnosticType> {
  await selectMapMode(page, '2d');
  await waitForRenderer(page, '2d');
  await clickDpad(page, 'Fit all data');
  let target = await revealPickTarget(page);
  let surfaceBox = await page.locator('[data-map-surface="leadography-map"]').boundingBox();
  if (surfaceBox === null || target.pickTargetX === null || target.pickTargetY === null) {
    throw new Error(`Cannot center record-cache target. Diagnostic: ${JSON.stringify(target)}`);
  }
  let targetX = surfaceBox.x + target.pickTargetX;
  let targetY = surfaceBox.y + target.pickTargetY;
  let requestBaseline = 0;
  await page.mouse.move(targetX, targetY);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await page.mouse.wheel(0, -2_400);
    await page.waitForTimeout(750);
    const diagnostic = await readMapLayerDiagnostic(page);
    verifyRecordCacheBounds(diagnostic);
    if (
      diagnostic.recordCacheRequestCount > requestBaseline
      && diagnostic.recordLodEnabled
      && diagnostic.visiblePocketCount > 0
    ) {
      return await waitForRecordCacheAfterRequest(page, requireInsertion, diagnostic);
    }
    if (diagnostic.recordCacheRequestCount > requestBaseline) {
      requestBaseline = diagnostic.recordCacheRequestCount;
    }
    if (diagnostic.visiblePocketCount === 0) {
      await clickDpad(page, 'Fit all data');
      await page.waitForTimeout(1_500);
      requestBaseline = (await readMapLayerDiagnostic(page)).recordCacheRequestCount;
      target = await revealPickTarget(page);
      surfaceBox = await page.locator('[data-map-surface="leadography-map"]').boundingBox();
      if (surfaceBox === null || target.pickTargetX === null || target.pickTargetY === null) {
        throw new Error(`Cannot reacquire record-cache target. Diagnostic: ${JSON.stringify(target)}`);
      }
      targetX = surfaceBox.x + target.pickTargetX;
      targetY = surfaceBox.y + target.pickTargetY;
      await page.mouse.move(targetX, targetY);
      continue;
    }
    if (diagnostic.recordLodEnabled) {
      for (let waitAttempt = 0; waitAttempt < 12; waitAttempt += 1) {
        await page.waitForTimeout(500);
        const pendingDiagnostic = await readMapLayerDiagnostic(page);
        verifyRecordCacheBounds(pendingDiagnostic);
        if (
          pendingDiagnostic.recordCacheRequestCount > requestBaseline
          && pendingDiagnostic.recordLodEnabled
          && pendingDiagnostic.visiblePocketCount > 0
        ) {
          return await waitForRecordCacheAfterRequest(page, requireInsertion, pendingDiagnostic);
        }
        if (pendingDiagnostic.recordCacheRequestCount > requestBaseline) {
          requestBaseline = pendingDiagnostic.recordCacheRequestCount;
        }
        if (!pendingDiagnostic.recordLodEnabled || pendingDiagnostic.visiblePocketCount === 0) {
          break;
        }
      }
    }
  }
  const diagnostic = await readMapLayerDiagnostic(page);
  verifyRecordCacheBounds(diagnostic);
  if (diagnostic.recordCacheRequestCount > 0) {
    if (requireInsertion) {
      const messages = await readWorkerMessages(page);
      throw new Error(`Record cache request did not populate the cache. Diagnostic: ${JSON.stringify(diagnostic)} Worker messages: ${JSON.stringify(messages)}`);
    }
    return diagnostic;
  }
  throw new Error(`Record cache did not receive a viewport-record request after zooming into the record LOD band: ${JSON.stringify(diagnostic)}`);
}

async function verifyRecordCacheOnly(page: Page, snapshots: DiagnosticSnapshotType[]): Promise<void> {
  await selectMapMode(page, '2d');
  await waitForRenderer(page, '2d');
  snapshots.push({ 'diagnostic': await readMapLayerDiagnostic(page), 'label': 'record-cache-after-demo-load' });
  const diagnostic = await verifyRecordCacheBehavior(page, true);
  snapshots.push({ 'diagnostic': diagnostic, 'label': 'record-cache-inserted' });
  const messages = await readWorkerMessages(page);
  const outbound = messages.find((message) => { return message.direction === 'outbound' && message.type === 'records:viewport'; });
  const inbound = messages.find((message) => { return message.direction === 'inbound' && message.type === 'records:viewport:result'; });
  const sendError = messages.find((message) => { return message.type === 'worker-send-error'; });
  if (sendError !== undefined) {
    throw new Error(`records:viewport postMessage failed: ${JSON.stringify(sendError)}`);
  }
  if (outbound === undefined) {
    throw new Error(`records:viewport request was not sent. Messages: ${JSON.stringify(messages)}`);
  }
  if (inbound === undefined) {
    throw new Error(`records:viewport result was not received. Messages: ${JSON.stringify(messages)}`);
  }
}

async function verifyAntimeridianPan(page: Page): Promise<MapLayerDiagnosticType> {
  await selectMapMode(page, '2d');
  await waitForRenderer(page, '2d');
  await clickDpad(page, 'Fit all data');
  await clickDpad(page, 'Zoom in');
  await clickDpad(page, 'Zoom in');
  const directions = ['Pan right', 'Pan left'] as const;
  for (const direction of directions) {
    for (let attempt = 0; attempt < 34; attempt += 1) {
      await clickDpad(page, direction);
      const diagnostic = await readMapLayerDiagnostic(page);
      if (diagnostic.viewportLngIntervalCount > 1) {
        if (diagnostic.mode !== '2d' || diagnostic.stagePhase !== 'ready' || diagnostic.visiblePocketCount <= 0) {
          throw new Error(`Antimeridian pan split the viewport but broke map readiness: ${JSON.stringify(diagnostic)}`);
        }
        if (!diagnostic.viewportLngIntervals.includes('-180.000000') || !diagnostic.viewportLngIntervals.includes('180.000000')) {
          throw new Error(`Antimeridian split intervals do not preserve both world edges: ${diagnostic.viewportLngIntervals}`);
        }
        return diagnostic;
      }
    }
    await clickDpad(page, 'Fit all data');
    await clickDpad(page, 'Zoom in');
    await clickDpad(page, 'Zoom in');
  }
  throw new Error(`2D D-pad panning did not produce split antimeridian longitude intervals. Last diagnostic: ${JSON.stringify(await readMapLayerDiagnostic(page))}`);
}

async function revealPickTarget(page: Page): Promise<MapLayerDiagnosticType> {
  const surface = page.locator('[data-map-surface="leadography-map"]');
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const diagnostic = await readMapLayerDiagnostic(page);
    if (diagnostic.pickTargetId !== null && diagnostic.pickTargetX !== null && diagnostic.pickTargetY !== null) {
      return diagnostic;
    }
    const box = await surface.boundingBox();
    if (box === null) {
      throw new Error('Map surface has no bounding box for pick-target reveal.');
    }
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -900);
    await page.waitForTimeout(350);
  }
  throw new Error(`No real pocket pick target became visible. Last diagnostic: ${JSON.stringify(await readMapLayerDiagnostic(page))}`);
}

async function verifyPocketPicking(page: Page): Promise<MapLayerDiagnosticType> {
  await selectMapMode(page, '2d');
  await waitForRenderer(page, '2d');
  await clickDpad(page, 'Fit all data');
  const target = await revealPickTarget(page);
  const surfaceBox = await page.locator('[data-map-surface="leadography-map"]').boundingBox();
  if (surfaceBox === null || target.pickTargetX === null || target.pickTargetY === null || target.pickTargetId === null) {
    throw new Error(`Cannot click map pick target. Diagnostic: ${JSON.stringify(target)}`);
  }
  await page.mouse.click(surfaceBox.x + target.pickTargetX, surfaceBox.y + target.pickTargetY);
  await page.waitForFunction((expectedPocketId) => {
    const element = document.querySelector<HTMLElement>('[data-map-surface="leadography-map"]');
    if (element === null) {
      return false;
    }
    const layerIds = (element.getAttribute('data-map-layer-ids') ?? '').split(' ');
    return element.getAttribute('data-map-selected-pocket-id') === expectedPocketId
      && layerIds.includes('pocket-highlight');
  }, target.pickTargetId);
  const diagnostic = await readMapLayerDiagnostic(page);
  if (diagnostic.selectedPocketId !== target.pickTargetId) {
    throw new Error(`Map pick selected ${String(diagnostic.selectedPocketId)} instead of ${target.pickTargetId}.`);
  }
  if (!diagnostic.layerIds.includes('pocket-highlight')) {
    throw new Error(`Map pick selected a pocket without installing the highlight layer. Layers: ${diagnostic.layerIds.join(', ')}.`);
  }
  return diagnostic;
}

async function waitForRenderer(page: Page, mode: MapModeType): Promise<void> {
  await page.waitForFunction((targetMode) => {
    const canvases = Array.from(document.querySelectorAll('canvas'));
    const visibleCanvases = canvases.filter((canvas) => {
      const rect = canvas.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const mapLibreCanvases = canvases.filter((canvas) => { return canvas.classList.contains('maplibregl-canvas'); });
    if (targetMode === '2d') {
      return visibleCanvases.length > 0 && mapLibreCanvases.length > 0;
    }
    return visibleCanvases.length > 0 && mapLibreCanvases.length === 0;
  }, mode);
}

async function loadDemoData(page: Page): Promise<void> {
  await page.getByRole('button', { 'name': /Try it (now|better) — add (sample|more) data/u }).click();
  await page.waitForFunction(() => {
    const element = document.querySelector<HTMLElement>('[data-map-surface="leadography-map"]');
    if (element === null) {
      return false;
    }
    const pocketCount = Number(element.getAttribute('data-map-pocket-count') ?? '0');
    return element.getAttribute('data-map-stage-phase') === 'ready' && Number.isFinite(pocketCount) && pocketCount > 0;
  });
}

async function waitForPersistenceStatus(page: Page, status: string): Promise<MapLayerDiagnosticType> {
  await page.waitForFunction((targetStatus) => {
    const element = document.querySelector<HTMLElement>('[data-map-surface="leadography-map"]');
    return element?.getAttribute('data-map-persistence-status') === targetStatus;
  }, status, { 'timeout': 120_000 });
  return await readMapLayerDiagnostic(page);
}

async function waitForHydratedMap(page: Page): Promise<MapLayerDiagnosticType> {
  await page.waitForFunction(() => {
    const element = document.querySelector<HTMLElement>('[data-map-surface="leadography-map"]');
    if (element === null) { return false; }
    const pocketCount = Number(element.getAttribute('data-map-pocket-count') ?? '0');
    const visiblePocketCount = Number(element.getAttribute('data-map-visible-pocket-count') ?? '0');
    return element.getAttribute('data-map-stage-phase') === 'ready'
      && element.getAttribute('data-map-persistence-status') === 'restored'
      && Number.isFinite(pocketCount)
      && pocketCount > 0
      && Number.isFinite(visiblePocketCount)
      && visiblePocketCount > 0;
  }, undefined, { 'timeout': 120_000 });
  return await readMapLayerDiagnostic(page);
}

async function verifyReloadHydration(page: Page, snapshots: DiagnosticSnapshotType[]): Promise<WorkerMessageEntryType[]> {
  const persisted = await waitForPersistenceStatus(page, 'persisted');
  if (persisted.persistenceSavedAt === null || persisted.persistenceStateVersion === null) {
    throw new Error(`Persistence metadata is missing before reload: ${JSON.stringify(persisted)}`);
  }
  snapshots.push({ 'diagnostic': persisted, 'label': 'before-reload-persisted' });
  await page.reload({ 'timeout': PAGE_LOAD_TIMEOUT_MS, 'waitUntil': 'domcontentloaded' });
  await selectMapMode(page, '2d');
  await waitForRenderer(page, '2d');
  const restored = await waitForHydratedMap(page);
  if (restored.persistenceSavedAt !== persisted.persistenceSavedAt) {
    throw new Error(`Reload hydration savedAt mismatch: before=${persisted.persistenceSavedAt} after=${restored.persistenceSavedAt}. Diagnostic: ${JSON.stringify(restored)}`);
  }
  if (restored.persistenceStateVersion !== persisted.persistenceStateVersion) {
    throw new Error(`Reload hydration stateVersion mismatch: before=${persisted.persistenceStateVersion} after=${restored.persistenceStateVersion}. Diagnostic: ${JSON.stringify(restored)}`);
  }
  snapshots.push({ 'diagnostic': restored, 'label': 'after-reload-restored' });
  const messages = await readWorkerMessages(page);
  const restoredMessage = messages.find((message) => {
    if (message.direction !== 'inbound' || message.type !== 'persistence:status') { return false; }
    const payload = message.message as { readonly 'status'?: unknown };
    return payload.status === 'restored';
  });
  const loadComplete = messages.find((message) => { return message.direction === 'inbound' && message.type === 'load:complete'; });
  if (restoredMessage === undefined) {
    throw new Error(`Reload did not emit persistence restored status. Messages: ${JSON.stringify(messages)}`);
  }
  if (loadComplete === undefined) {
    throw new Error(`Reload did not emit load:complete from hydrated snapshot. Messages: ${JSON.stringify(messages)}`);
  }
  return messages;
}

function enforceFrameBudget(stats: FrameStatsType, minSamples: number, maxP95Ms: number): void {
  if (stats.samples < minSamples) {
    throw new Error(`${stats.label} collected ${stats.samples} frame samples; expected at least ${minSamples}. Stats: ${JSON.stringify(stats)}`);
  }
  if (stats.p95Ms > maxP95Ms) {
    throw new Error(`${stats.label} exceeded hard frame budget: p95=${stats.p95Ms}ms > ${maxP95Ms}ms. Stats: ${JSON.stringify(stats)}`);
  }
}

function diagnosticFrameStats(diagnostic: MapLayerDiagnosticType, label: string, maxP95Ms: number): FrameStatsType {
  return {
    'averageMs': diagnostic.frameAverageMs,
    'durationLimitMs': FRAME_SAMPLE_MAX_DURATION_MS,
    'label': label,
    'maxMs': diagnostic.frameMaxMs,
    'p95Ms': diagnostic.frameP95Ms,
    'referenceP95Ms': maxP95Ms,
    'samples': diagnostic.frameSamples,
    'timedOut': diagnostic.frameTimedOut
  };
}

async function waitForLayerQuiet(page: Page, mode: MapModeType): Promise<void> {
  const timeoutAt = performance.now() + 10_000;
  let previous = await readMapLayerDiagnostic(page);
  while (performance.now() < timeoutAt) {
    await page.waitForTimeout(750);
    const next = await readMapLayerDiagnostic(page);
    const sameMode = next.mode === mode;
    const sameSignatureCount = next.layerSignatureChangeCount === previous.layerSignatureChangeCount;
    const sameLayerIds = next.layerIds.join(' ') === previous.layerIds.join(' ');
    if (sameMode && sameSignatureCount && sameLayerIds) {
      return;
    }
    previous = next;
  }
  throw new Error(`${mode} map layers did not reach a quiet period before frame diagnostics.`);
}

async function waitForFrameDiagnostic(
  page: Page,
  mode: MapModeType,
  label: string,
  minSamples: number,
  maxP95Ms: number
): Promise<{ readonly 'diagnostic': MapLayerDiagnosticType; readonly 'stats': FrameStatsType }> {
  await waitForLayerQuiet(page, mode);
  const baseline = await readMapLayerDiagnostic(page);
  await page.waitForTimeout(500);
  await page.evaluate((eventName) => {
    window.dispatchEvent(new Event(eventName));
  }, MAP_FRAME_DIAGNOSTIC_EVENT);
  await page.waitForFunction((args) => {
    const element = document.querySelector<HTMLElement>('[data-map-surface="leadography-map"]');
    if (element === null) { return false; }
    const samples = Number(element.getAttribute('data-map-frame-samples') ?? '0');
    const seq = Number(element.getAttribute('data-map-frame-seq') ?? '0');
    return element.getAttribute('data-map-mode') === args.mode
      && element.getAttribute('data-map-frame-mode') === args.mode
      && Number.isFinite(samples)
      && samples >= args.minSamples
      && Number.isFinite(seq)
      && seq > args.baselineSeq;
  }, { 'baselineSeq': baseline.frameSeq, 'minSamples': minSamples, 'mode': mode });
  const diagnostic = await readMapLayerDiagnostic(page);
  if (diagnostic.frameMode !== mode) {
    throw new Error(`${label} collected ${diagnostic.frameMode} diagnostics while ${mode} was expected: ${JSON.stringify(diagnostic)}`);
  }
  const stats = diagnosticFrameStats(diagnostic, label, maxP95Ms);
  enforceFrameBudget(stats, minSamples, maxP95Ms);
  return { 'diagnostic': diagnostic, 'stats': stats };
}

async function verifyFrameBudgetOnly(page: Page, snapshots: DiagnosticSnapshotType[]): Promise<FrameStatsType[]> {
  await enableGeohashControls(page);
  await verifyMode(page, '2d', snapshots);
  const twoDimensionalFrames = await waitForFrameDiagnostic(page, '2d', '2d-hard-frame-budget', FRAME_BUDGET_2D_MIN_SAMPLES, FRAME_BUDGET_2D_P95_MS);
  await verifyMode(page, '3d', snapshots);
  const threeDimensionalFrames = await waitForFrameDiagnostic(page, '3d', '3d-hard-frame-budget', FRAME_BUDGET_3D_MIN_SAMPLES, FRAME_BUDGET_3D_P95_MS);
  snapshots.push({ 'diagnostic': twoDimensionalFrames.diagnostic, 'label': '2d-frame-budget-diagnostic' });
  snapshots.push({ 'diagnostic': threeDimensionalFrames.diagnostic, 'label': '3d-frame-budget-diagnostic' });
  return [twoDimensionalFrames.stats, threeDimensionalFrames.stats];
}

async function openEncodingsLegend(page: Page): Promise<void> {
  const showLegendButton = page.getByRole('button', { 'name': 'Show map legend' });
  if (await showLegendButton.count() > 0) {
    await showLegendButton.click();
  }
  await page.getByRole('tab', { 'name': 'Encodings' }).click();
}

async function enableGeohashControls(page: Page): Promise<void> {
  await openEncodingsLegend(page);
  for (const name of ['Coarse cells', 'Fine cells']) {
    const control = page.getByRole('switch', { 'name': name });
    if (await control.getAttribute('aria-checked') !== 'true') {
      await control.click();
    }
  }
  await page.waitForFunction(() => {
    const element = document.querySelector<HTMLElement>('[data-map-surface="leadography-map"]');
    return element?.getAttribute('data-map-geohash-coarse-enabled') === 'true'
      && element.getAttribute('data-map-geohash-fine-enabled') === 'true';
  });
}

async function verifyMode(page: Page, mode: MapModeType, snapshots: DiagnosticSnapshotType[]): Promise<ModeArtifactType> {
  const startedAt = performance.now();
  await selectMapMode(page, mode);
  await waitForRenderer(page, mode);
  try {
    await page.waitForFunction(() => {
      const element = document.querySelector<HTMLElement>('[data-map-surface="leadography-map"]');
      if (element === null) {
        return false;
      }
      const layerIds = (element.getAttribute('data-map-layer-ids') ?? '').split(' ');
      return layerIds.includes('geohash-lod-coarse')
        && layerIds.includes('geohash-lod-fine')
        && layerIds.includes('geohash-lod-coarse-label')
        && layerIds.includes('geohash-lod-fine-label');
    });
  } catch (error) {
    const diagnostic = await readMapLayerDiagnostic(page);
    snapshots.push({ 'diagnostic': diagnostic, 'label': `${mode}-geohash-layer-timeout` });
    throw new Error(`${mode} geohash layers did not install before timeout. Diagnostic: ${JSON.stringify(diagnostic)}`, { 'cause': error });
  }
  const diagnostic = await readMapLayerDiagnostic(page);
  snapshots.push({ 'diagnostic': diagnostic, 'label': `${mode}-geohash-layer-ready` });
  verifyGeohashLayers(mode, diagnostic);
  return {
    'diagnostic': diagnostic,
    'mode': mode,
    'readyMs': Math.round(performance.now() - startedAt)
  };
}

function writeArtifact(target: string, artifact: TargetedMapArtifactType): void {
  mkdirSync(dirname(target), { 'recursive': true });
  writeFileSync(target, `${JSON.stringify(artifact, null, 2)}\n`);
}

async function main(): Promise<void> {
  const target = outPath();
  const startedAt = performance.now();
  const consoleEntries: ConsoleEntryType[] = [];
  const networkEntries: NetworkEntryType[] = [];
  const errors: string[] = [];
  const frames: FrameStatsType[] = [];
  const modes: ModeArtifactType[] = [];
  let payload: PayloadStatsType | null = null;
  const snapshots: DiagnosticSnapshotType[] = [];
  let workerMessages: WorkerMessageEntryType[] = [];
  let browser: Browser | null = null;
  let server: PreviewServer | null = null;
  try {
    const previewTarget = await startPreview();
    server = previewTarget.server;
    browser = await createBrowser();
    const context = await createContext(browser);
    try {
      const page = await preparePage(context, consoleEntries, networkEntries, errors);
      try {
        await page.goto(previewTarget.url, { 'timeout': PAGE_LOAD_TIMEOUT_MS, 'waitUntil': 'domcontentloaded' });
        await selectMapMode(page, '2d');
        await waitForRenderer(page, '2d');
        await loadDemoData(page);
        if (frameBudgetOnly()) {
          frames.push(...await verifyFrameBudgetOnly(page, snapshots));
        } else if (reloadHydrationOnly()) {
          workerMessages = await verifyReloadHydration(page, snapshots);
        } else if (recordCacheOnly()) {
          await verifyRecordCacheOnly(page, snapshots);
        } else {
          await enableGeohashControls(page);
          snapshots.push({ 'diagnostic': await readMapLayerDiagnostic(page), 'label': 'after-geohash-controls-enabled' });
          const twoDimensionalMode = await verifyMode(page, '2d', snapshots);
          modes.push(twoDimensionalMode);
          frames.push(await measureFrames(page, '2d-after-geohash-ready'));
          const antimeridianDiagnostic = await verifyAntimeridianPan(page);
          verifyLayerSignatureBudget(twoDimensionalMode.diagnostic, antimeridianDiagnostic, 3, 'antimeridian pan');
          snapshots.push({ 'diagnostic': antimeridianDiagnostic, 'label': 'after-antimeridian-pan' });
          const recordCacheDiagnostic = await verifyRecordCacheBehavior(page, false);
          verifyLayerSignatureBudget(antimeridianDiagnostic, recordCacheDiagnostic, 3, 'record cache zoom');
          snapshots.push({ 'diagnostic': recordCacheDiagnostic, 'label': 'after-record-cache-request' });
          const pickingDiagnostic = await verifyPocketPicking(page);
          verifyLayerSignatureBudget(recordCacheDiagnostic, pickingDiagnostic, 3, 'pocket pick');
          snapshots.push({ 'diagnostic': pickingDiagnostic, 'label': 'after-pocket-pick' });
          modes.push(await verifyMode(page, '3d', snapshots));
          frames.push(await measureFrames(page, '3d-after-geohash-ready'));
          payload = await readPayloadStats(page);
        }
        workerMessages = await readWorkerMessages(page);
      } catch (error) {
        workerMessages = await readWorkerMessages(page);
        throw error;
      }
    } finally {
      await context.close();
    }
    const artifact = {
      'console': consoleEntries,
      'durationMs': Math.round(performance.now() - startedAt),
      'errors': errors,
      'frames': frames,
      'mapLibreStyle': 'local-geohash-targeted-style',
      'modes': modes,
      'network': networkEntries,
      'payload': payload,
      'snapshots': snapshots,
      'viewport': VIEWPORT,
      'workerMessages': workerMessages
    } satisfies TargetedMapArtifactType;
    writeArtifact(target, artifact);
    if (errors.length > 0) {
      throw new Error(`Browser map targeted runner recorded ${errors.length} runtime error(s).`);
    }
    if (payload !== null && payload.totalTransferBytes > payload.budgetTransferBytes) {
      throw new Error(`Browser map payload exceeded budget: ${payload.totalTransferBytes} bytes > ${payload.budgetTransferBytes} bytes.`);
    }
    console.log(`browser map targeted runner passed: ${target}`);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    writeArtifact(target, {
      'console': consoleEntries,
      'durationMs': Math.round(performance.now() - startedAt),
      'errors': [...errors, errorMessage],
      'frames': frames,
      'mapLibreStyle': 'local-geohash-targeted-style',
      'modes': modes,
      'network': networkEntries,
      'payload': payload,
      'snapshots': snapshots,
      'viewport': VIEWPORT,
      'workerMessages': workerMessages
    });
    throw error;
  } finally {
    if (browser !== null) {
      await browser.close();
    }
    if (server !== null) {
      await closePreview(server);
    }
  }
}

await main();
