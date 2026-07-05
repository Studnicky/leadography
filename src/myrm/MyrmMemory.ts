/**
 * MyrmMemory — bounded durable recall helpers for MYRM.
 *
 * @module
 */

import type { AppEventType } from '../app/machine/AppEvent.js';
import type { MyrmMemoryEventType, MyrmMemoryReasoningType, MyrmMemoryType } from './MyrmMemoryType.js';
import type { MyrmTranscriptEntryType } from './MyrmTranscriptEntry.js';
import type { MyrmTurnType } from './MyrmTurn.js';

const DEFAULT_MAX_ENTRIES = 6;
const MIN_MAX_ENTRIES = 1;
const MAX_MAX_ENTRIES = 20;
const MAX_TEXT_LENGTH = 500;
const EVENT_FIELD_LIMIT = 6;

function _isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function _clip(text: string): string {
  if (text.length <= MAX_TEXT_LENGTH) { return text; }
  return `${text.slice(0, MAX_TEXT_LENGTH - 1)}…`;
}

function _stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => { return typeof entry === 'string'; });
}

function _turnArray(value: unknown): value is MyrmTurnType[] {
  if (!Array.isArray(value)) { return false; }
  return value.every((entry) => {
    if (!_isRecord(entry)) { return false; }
    const role = entry['role'];
    return (role === 'assistant' || role === 'user') && typeof entry['text'] === 'string' && typeof entry['ts'] === 'number';
  });
}

function _memoryEvents(value: unknown): MyrmMemoryEventType[] {
  if (!Array.isArray(value)) { return []; }
  return value.flatMap((entry) => {
    if (!_isRecord(entry)) { return []; }
    const type = entry['type'];
    const summary = entry['summary'];
    const ts = entry['ts'];
    if (typeof type !== 'string' || typeof summary !== 'string' || typeof ts !== 'number') { return []; }
    return [{ 'summary': _clip(summary), 'ts': ts, 'type': type }];
  });
}

function _memoryReasoning(value: unknown): MyrmMemoryReasoningType[] {
  if (!Array.isArray(value)) { return []; }
  return value.flatMap((entry) => {
    if (!_isRecord(entry)) { return []; }
    const kind = entry['kind'];
    const observation = entry['observation'];
    const text = entry['text'];
    const ts = entry['ts'];
    if ((kind !== 'action' && kind !== 'final' && kind !== 'intent') || typeof text !== 'string' || typeof ts !== 'number') { return []; }
    if (observation !== null && typeof observation !== 'string') { return []; }
    return [{ 'kind': kind, 'observation': observation, 'text': _clip(text), 'ts': ts }];
  });
}

function _turnKey(turn: MyrmTurnType): string {
  const result = `${turn.ts.toString()}\u0000${turn.role}\u0000${turn.text}`;
  return result;
}

function _formatScalar(key: string, value: unknown): string | null {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return `${key}=${String(value)}`;
  }
  if (value === null) { return `${key}=null`; }
  if (Array.isArray(value)) { return `${key}=[${value.length.toString()}]`; }
  if (value instanceof Set) { return `${key}=[${value.size.toString()}]`; }
  if (_isRecord(value)) { return `${key}={...}`; }
  return null;
}

function _eventSummary(event: AppEventType): string {
  const parts: string[] = [];
  if (_isRecord(event)) {
    for (const [key, value] of Object.entries(event)) {
      if (key === 'type' || key === 'file') { continue; }
      const formatted = _formatScalar(key, value);
      if (formatted === null) { continue; }
      parts.push(formatted);
      if (parts.length >= EVENT_FIELD_LIMIT) { break; }
    }
  }
  return parts.length > 0 ? `${event.type}: ${parts.join(', ')}` : event.type;
}

function _formatArgs(args: Record<string, unknown>): string {
  const entries = Object.entries(args)
    .slice(0, EVENT_FIELD_LIMIT)
    .flatMap(([key, value]) => {
      const formatted = _formatScalar(key, value);
      return formatted === null ? [] : [formatted];
    });
  return entries.length > 0 ? entries.join(', ') : 'no args';
}

function _reasoningEntries(transcript: readonly MyrmTranscriptEntryType[], ts: number): MyrmMemoryReasoningType[] {
  const result = transcript.flatMap((entry): MyrmMemoryReasoningType[] => {
    if (entry.kind === 'memory') {
      return [];
    }
    if (entry.kind === 'intent') {
      return [{ 'kind': 'intent', 'observation': null, 'text': _clip(entry.thought), 'ts': ts }];
    }
    if (entry.step.step.type === 'action') {
      const text = `${entry.step.thought} Action ${entry.step.step.capability}(${_formatArgs(entry.step.step.args)}).`;
      return [{ 'kind': 'action', 'observation': entry.observation === null ? null : _clip(entry.observation), 'text': _clip(text), 'ts': ts }];
    }
    return [{ 'kind': 'final', 'observation': null, 'text': _clip(`${entry.step.thought} Final: ${entry.step.step.answer}`), 'ts': ts }];
  });
  return result;
}

function _uniqueRecentTurns(turns: readonly MyrmTurnType[]): MyrmTurnType[] {
  const seen = new Set<string>();
  const result: MyrmTurnType[] = [];
  for (const turn of [...turns].reverse()) {
    const key = _turnKey(turn);
    if (seen.has(key)) { continue; }
    seen.add(key);
    result.push(turn);
  }
  result.reverse();
  return result;
}

function _fifo<T>(items: readonly T[], maxEntries: number): T[] {
  const result = [...items].slice(-maxEntries);
  return result;
}

