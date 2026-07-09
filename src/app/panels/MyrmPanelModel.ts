/**
 * MyrmPanelModel - presentation rules for the Myrm panel.
 *
 * @module
 */

import type React from 'react';

import { createElement } from 'react';

import type { StagePhaseType } from '../machine/StagePhaseType.js';

import { Humanize } from '../vocab/Humanize.js';
import { TermHint } from '../vocab/TermHint.js';

export class MyrmPanelModel {
  static formatArgs(capability: string, args: Record<string, unknown>): string {
    const formatter = ARG_FORMATTERS[capability];
    if (formatter !== undefined) {
      return formatter(args);
    }
    const entries = Object.entries(args);
    if (entries.length === 0) {
      return '(no args)';
    }
    return entries.map(([k, v]) => { const result = `${k}=${JSON.stringify(v)}`;
      return result; }).join(', ');
  }

  static renderCapabilityLabel(capability: string): React.ReactNode[] {
    const words = Humanize.label(capability).split(' ');
    const nodes: React.ReactNode[] = [];
    words.forEach((word, i) => {
      if (i > 0) {
        nodes.push(' ');
      }
      nodes.push(
        HINTABLE_ACRONYMS.has(word)
          ? createElement(TermHint, { 'key': i, 'term': word.toLowerCase() }, word)
          : word
      );
    });
    return nodes;
  }

  static capabilityToStepType(capability: string): 'generating' | 'hits' | 'querying' | 'speaking' | 'thinking' | null {
    const queryMap: Record<string, 'generating' | 'hits' | 'querying' | 'speaking' | 'thinking' | null> = {
      'drilldown':       'querying',
      'evidence':        'querying',
      'explain-pocket':  'querying',
      'insight-rows':    'querying',
      'list-anomalies':  'querying',
      'list-insights':   'querying',
      'list-pockets':    'querying',
      'provenance':      'querying',
      'semantic-search': 'querying',
      'trace-lineage':   'querying'
    };
    return queryMap[capability] ?? 'thinking';
  }

  static phaseNarration(from: StagePhaseType, to: StagePhaseType, embedTotal?: number): string | null {
    if (to === 'error') {
      return 'Ingest hit an error - check the Rejects tab or console for details.';
    }
    if (to === 'idle' && from !== 'idle') {
      return 'All data cleared.';
    }
    if (from === 'idle' && to === 'loading') {
      return 'Receiving data... This runs a lot better on high-end hardware, but we are using your browser right now because the chips that make this snappy are expensive.';
    }
    if (from === 'loading' && to === 'reifying') {
      return 'Parsing complete. Building the knowledge graph...';
    }
    if (from === 'reifying' && to === 'embedding') {
      const suffix = embedTotal !== undefined && embedTotal > 0 ? ` (${embedTotal.toLocaleString()} vector${embedTotal === 1 ? '' : 's'})` : '';
      return `Graph built. Indexing for semantic search${suffix}...`;
    }
    if (from === 'embedding' && to === 'ready') {
      return 'Index ready. Ask me anything about your traffic data.';
    }
    return null;
  }

  static toPercent(processed: number, total: number | undefined): number {
    if (total === undefined || !Number.isFinite(total) || total <= 0) {
      return 0;
    }
    const ratio = Math.max(0, Math.min(1, processed / total));
    return Math.round(ratio * 100);
  }
}

const HINTABLE_ACRONYMS: ReadonlySet<string> = new Set(['LLM', 'SPARQL']);

const ARG_FORMATTERS: Readonly<Record<string, (args: Record<string, unknown>) => string>> = {
  'compose-sparql': () => { const result = 'queried the graph directly';
    return result; },
  'query-graph': (args) => {
    const entityType = typeof args['entityType'] === 'string' ? Humanize.label(args['entityType']) : 'records';
    const rawFilters = args['filters'];
    const filterParts = (Array.isArray(rawFilters) ? rawFilters : [])
      .filter((value): value is Record<string, unknown> => { return typeof value === 'object' && value !== null && !Array.isArray(value); })
      .map((f) => {
        const predicate = typeof f['predicate'] === 'string' ? Humanize.predicateLabel(f['predicate']) : '?';
        const value = typeof f['value'] === 'string' ? f['value'] : JSON.stringify(f['value']);
        return `${predicate}=${value}`;
      });
    const rawGroupBy = args['groupBy'];
    const groupBy = typeof rawGroupBy === 'string' ? Humanize.predicateLabel(rawGroupBy) : null;
    const parts = [entityType];
    if (filterParts.length > 0) {
      parts.push(`filtered by ${filterParts.join(', ')}`);
    }
    if (groupBy !== null) {
      parts.push(`grouped by ${groupBy}`);
    }
    return parts.join(' - ');
  }
};
