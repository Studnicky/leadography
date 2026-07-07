import { mkdirSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

import type { Browser, BrowserContext, ConsoleMessage, Page } from 'playwright';
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import type { PreviewServer } from 'vite';

const DEFAULT_OUT = 'docs/perf/MAP-PARITY-013-browser-acceptance.json';
const MAPLIBRE_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const PAGE_LOAD_TIMEOUT_MS = 45_000;
const RENDERER_TIMEOUT_MS = 120_000;
const RENDERER_READY_BUDGET_MS = 30_000;

const VIEWPORTS = [
  { 'height': 900, 'name': 'desktop', 'width': 1440 },
  { 'height': 768, 'name': 'narrow-desktop', 'width': 1024 },
  { 'height': 1024, 'name': 'tablet', 'width': 768 },
  { 'height': 740, 'name': 'mobile', 'width': 390 }
] as const;

const LOCAL_MAPLIBRE_STYLE = {
  'layers': [
    {
      'id': 'acceptance-background',
      'paint': { 'background-color': '#f3efe2' },
      'type': 'background'
    }
  ],
  'name': 'leadography-acceptance-local',
  'sources': {},
  'version': 8
};

type ViewportResultType = {
  readonly 'dataBacked': ViewportDataBackedResultType | null;
  readonly 'height': number;
  readonly 'interaction': ViewportInteractionResultType;
  readonly 'modeResults': readonly ModeResultType[];
  readonly 'name': string;
  readonly 'width': number;
};

type ModeResultType = {
  readonly 'canvasCount': number;
  readonly 'deckCanvasCount': number;
  readonly 'layerDiagnostic': MapLayerDiagnosticType;
  readonly 'mapLibreCanvasCount': number;
  readonly 'mode': '2d' | '3d';
  readonly 'rendererReadyBudgetMs': number;
  readonly 'rendererReadyMs': number;
  readonly 'visibleCanvasCount': number;
  readonly 'webglCanvasCount': number;
};

type MapLayerDiagnosticType = {
  readonly 'drilldownPointCount': number;
  readonly 'geohashCoarseEnabled': boolean;
  readonly 'geohashFineEnabled': boolean;
  readonly 'heatmapEnabled': boolean;
  readonly 'layerIds': readonly string[];
  readonly 'mode': '2d' | '3d';
  readonly 'pocketCount': number;
  readonly 'selectedPocketId': string | null;
  readonly 'stagePhase': string;
  readonly 'visiblePocketCount': number;
};

type ViewportInteractionResultType = {
  readonly 'graphTransition': {
    readonly 'graphButtonPressed': boolean;
    readonly 'mapControlsHiddenInGraph': boolean;
    readonly 'mapControlsRestoredIn2d': boolean;
  };
  readonly 'heatmapToggle': {
    readonly 'afterDisable': boolean;
    readonly 'afterEnable': boolean;
    readonly 'initial': boolean;
    readonly 'persistedIn3d': boolean;
  };
  readonly 'operatorSurface': OperatorSurfaceResultType | null;
};

type ViewportDataBackedResultType = {
  readonly 'heatmapLayerIds': readonly string[];
  readonly 'modeResults': readonly ModeResultType[];
  readonly 'pocketCount': number;
  readonly 'stagePhase': string;
  readonly 'visiblePocketCount': number;
};

type OperatorSurfaceResultType = {
  readonly 'bottomDrawer': {
    readonly 'collapseRestored': boolean;
    readonly 'tabsVisited': readonly string[];
  };
  readonly 'crossSurfaceFocus': {
    readonly 'bottomTabFocusRetained': boolean;
    readonly 'graphModeHidesMapControls': boolean;
    readonly 'mapModeRestoresMapControls': boolean;
    readonly 'myrmTabFocusRetained': boolean;
  };
  readonly 'myrmChat': {
    readonly 'assistantResponded': boolean;
    readonly 'conversationCountAfter': number;
    readonly 'conversationCountBefore': number;
    readonly 'inputCleared': boolean;
    readonly 'inputEnabled': boolean;
    readonly 'userTurnRendered': boolean;
  };
  readonly 'sideRails': {
    readonly 'configurationCollapseRestored': boolean;
    readonly 'myrmCollapseRestored': boolean;
  };
  readonly 'theme': {
    readonly 'backgroundChanged': boolean;
    readonly 'restoredInitialMode': boolean;
    readonly 'switchToggled': boolean;
  };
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

type AcceptanceArtifactType = {
  readonly 'console': readonly ConsoleEntryType[];
  readonly 'durationMs': number;
  readonly 'errors': readonly string[];
  readonly 'generatedAt': string;
  readonly 'mapLibreStyle': 'local-acceptance-style';
  readonly 'network': readonly NetworkEntryType[];
  readonly 'viewports': readonly ViewportResultType[];
};

type RendererDiagnosticType = {
  readonly 'bodyText': string;
  readonly 'buttons': readonly { readonly 'ariaLabel': string | null; readonly 'ariaPressed': string | null; readonly 'text': string }[];
  readonly 'canvases': readonly {
    readonly 'className': string;
    readonly 'height': number;
    readonly 'visibleHeight': number;
    readonly 'visibleWidth': number;
    readonly 'width': number;
  }[];
  readonly 'stageHtml': string;
  readonly 'url': string;
};

function outPath(): string {
  const outArg = process.argv.find((arg) => { return arg.startsWith('--out='); });
  return resolve(process.cwd(), outArg?.slice('--out='.length) ?? DEFAULT_OUT);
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

async function createContext(browser: Browser, viewport: { readonly 'height': number; readonly 'width': number }): Promise<BrowserContext> {
  const context = await browser.newContext({
    'deviceScaleFactor': 1,
    'reducedMotion': 'reduce',
    'viewport': { 'height': viewport.height, 'width': viewport.width }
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
  page.setDefaultTimeout(RENDERER_TIMEOUT_MS);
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
    if (!url.includes('/assets/') && !url.includes('/src/') && url !== MAPLIBRE_STYLE_URL) {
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

async function selectMapMode(page: Page, mode: '2d' | '3d' | 'graph'): Promise<void> {
  const labels = {
    '2d': '2D map',
    '3d': '3D globe',
    'graph': 'Graph explorer'
  } as const;
  await page.getByRole('button', { 'name': labels[mode] }).click();
}

async function waitForRenderer(page: Page, mode: '2d' | '3d'): Promise<ModeResultType> {
  const startedAt = performance.now();
  try {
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
  } catch (error) {
    const diagnostic = await rendererDiagnostic(page);
    throw new Error(`${mode} renderer did not reach the expected canvas state: ${JSON.stringify(diagnostic)}`, { 'cause': error });
  }

  const snapshot = await page.evaluate((targetMode): Omit<ModeResultType, 'layerDiagnostic' | 'rendererReadyBudgetMs' | 'rendererReadyMs'> => {
    const canvases = Array.from(document.querySelectorAll('canvas'));
    const visibleCanvases = canvases.filter((canvas) => {
      const rect = canvas.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const mapLibreCanvases = canvases.filter((canvas) => { return canvas.classList.contains('maplibregl-canvas'); });
    const webglCanvases = canvases.filter((canvas) => {
      return canvas.getContext('webgl2') !== null || canvas.getContext('webgl') !== null;
    });
    const deckCanvases = canvases.filter((canvas) => {
      return canvas !== mapLibreCanvases[0] && canvas.width > 0 && canvas.height > 0;
    });
    return {
      'canvasCount': canvases.length,
      'deckCanvasCount': deckCanvases.length,
      'mapLibreCanvasCount': mapLibreCanvases.length,
      'mode': targetMode,
      'visibleCanvasCount': visibleCanvases.length,
      'webglCanvasCount': webglCanvases.length
    };
  }, mode);

  if (snapshot.webglCanvasCount === 0) {
    throw new Error(`${mode} renderer did not expose a live WebGL canvas.`);
  }
  if (mode === '2d' && snapshot.mapLibreCanvasCount === 0) {
    throw new Error('2D map did not instantiate the MapLibre canvas.');
  }
  if (mode === '3d' && snapshot.mapLibreCanvasCount !== 0) {
    throw new Error('3D globe retained the MapLibre canvas instead of switching to the deck globe renderer.');
  }
  if (snapshot.deckCanvasCount === 0) {
    throw new Error(`${mode} renderer did not expose a deck canvas candidate.`);
  }
  const layerDiagnostic = await readMapLayerDiagnostic(page);
  verifyLayerContract(mode, layerDiagnostic);
  const rendererReadyMs = Math.round(performance.now() - startedAt);
  if (rendererReadyMs > RENDERER_READY_BUDGET_MS) {
    throw new Error(`${mode} renderer exceeded ready budget: ${rendererReadyMs}ms > ${RENDERER_READY_BUDGET_MS}ms.`);
  }
  return {
    ...snapshot,
    'layerDiagnostic': layerDiagnostic,
    'rendererReadyBudgetMs': RENDERER_READY_BUDGET_MS,
    'rendererReadyMs': rendererReadyMs
  };
}

async function readMapLayerDiagnostic(page: Page): Promise<MapLayerDiagnosticType> {
  return await page.evaluate((): MapLayerDiagnosticType => {
    const element = document.querySelector<HTMLElement>('[data-map-surface="leadography-map"]');
    if (element === null) {
      throw new Error('Map diagnostic surface is missing.');
    }
    const selectedPocketId = element.getAttribute('data-map-selected-pocket-id');
    const mode = element.getAttribute('data-map-mode');
    if (mode !== '2d' && mode !== '3d') {
      throw new Error(`Unexpected map diagnostic mode: ${String(mode)}`);
    }
    const drilldownPointCount = Number(element.getAttribute('data-map-drilldown-point-count') ?? '0');
    const pocketCount = Number(element.getAttribute('data-map-pocket-count') ?? '0');
    const visiblePocketCount = Number(element.getAttribute('data-map-visible-pocket-count') ?? '0');
    return {
      'drilldownPointCount': Number.isFinite(drilldownPointCount) ? drilldownPointCount : 0,
      'geohashCoarseEnabled': element.getAttribute('data-map-geohash-coarse-enabled') === 'true',
      'geohashFineEnabled': element.getAttribute('data-map-geohash-fine-enabled') === 'true',
      'heatmapEnabled': element.getAttribute('data-map-heatmap-enabled') === 'true',
      'layerIds': (element.getAttribute('data-map-layer-ids') ?? '').split(' ').filter((id) => { return id.length > 0; }),
      'mode': mode,
      'pocketCount': Number.isFinite(pocketCount) ? pocketCount : 0,
      'selectedPocketId': selectedPocketId !== null && selectedPocketId.length > 0 ? selectedPocketId : null,
      'stagePhase': element.getAttribute('data-map-stage-phase') ?? 'unknown',
      'visiblePocketCount': Number.isFinite(visiblePocketCount) ? visiblePocketCount : 0
    };
  });
}

function verifyLayerContract(mode: '2d' | '3d', diagnostic: MapLayerDiagnosticType): void {
  if (diagnostic.mode !== mode) {
    throw new Error(`Map layer diagnostic mode mismatch: expected ${mode}, saw ${diagnostic.mode}.`);
  }
  const ids = diagnostic.layerIds;
  if (!ids.includes('country-hit-area')) {
    throw new Error(`${mode} map did not install the country hit-area layer.`);
  }
  if (!ids.includes('pocket-nodes')) {
    throw new Error(`${mode} map did not install the pocket node layer.`);
  }
  if (mode === '2d' && ids.includes('basemap-earth-texture')) {
    throw new Error('2D map installed the 3D Earth texture layer.');
  }
  if (mode === '3d' && !ids.includes('basemap-earth-texture')) {
    throw new Error('3D globe did not install the Earth texture layer.');
  }
  const geohashFillIndexes = ids.flatMap((id, index) => {
    return id === 'geohash-lod-coarse' || id === 'geohash-lod-fine' ? [index] : [];
  });
  const geohashLabelIndexes = ids.flatMap((id, index) => {
    return id === 'geohash-lod-coarse-label' || id === 'geohash-lod-fine-label' ? [index] : [];
  });
  if (geohashFillIndexes.length > 0 && geohashLabelIndexes.length > 0) {
    const lastFill = Math.max(...geohashFillIndexes);
    const firstLabel = Math.min(...geohashLabelIndexes);
    if (firstLabel <= lastFill) {
      throw new Error(`${mode} map rendered geohash labels below fill layers.`);
    }
  }
}

async function rendererDiagnostic(page: Page): Promise<RendererDiagnosticType> {
  return await page.evaluate((): RendererDiagnosticType => {
    const canvases = Array.from(document.querySelectorAll('canvas')).map((canvas) => {
      const rect = canvas.getBoundingClientRect();
      return {
        'className': canvas.className,
        'height': canvas.height,
        'visibleHeight': Math.round(rect.height),
        'visibleWidth': Math.round(rect.width),
        'width': canvas.width
      };
    });
    const buttons = Array.from(document.querySelectorAll('button')).map((button) => {
      return {
        'ariaLabel': button.getAttribute('aria-label'),
        'ariaPressed': button.getAttribute('aria-pressed'),
        'text': button.textContent?.trim() ?? ''
      };
    });
    return {
      'bodyText': document.body.innerText.slice(0, 1_000),
      'buttons': buttons,
      'canvases': canvases,
      'stageHtml': document.querySelector('.layout-stage')?.innerHTML.slice(0, 2_000) ?? '',
      'url': window.location.href
    };
  });
}

async function loadDemoData(page: Page): Promise<ViewportDataBackedResultType> {
  const demoButton = page.getByRole('button', { 'name': /Try it (now|better) — add (sample|more) data/u });
  await demoButton.click();
  await page.waitForFunction(() => {
    const element = document.querySelector<HTMLElement>('[data-map-surface="leadography-map"]');
    if (element === null) {
      return false;
    }
    const stagePhase = element.getAttribute('data-map-stage-phase');
    const pocketCount = Number(element.getAttribute('data-map-pocket-count') ?? '0');
    return stagePhase === 'ready' && Number.isFinite(pocketCount) && pocketCount > 0;
  }, undefined, { 'timeout': RENDERER_TIMEOUT_MS });
  const twoDimensional = await waitForRenderer(page, '2d');
  const twoDimensionalDiagnostic = twoDimensional.layerDiagnostic;
  if (twoDimensionalDiagnostic.pocketCount <= 0 || twoDimensionalDiagnostic.visiblePocketCount <= 0) {
    throw new Error('Demo ingest reached ready state without visible map pockets.');
  }
  const heatmapLayerIds = twoDimensionalDiagnostic.layerIds.filter((id) => { return id === 'heat-scale' || id === 'heat-poison'; });
  if (twoDimensionalDiagnostic.heatmapEnabled && heatmapLayerIds.length === 0) {
    throw new Error('Data-backed 2D map has heatmap enabled but no heatmap layer installed.');
  }
  await selectMapMode(page, '3d');
  const threeDimensional = await waitForRenderer(page, '3d');
  const threeDimensionalHeatmapLayerIds = threeDimensional.layerDiagnostic.layerIds.filter((id) => { return id === 'heat-scale' || id === 'heat-poison'; });
  if (threeDimensional.layerDiagnostic.heatmapEnabled && threeDimensionalHeatmapLayerIds.length === 0) {
    throw new Error('Data-backed 3D map has heatmap enabled but no heatmap layer installed.');
  }
  await selectMapMode(page, '2d');
  await waitForRenderer(page, '2d');
  return {
    'heatmapLayerIds': [...new Set([...heatmapLayerIds, ...threeDimensionalHeatmapLayerIds])],
    'modeResults': [twoDimensional, threeDimensional],
    'pocketCount': twoDimensionalDiagnostic.pocketCount,
    'stagePhase': twoDimensionalDiagnostic.stagePhase,
    'visiblePocketCount': twoDimensionalDiagnostic.visiblePocketCount
  };
}

async function openEncodingsLegend(page: Page): Promise<void> {
  const showLegendButton = page.getByRole('button', { 'name': 'Show map legend' });
  if (await showLegendButton.count() > 0) {
    await showLegendButton.click();
  }
  await page.getByRole('tab', { 'name': 'Encodings' }).click();
}

async function heatmapChecked(page: Page): Promise<boolean> {
  const value = await page.getByRole('switch', { 'name': 'Heatmap' }).getAttribute('aria-checked');
  return value === 'true';
}

async function verifyHeatmapToggle(page: Page): Promise<Omit<ViewportInteractionResultType['heatmapToggle'], 'persistedIn3d'>> {
  await openEncodingsLegend(page);
  const heatmapSwitch = page.getByRole('switch', { 'name': 'Heatmap' });
  const initial = await heatmapChecked(page);
  if (!initial) {
    throw new Error('Heatmap switch is not enabled by default.');
  }
  await heatmapSwitch.click();
  const afterDisable = await heatmapChecked(page);
  if (afterDisable) {
    throw new Error('Heatmap switch did not turn off.');
  }
  await heatmapSwitch.click();
  const afterEnable = await heatmapChecked(page);
  if (!afterEnable) {
    throw new Error('Heatmap switch did not turn back on.');
  }
  return { afterDisable, afterEnable, initial };
}

async function verifyGraphTransition(page: Page): Promise<ViewportInteractionResultType['graphTransition']> {
  await selectMapMode(page, 'graph');
  await page.waitForFunction(() => {
    const graphButton = document.querySelector('button[aria-label="Graph explorer"]');
    const mapControls = document.querySelector('[aria-label="Map timeline controls"]');
    return graphButton?.getAttribute('aria-pressed') === 'true' && mapControls === null;
  });
  const graphButtonPressed = await page.getByRole('button', { 'name': 'Graph explorer' }).getAttribute('aria-pressed') === 'true';
  const mapControlsHiddenInGraph = await page.getByRole('group', { 'name': 'Map timeline controls' }).count() === 0;
  await selectMapMode(page, '2d');
  await waitForRenderer(page, '2d');
  const mapControlsRestoredIn2d = await page.getByRole('group', { 'name': 'Map timeline controls' }).count() === 1;
  if (!graphButtonPressed || !mapControlsHiddenInGraph || !mapControlsRestoredIn2d) {
    throw new Error('Graph transition did not preserve the expected map control visibility contract.');
  }
  return { graphButtonPressed, mapControlsHiddenInGraph, mapControlsRestoredIn2d };
}

async function verifySideRails(page: Page): Promise<OperatorSurfaceResultType['sideRails']> {
  const initialConfigurationWidth = await page.locator('main.layout-app-shell').evaluate((element) => {
    return getComputedStyle(element).getPropertyValue('--layout-rail-left-width').trim();
  });
  const initialMyrmWidth = await page.locator('main.layout-app-shell').evaluate((element) => {
    return getComputedStyle(element).getPropertyValue('--layout-rail-right-width').trim();
  });
  await page.getByRole('button', { 'name': 'Collapse configuration rail' }).click();
  await page.waitForFunction(() => {
    const shell = document.querySelector('main.layout-app-shell');
    return shell !== null
      && getComputedStyle(shell).getPropertyValue('--layout-rail-left-width').trim() === '0px'
      && document.querySelector('button[aria-label="Show configuration rail"]') !== null;
  });
  await page.getByRole('button', { 'name': 'Show configuration rail' }).click();
  await page.waitForFunction((expectedWidth) => {
    const shell = document.querySelector('main.layout-app-shell');
    return shell !== null
      && getComputedStyle(shell).getPropertyValue('--layout-rail-left-width').trim() === expectedWidth
      && document.querySelector('button[aria-label="Collapse configuration rail"]') !== null;
  }, initialConfigurationWidth);
  await page.getByRole('button', { 'name': 'Collapse Myrm rail' }).click();
  await page.waitForFunction(() => {
    const shell = document.querySelector('main.layout-app-shell');
    return shell !== null
      && getComputedStyle(shell).getPropertyValue('--layout-rail-right-width').trim() === '0px'
      && document.querySelector('button[aria-label="Show Myrm rail"]') !== null;
  });
  await page.getByRole('button', { 'name': 'Show Myrm rail' }).click();
  await page.waitForFunction((expectedWidth) => {
    const shell = document.querySelector('main.layout-app-shell');
    return shell !== null
      && getComputedStyle(shell).getPropertyValue('--layout-rail-right-width').trim() === expectedWidth
      && document.querySelector('button[aria-label="Collapse Myrm rail"]') !== null;
  }, initialMyrmWidth);
  const restoredConfigurationWidth = await page.locator('main.layout-app-shell').evaluate((element) => {
    return getComputedStyle(element).getPropertyValue('--layout-rail-left-width').trim();
  });
  const restoredMyrmWidth = await page.locator('main.layout-app-shell').evaluate((element) => {
    return getComputedStyle(element).getPropertyValue('--layout-rail-right-width').trim();
  });
  return {
    'configurationCollapseRestored': restoredConfigurationWidth === initialConfigurationWidth,
    'myrmCollapseRestored': restoredMyrmWidth === initialMyrmWidth
  };
}

async function verifyBottomDrawer(page: Page): Promise<OperatorSurfaceResultType['bottomDrawer']> {
  const drawer = page.locator('footer.layout-bottom-drawer');
  await page.getByRole('button', { 'name': 'Collapse bottom drawer' }).click();
  await page.waitForFunction(() => {
    return document.querySelector('footer.layout-bottom-drawer')?.classList.contains('layout-bottom-drawer-collapsed') === true;
  });
  await page.getByRole('button', { 'name': 'Show bottom drawer' }).click();
  await page.waitForFunction(() => {
    const drawerElement = document.querySelector('footer.layout-bottom-drawer');
    return drawerElement !== null && !drawerElement.classList.contains('layout-bottom-drawer-collapsed');
  });
  const tabLabels = ['Pockets', 'Enrichments', 'Rejects', 'Data Gaps', 'Anomalies', 'Tuning'] as const;
  const tabsVisited: string[] = [];
  for (const label of tabLabels) {
    const tab = page.getByRole('tab', { 'name': label });
    await tab.click();
    const selected = await tab.getAttribute('aria-selected');
    if (selected !== 'true') {
      throw new Error(`Bottom drawer tab did not become selected: ${label}.`);
    }
    tabsVisited.push(label);
  }
  const restored = await drawer.evaluate((element) => {
    return !element.classList.contains('layout-bottom-drawer-collapsed') && element.getBoundingClientRect().height > 0;
  });
  return {
    'collapseRestored': restored,
    'tabsVisited': tabsVisited
  };
}

async function verifyMyrmChat(page: Page): Promise<OperatorSurfaceResultType['myrmChat']> {
  await page.getByRole('tab', { 'name': 'Chat' }).click();
  const conversation = page.getByRole('list', { 'name': 'Conversation' }).locator('li');
  const conversationCountBefore = await conversation.count();
  const prompt = 'What are the top scoring pockets?';
  const input = page.getByPlaceholder('Ask Myrm about your traffic…');
  await input.fill(prompt);
  const inputEnabled = await input.isEnabled();
  const userTurnRendered = await input.inputValue() === prompt;
  await page.getByRole('button', { 'name': 'Send' }).click();
  await page.getByRole('list', { 'name': 'Conversation' }).getByText(prompt, { 'exact': true }).waitFor({ 'timeout': 15_000 });
  await page.getByRole('list', { 'name': 'Conversation' }).getByText(/Top scoring pockets:/u).waitFor({ 'timeout': 15_000 });
  const conversationCountAfter = await conversation.count();
  const inputCleared = await input.inputValue() === '';
  const assistantResponded = true;
  if (!inputEnabled || !userTurnRendered || !inputCleared) {
    throw new Error('Myrm chat did not accept, submit, and clear operator text.');
  }
  return {
    'assistantResponded': assistantResponded,
    'conversationCountAfter': conversationCountAfter,
    'conversationCountBefore': conversationCountBefore,
    'inputCleared': inputCleared,
    'inputEnabled': inputEnabled,
    'userTurnRendered': userTurnRendered
  };
}

async function verifyThemeChange(page: Page): Promise<OperatorSurfaceResultType['theme']> {
  await page.getByRole('tab', { 'name': 'Theme' }).click();
  const switchControl = page.getByRole('switch', { 'name': 'Toggle dark mode' });
  const initialChecked = await switchControl.getAttribute('aria-checked');
  const initialBackground = await page.evaluate(() => {
    return getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
  });
  await switchControl.click();
  await page.waitForFunction((background) => {
    return getComputedStyle(document.documentElement).getPropertyValue('--background').trim() !== background;
  }, initialBackground);
  const toggledChecked = await switchControl.getAttribute('aria-checked');
  const toggledBackground = await page.evaluate(() => {
    return getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
  });
  await switchControl.click();
  await page.waitForFunction((background) => {
    return getComputedStyle(document.documentElement).getPropertyValue('--background').trim() !== background;
  }, toggledBackground);
  const restoredChecked = await switchControl.getAttribute('aria-checked');
  return {
    'backgroundChanged': initialBackground !== toggledBackground,
    'restoredInitialMode': restoredChecked === initialChecked,
    'switchToggled': toggledChecked !== initialChecked
  };
}

async function verifyCrossSurfaceFocus(page: Page): Promise<OperatorSurfaceResultType['crossSurfaceFocus']> {
  const tuningTab = page.getByRole('tab', { 'name': 'Tuning' });
  await tuningTab.click();
  const bottomTabFocusRetained = await page.evaluate(() => {
    return document.activeElement?.getAttribute('role') === 'tab'
      && document.activeElement?.textContent?.trim() === 'Tuning'
      && document.activeElement?.getAttribute('aria-selected') === 'true';
  });
  const themeTab = page.getByRole('tab', { 'name': 'Theme' });
  await themeTab.click();
  const myrmTabFocusRetained = await page.evaluate(() => {
    return document.activeElement?.getAttribute('role') === 'tab'
      && document.activeElement?.textContent?.trim() === 'Theme';
  });
  await selectMapMode(page, 'graph');
  await page.waitForFunction(() => {
    return document.querySelector('button[aria-label="Graph explorer"]')?.getAttribute('aria-pressed') === 'true'
      && document.querySelector('[aria-label="Map timeline controls"]') === null;
  });
  const graphModeHidesMapControls = await page.getByRole('group', { 'name': 'Map timeline controls' }).count() === 0;
  await selectMapMode(page, '2d');
  await waitForRenderer(page, '2d');
  const mapModeRestoresMapControls = await page.getByRole('group', { 'name': 'Map timeline controls' }).count() === 1;
  if (!bottomTabFocusRetained || !myrmTabFocusRetained || !graphModeHidesMapControls || !mapModeRestoresMapControls) {
    throw new Error('Operator surface focus contract failed across drawer, Myrm, graph, and map surfaces.');
  }
  return {
    'bottomTabFocusRetained': bottomTabFocusRetained,
    'graphModeHidesMapControls': graphModeHidesMapControls,
    'mapModeRestoresMapControls': mapModeRestoresMapControls,
    'myrmTabFocusRetained': myrmTabFocusRetained
  };
}

async function verifyOperatorSurface(page: Page): Promise<OperatorSurfaceResultType> {
  await selectMapMode(page, '2d');
  await waitForRenderer(page, '2d');
  return {
    'bottomDrawer': await verifyBottomDrawer(page),
    'crossSurfaceFocus': await verifyCrossSurfaceFocus(page),
    'myrmChat': await verifyMyrmChat(page),
    'sideRails': await verifySideRails(page),
    'theme': await verifyThemeChange(page)
  };
}

async function runViewport(browser: Browser, url: string, viewport: typeof VIEWPORTS[number], consoleEntries: ConsoleEntryType[], networkEntries: NetworkEntryType[], errors: string[]): Promise<ViewportResultType> {
  const context = await createContext(browser, viewport);
  try {
    const page = await preparePage(context, consoleEntries, networkEntries, errors);
    await page.goto(url, { 'timeout': PAGE_LOAD_TIMEOUT_MS, 'waitUntil': 'domcontentloaded' });
    await selectMapMode(page, '2d');
    const twoDimensional = await waitForRenderer(page, '2d');
    const dataBacked = viewport.name === 'desktop' ? await loadDemoData(page) : null;
    const operatorSurface = viewport.name === 'desktop' ? await verifyOperatorSurface(page) : null;
    const heatmapToggle = await verifyHeatmapToggle(page);
    const graphTransition = await verifyGraphTransition(page);
    await selectMapMode(page, '3d');
    const threeDimensional = await waitForRenderer(page, '3d');
    await openEncodingsLegend(page);
    const persistedIn3d = await heatmapChecked(page);
    if (!persistedIn3d) {
      throw new Error('Heatmap layer visibility did not persist after switching to 3D.');
    }
    return {
      'dataBacked': dataBacked,
      'height': viewport.height,
      'interaction': {
        'graphTransition': graphTransition,
        'heatmapToggle': { ...heatmapToggle, 'persistedIn3d': persistedIn3d },
        'operatorSurface': operatorSurface
      },
      'modeResults': [twoDimensional, threeDimensional],
      'name': viewport.name,
      'width': viewport.width
    };
  } finally {
    await context.close();
  }
}

async function main(): Promise<void> {
  const startedAt = performance.now();
  const consoleEntries: ConsoleEntryType[] = [];
  const networkEntries: NetworkEntryType[] = [];
  const errors: string[] = [];
  const { server, url } = await startPreview();
  const browser = await createBrowser();
  const viewportResults: ViewportResultType[] = [];
  try {
    for (const viewport of VIEWPORTS) {
      viewportResults.push(await runViewport(browser, url, viewport, consoleEntries, networkEntries, errors));
    }
    const artifact: AcceptanceArtifactType = {
      'console': consoleEntries,
      'durationMs': Math.round(performance.now() - startedAt),
      'errors': errors,
      'generatedAt': new Date().toISOString(),
      'mapLibreStyle': 'local-acceptance-style',
      'network': networkEntries,
      'viewports': viewportResults
    };
    const target = outPath();
    mkdirSync(dirname(target), { 'recursive': true });
    writeFileSync(target, `${JSON.stringify(artifact, null, 2)}\n`);
    if (errors.length > 0) {
      throw new Error(`Browser map acceptance recorded ${errors.length} runtime error(s).`);
    }
    console.log(`browser map acceptance passed: ${target}`);
  } catch (error) {
    const target = outPath();
    mkdirSync(dirname(target), { 'recursive': true });
    const errorMessage = error instanceof Error ? error.message : String(error);
    writeFileSync(target, `${JSON.stringify({
      'console': consoleEntries,
      'durationMs': Math.round(performance.now() - startedAt),
      'errors': [...errors, errorMessage],
      'generatedAt': new Date().toISOString(),
      'mapLibreStyle': 'local-acceptance-style',
      'network': networkEntries,
      'viewports': viewportResults
    }, null, 2)}\n`);
    throw error;
  } finally {
    await browser.close();
    await closePreview(server);
  }
}

await main();