export class MyrmMemory {
  static readonly DEFAULT_MAX_ENTRIES = DEFAULT_MAX_ENTRIES;
  static readonly MAX_MAX_ENTRIES = MAX_MAX_ENTRIES;
  static readonly MIN_MAX_ENTRIES = MIN_MAX_ENTRIES;

  static clampMaxEntries(value: number): number {
    if (!Number.isFinite(value)) { return DEFAULT_MAX_ENTRIES; }
    return Math.max(MIN_MAX_ENTRIES, Math.min(MAX_MAX_ENTRIES, Math.round(value)));
  }

  static empty(maxEntries = DEFAULT_MAX_ENTRIES): MyrmMemoryType {
    return {
      'conversation': [],
      'enabled': true,
      'events': [],
      'maxEntries': MyrmMemory.clampMaxEntries(maxEntries),
      'reasoning': [],
      'version': 1
    };
  }

  static normalize(raw: unknown): MyrmMemoryType {
    if (!_isRecord(raw)) { return MyrmMemory.empty(); }
    const maxEntries = MyrmMemory.clampMaxEntries(typeof raw['maxEntries'] === 'number' ? raw['maxEntries'] : DEFAULT_MAX_ENTRIES);
    const memory = {
      'conversation': _turnArray(raw['conversation']) ? raw['conversation'] : [],
      'enabled': typeof raw['enabled'] === 'boolean' ? raw['enabled'] : true,
      'events': _memoryEvents(raw['events']),
      'maxEntries': maxEntries,
      'reasoning': _memoryReasoning(raw['reasoning']),
      'version': 1 as const
    };
    return MyrmMemory.trim(memory);
  }

  static trim(memory: MyrmMemoryType): MyrmMemoryType {
    const maxEntries = MyrmMemory.clampMaxEntries(memory.maxEntries);
    return {
      'conversation': _fifo(_uniqueRecentTurns(memory.conversation), maxEntries),
      'enabled': memory.enabled,
      'events': _fifo(memory.events, maxEntries),
      'maxEntries': maxEntries,
      'reasoning': _fifo(memory.reasoning, maxEntries),
      'version': 1
    };
  }

  static configure(memory: MyrmMemoryType, maxEntries: number): MyrmMemoryType {
    const result = MyrmMemory.trim({ ...memory, 'maxEntries': MyrmMemory.clampMaxEntries(maxEntries) });
    return result;
  }

  static setEnabled(memory: MyrmMemoryType, enabled: boolean): MyrmMemoryType {
    const result = MyrmMemory.trim({ ...memory, 'enabled': enabled });
    return result;
  }

  static clearEntries(memory: MyrmMemoryType): MyrmMemoryType {
    return {
      'conversation': [],
      'enabled': memory.enabled,
      'events': [],
      'maxEntries': memory.maxEntries,
      'reasoning': [],
      'version': 1
    };
  }

  static rememberConversation(memory: MyrmMemoryType, turns: readonly MyrmTurnType[]): MyrmMemoryType {
    if (!memory.enabled) { return MyrmMemory.trim(memory); }
    const result = MyrmMemory.trim({ ...memory, 'conversation': [...memory.conversation, ...turns] });
    return result;
  }

  static rememberRun(memory: MyrmMemoryType, input: {
    readonly 'events': readonly AppEventType[];
    readonly 'transcript': readonly MyrmTranscriptEntryType[];
    readonly 'turns': readonly MyrmTurnType[];
  }): MyrmMemoryType {
    if (!memory.enabled) { return MyrmMemory.trim(memory); }
    const ts = Date.now();
    const events = input.events.map((event) => {
      return { 'summary': _clip(_eventSummary(event)), 'ts': ts, 'type': event.type };
    });
    return MyrmMemory.trim({
      ...memory,
      'conversation': [...memory.conversation, ...input.turns],
      'events': [...memory.events, ...events],
      'reasoning': [...memory.reasoning, ..._reasoningEntries(input.transcript, ts)]
    });
  }

  static forPrompt(memory: MyrmMemoryType, currentConversation: readonly MyrmTurnType[]): MyrmMemoryType {
    if (!memory.enabled) {
      return MyrmMemory.clearEntries(MyrmMemory.setEnabled(memory, false));
    }
    const current = new Set(currentConversation.map(_turnKey));
    return MyrmMemory.trim({
      ...memory,
      'conversation': memory.conversation.filter((turn) => { return !current.has(_turnKey(turn)); })
    });
  }

  static describe(memory: MyrmMemoryType): string[] {
    if (!memory.enabled) { return ['Durable memory disabled.']; }
    const lines: string[] = [];
    if (memory.conversation.length > 0) {
      lines.push(`conversation: ${memory.conversation.map((turn) => { const result = `${turn.role}: ${turn.text}`;
        return result; }).join(' | ')}`);
    }
    if (memory.events.length > 0) {
      lines.push(`events: ${memory.events.map((event) => { const result = event.summary;
        return result; }).join(' | ')}`);
    }
    if (memory.reasoning.length > 0) {
      lines.push(`reasoning: ${memory.reasoning.map((entry) => { const result = `${entry.kind}: ${entry.text}`;
        return result; }).join(' | ')}`);
    }
    if (lines.length === 0) { return ['No durable memory matched this run.']; }
    return lines;
  }

  static isValidRole(value: unknown): value is MyrmTurnType['role'] {
    return value === 'assistant' || value === 'user';
  }

  static isStringArray(value: unknown): value is string[] {
    const result = _stringArray(value);
    return result;
  }
}
