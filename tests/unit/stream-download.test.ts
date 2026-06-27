/**
 * stream-download.test.ts — structural contract tests for StreamDownload.
 *
 * StreamSaver.js accesses browser globals (document, HTMLElement,
 * isSecureContext) at module eval time; a real browser is required for
 * functional verification. This suite verifies the module's structural
 * contract — export shape, MITM self-hosting, Blob-free guarantee — without
 * exercising the browser-only runtime path.
 *
 * Type-contract enforcement: npx tsc --noEmit -p tsconfig.app.json
 *
 * Run: npx tsx --test tests/unit/stream-download.test.ts
 */

import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const MODULE_PATH = new URL(
  '../../src/app/io/StreamDownload.ts',
  import.meta.url,
);

function source(): string {
  return readFileSync(MODULE_PATH, 'utf8');
}

test('StreamDownload module file is non-empty', () => {
  assert.ok(source().length > 0);
});

test('StreamDownload exports a StreamDownload namespace', () => {
  assert.ok(source().includes('export namespace StreamDownload'));
});

test('StreamDownload.save accepts filename and ReadableStream', () => {
  const src = source();
  assert.ok(src.includes("'filename'"), "key 'filename' is present");
  assert.ok(src.includes("'stream'"), "key 'stream' is present");
  assert.ok(src.includes('ReadableStream<Uint8Array>'));
});

test('StreamDownload.save returns Promise<void>', () => {
  assert.ok(source().includes('Promise<void>'));
});

test('MITM is self-hosted at public/streamsaver/mitm.html', () => {
  assert.ok(
    source().includes('./streamsaver/mitm.html'),
    'mitm path points to self-hosted file',
  );
});

test('StreamDownload does not buffer via Blob', () => {
  assert.ok(
    !source().includes('new Blob'),
    'no Blob materialisation found — streaming is always direct',
  );
});

test('self-hosted MITM file exists at public/streamsaver/mitm.html', () => {
  const mitmPath = new URL(
    '../../public/streamsaver/mitm.html',
    import.meta.url,
  );
  const content = readFileSync(mitmPath, 'utf8');
  assert.ok(content.length > 0, 'mitm.html is non-empty');
  assert.ok(content.includes('serviceWorker'), 'mitm.html registers service worker');
});

test('self-hosted service worker exists at public/streamsaver/sw.js', () => {
  const swPath = new URL('../../public/streamsaver/sw.js', import.meta.url);
  const content = readFileSync(swPath, 'utf8');
  assert.ok(content.length > 0, 'sw.js is non-empty');
  assert.ok(content.includes('onfetch'), 'sw.js intercepts fetch events');
});
