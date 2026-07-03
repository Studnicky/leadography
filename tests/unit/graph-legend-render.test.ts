/**
 * GraphLegend render verification: the collapsible legend toggle is
 * icon-only (lucide's `Layers`), the literal text "Legend" no longer renders
 * as a visible text node, and the section sub-headings plus accessibility
 * labeling survive. Rendered via `react-dom/server`'s `renderToStaticMarkup`
 * against the static HTML string — this repo's test runner has no jsdom, so
 * component tests assert on server-rendered markup rather than a live DOM.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { GraphLegend } from '../../src/app/graph/GraphLegend.tsx';

// This test runner's esbuild loader resolves JSX per-file without picking up
// tsconfig.json's `jsx: "react-jsx"` for files under src/app (excluded from
// that project), so it falls back to esbuild's classic transform — bare
// `React.createElement` calls expecting `React` in scope. GraphLegend.tsx
// only imports React as a type, so exposing it globally here (rather than
// adding a value import there) lets its JSX resolve under this test runner
// without changing anything about the component itself or its real
// tsconfig.app.json/vite build (which already resolves the automatic runtime
// correctly and never touches this global).
globalThis.React = React;

describe('GraphLegend: icon-only toggle, no visible "Legend" text label', () => {
  it('does not render the literal text run ">Legend<"', () => {
    const html = renderToStaticMarkup(React.createElement(GraphLegend, { 'palette': null }));
    assert.ok(!html.includes('>Legend<'), 'expected no visible "Legend" text node in the rendered markup');
  });

  it('retains the "Pocket Tiers", "Node Types", and "Edge Types" section sub-headings', () => {
    const html = renderToStaticMarkup(React.createElement(GraphLegend, { 'palette': null }));
    assert.ok(html.includes('Pocket Tiers'), 'expected the "Pocket Tiers" sub-heading to render');
    assert.ok(html.includes('Node Types'), 'expected the "Node Types" sub-heading to render');
    assert.ok(html.includes('Edge Types'), 'expected the "Edge Types" sub-heading to render');
  });

  it('keeps the "Hide legend" aria-label on the open-by-default toggle', () => {
    const html = renderToStaticMarkup(React.createElement(GraphLegend, { 'palette': null }));
    assert.ok(html.includes('aria-label="Hide legend"'), 'expected the toggle to keep its accessible label');
  });

  it('renders the Layers icon as an inline svg', () => {
    const html = renderToStaticMarkup(React.createElement(GraphLegend, { 'palette': null }));
    assert.ok(html.includes('<svg'), 'expected the lucide Layers icon to render as an inline svg');
  });
});
