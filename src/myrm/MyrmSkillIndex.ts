/**
 * MyrmSkillIndex — registry-derived skill documents and ranking.
 *
 * MYRM's vector classifier and prompt catalog consume the same frontmatter
 * generated from `MyrmCapabilities.registry`, so capability descriptions,
 * aliases, examples, and argument summaries have one source of truth.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';

import { MyrmCapabilities } from './MyrmCapabilities.js';

export namespace MyrmSkillIndex {
  export type DocumentType = {
    readonly 'aliases': readonly string[];
    readonly 'capabilityName': string;
    readonly 'text': string;
    readonly 'type': MyrmCapabilities.CapabilityKindType;
  };

  export type DocumentVectorType = {
    readonly 'capabilityName': string;
    readonly 'vector': readonly number[];
  };

  export type HitType = {
    readonly 'capabilityName': string;
    readonly 'cosineScore': number;
    readonly 'score': number;
  };

  export type ClassificationType = {
    readonly 'capabilityNames': readonly string[];
    readonly 'hits': readonly HitType[];
    readonly 'method': 'vector';
  };

  export type ContextType = {
    'pendingSchemaMapping': boolean;
    'pendingSourceConfirm': boolean;
  };

  type RankOptionsType = {
    'context'?: ContextType;
    'topK'?: number;
  };

  const DEFAULT_TOP_K = 10;
  const MAX_CAPABILITIES = 14;
  const EMPTY_CONTEXT: ContextType = { 'pendingSchemaMapping': false, 'pendingSourceConfirm': false };
  const VALID_CAPABILITIES = new Set(MyrmCapabilities.names);
  const PROFIT_ACTION_CAPABILITIES = new Map<string, Protocol.ProfitActionKindType>([
    ['show-cut-playbook', 'cut'],
    ['show-investigate-playbook', 'investigate'],
    ['show-negotiate-playbook', 'negotiate'],
    ['show-scale-playbook', 'scale'],
    ['show-test-playbook', 'test']
  ]);
  export const documents: readonly DocumentType[] = MyrmCapabilities.registry.map((capability) => {
    return {
      'aliases': capability.aliases ?? [],
      'capabilityName': capability.name,
      'text': frontmatter(capability),
      'type': capability.type
    };
  });

  export const indexHash = hash(documents.map((doc) => {
    const result = `${doc.capabilityName}:${doc.text}`;
    return result;
  }).join('|'));

  export function frontmatter(capability: MyrmCapabilities.CapabilityType): string {
    const aliases = capability.aliases ?? [];
    const argsDescription = schemaString(capability.argsSchema['description']);
    const examples = Array.isArray(capability.argsSchema['examples'])
      ? capability.argsSchema['examples'].map((example) => { const result = JSON.stringify(example);
        return result; }).join(' ')
      : '';
    const fields = schemaProperties(capability.argsSchema);
    const parts = [
      `Capability: ${capability.name}`,
      `Kind: ${capability.type}`,
      `Use: ${capability.description}`
    ];
    if (argsDescription.length > 0) { parts.push(`Args: ${argsDescription}`); }
    if (fields.length > 0) { parts.push(`Fields: ${fields}`); }
    if (examples.length > 0) { parts.push(`Examples: ${examples}`); }
    if (aliases.length > 0) { parts.push(`Aliases: ${aliases.join(', ')}`); }
    return parts.join('\n');
  }

  export function catalog(capabilityNames?: readonly string[]): string {
    const names = capabilityNames !== undefined && capabilityNames.length > 0
      ? normalizeCapabilityNames(capabilityNames)
      : MyrmCapabilities.names;
    const docs = names
      .map((name) => { const result = documents.find((doc) => { return doc.capabilityName === name; });
        return result; })
      .filter((doc): doc is DocumentType => { return doc !== undefined; });
    const queries = docs.filter((doc) => { return doc.type === 'query'; });
    const commands = docs.filter((doc) => { return doc.type === 'command'; });
    return [
      'Queries (read data into your scratchpad):',
      block(queries),
      '',
      'Commands (act on the app UI):',
      block(commands)
    ].join('\n');
  }

  export function classifyVector(
    queryVector: readonly number[],
    documentVectors: readonly DocumentVectorType[],
    options?: RankOptionsType
  ): ClassificationType {
    const hits = rankedHits(queryVector, documentVectors, options?.topK ?? DEFAULT_TOP_K);
    return {
      'capabilityNames': capabilityPack(hits, options?.context ?? EMPTY_CONTEXT),
      'hits': hits,
      'method': 'vector'
    };
  }

  export function emptyClassification(context: ContextType = EMPTY_CONTEXT): ClassificationType {
    return {
      'capabilityNames': capabilityPack([], context),
      'hits': [],
      'method': 'vector'
    };
  }

  export function capabilityPack(hits: readonly HitType[], context: ContextType = EMPTY_CONTEXT): readonly string[] {
    const out: string[] = [];
    const add = (name: string): void => {
      if (!VALID_CAPABILITIES.has(name)) { return; }
      if (out.includes(name)) { return; }
      out.push(name);
    };

    for (const hit of hits) {
      add(hit.capabilityName);
      if (out.length >= MAX_CAPABILITIES) { break; }
    }

    if (out.length === 0) {
      add('semantic-search');
      add('show-search');
      add('open-drilldown');
      add('describe-schema');
      add('list-pockets');
      add('explain-context');
    }

    if (context.pendingSourceConfirm) { add('confirm-source'); }
    if (context.pendingSchemaMapping) { add('confirm-mapping'); }

    return out;
  }

  export function profitActionForCapability(capabilityName: string): Protocol.ProfitActionKindType | null {
    const result = PROFIT_ACTION_CAPABILITIES.get(capabilityName) ?? null;
    return result;
  }

  export function profitActionForClassification(classification: ClassificationType): Protocol.ProfitActionKindType | null {
    for (const capabilityName of classification.capabilityNames) {
      const action = profitActionForCapability(capabilityName);
      if (action !== null) { return action; }
    }
    return null;
  }

  export function normalizeCapabilityNames(names: readonly string[]): readonly string[] {
    const out: string[] = [];
    for (const name of names) {
      if (!VALID_CAPABILITIES.has(name)) { continue; }
      if (out.includes(name)) { continue; }
      out.push(name);
    }
    return out;
  }

  function rankedHits(
    queryVector: readonly number[],
    documentVectors: readonly DocumentVectorType[],
    topK: number
  ): readonly HitType[] {
    const vectorByCapability = new Map<string, readonly number[]>();
    for (const documentVector of documentVectors) {
      vectorByCapability.set(documentVector.capabilityName, documentVector.vector);
    }

    const hits = documents.map((document) => {
      const vector = vectorByCapability.get(document.capabilityName);
      const cosineScore = vector !== undefined ? Math.max(0, cosine(queryVector, vector)) : 0;
      return {
        'capabilityName': document.capabilityName,
        'cosineScore': cosineScore,
        'score': cosineScore
      };
    });

    hits.sort((a, b) => {
      if (b.score !== a.score) { return b.score - a.score; }
      return a.capabilityName.localeCompare(b.capabilityName);
    });

    const nonZero = hits.filter((hit) => { return hit.score > 0; });
    const selected = nonZero.length > 0 ? nonZero : hits.slice(0, 1);
    return selected.slice(0, Math.max(1, topK));
  }

  function block(docs: readonly DocumentType[]): string {
    if (docs.length === 0) { return '  (none selected)'; }
    return docs.map((doc) => {
      const result = doc.text.split('\n').map((line) => { const result = `  ${line}`;
        return result; }).join('\n');
      return result;
    }).join('\n\n');
  }

  function schemaProperties(schema: Record<string, unknown>): string {
    const rawProperties = schema['properties'];
    if (typeof rawProperties !== 'object' || rawProperties === null || Array.isArray(rawProperties)) {
      return '';
    }
    const entries: string[] = [];
    for (const [name, raw] of Object.entries(rawProperties)) {
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        entries.push(name);
        continue;
      }
      const description = schemaString((raw as Record<string, unknown>)['description']);
      entries.push(description.length > 0 ? `${name} (${description})` : name);
    }
    return entries.join('; ');
  }

  function schemaString(value: unknown): string {
    return typeof value === 'string' ? value : '';
  }

  function cosine(a: readonly number[], b: readonly number[]): number {
    if (a.length === 0 || a.length !== b.length) { return 0; }
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i += 1) {
      const av = a[i] ?? 0;
      const bv = b[i] ?? 0;
      dot += av * bv;
      normA += av * av;
      normB += bv * bv;
    }
    if (normA === 0 || normB === 0) { return 0; }
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  function hash(text: string): string {
    let value = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      value ^= text.charCodeAt(i);
      value = Math.imul(value, 16777619);
    }
    return (value >>> 0).toString(16);
  }
}
