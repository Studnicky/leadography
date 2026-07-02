/**
 * SchemaIntrospect — pure, synchronous, browser-safe schema annotation reader.
 *
 * Reads json-schema annotations from schema objects and returns a serialisable
 * description model the FE can render. No Node.js-specific APIs; safe for
 * browser consumption.
 *
 * @module
 */

import { AllPrimitives } from './AllPrimitives.js';
import { ConfigEntity } from './config/ConfigEntity.js';

// ── Primitive lookup ─────────────────────────────────────────────────────────

const _primitiveMap = new Map<string, Record<string, unknown>>(
  AllPrimitives.map((p: (typeof AllPrimitives)[number]): [string, Record<string, unknown>] => {
    return [p.$id, p];
  })
);

// ── Module-scope helpers (unexported) ────────────────────────────────────────

function _asRecord(val: unknown): Record<string, unknown> | undefined {
  if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return undefined;
}

function _asString(val: unknown): string | undefined {
  if (typeof val === 'string') { return val; }
  return undefined;
}

function _asNumber(val: unknown): number | undefined {
  if (typeof val === 'number') { return val; }
  return undefined;
}

function _asArray(val: unknown): readonly unknown[] | undefined {
  if (Array.isArray(val)) { return val as unknown[]; }
  return undefined;
}

function _humanizeKey(key: string): string {
  const parts = key.split(/(?=[A-Z])/);
  const joined = parts.join(' ').toLowerCase();
  if (joined.length === 0) { return joined; }
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)}`;
}

function _deriveControl(node: Record<string, unknown>): SchemaIntrospect.ControlType {
  const enumArr = _asArray(node['enum']);
  if (enumArr !== undefined) {
    const options: string[] = [];
    enumArr.forEach((item: unknown): void => {
      const s = _asString(item);
      if (s !== undefined) { options.push(s); }
    });
    return { 'options': options, 'type': 'enum' };
  }
  const typeStr = _asString(node['type']);
  if (typeStr === 'boolean') { return { 'type': 'boolean' }; }
  if (typeStr === 'number' || typeStr === 'integer') {
    const ctrl: { 'max'?: number; 'min'?: number; 'type': 'number' } = { 'type': 'number' };
    const maxVal = _asNumber(node['maximum']);
    const minVal = _asNumber(node['minimum']);
    if (minVal !== undefined) { ctrl.min = minVal; }
    if (maxVal !== undefined) { ctrl.max = maxVal; }
    return ctrl;
  }
  return { 'type': 'string' };
}

function _resolvePropertyControl(propDef: unknown): SchemaIntrospect.ControlType {
  const rec = _asRecord(propDef);
  if (rec === undefined) { return { 'type': 'string' }; }
  const ref = _asString(rec['$ref']);
  if (ref !== undefined) {
    const prim = _primitiveMap.get(ref);
    if (prim !== undefined) { return _deriveControl(prim); }
  }
  const anyOf = _asArray(rec['anyOf']);
  if (anyOf !== undefined) {
    let found: SchemaIntrospect.ControlType | undefined;
    anyOf.forEach((arm: unknown): void => {
      if (found !== undefined) { return; }
      const armRec = _asRecord(arm);
      if (armRec === undefined) { return; }
      if (_asString(armRec['type']) === 'null') { return; }
      found = _resolvePropertyControl(arm);
    });
    if (found !== undefined) { return found; }
  }
  return _deriveControl(rec);
}

function _collectMergedProps(schema: SchemaIntrospect.SchemaLikeInterface): Record<string, unknown> {
  const merged: Record<string, unknown> = {};
  if (schema.properties !== undefined) {
    Object.entries(schema.properties).forEach(([key, val]: [string, unknown]): void => {
      merged[key] = val;
    });
  }
  if (schema.allOf !== undefined) {
    schema.allOf.forEach((item: unknown): void => {
      const itemRec = _asRecord(item);
      if (itemRec === undefined) { return; }
      const itemProps = _asRecord(itemRec['properties']);
      if (itemProps === undefined) { return; }
      Object.entries(itemProps).forEach(([key, val]: [string, unknown]): void => {
        merged[key] = val;
      });
    });
  }
  return merged;
}

function _buildFieldDescriptor(
  key: string,
  propDef: unknown
): SchemaIntrospect.FieldDescriptorType | undefined {
  const propRec = _asRecord(propDef);
  if (
    propRec !== undefined
    && _asRecord(propRec['properties']) !== undefined
    && _asString(propRec['type']) === 'object'
  ) {
    return undefined;
  }
  const description = _asString(propRec?.['description']) ?? '';
  const titleVal = propRec !== undefined ? _asString(propRec['title']) : undefined;
  const label = titleVal ?? _humanizeKey(key);
  return {
    'control': _resolvePropertyControl(propDef),
    'description': description,
    'label': label,
    'path': key
  };
}

// ── Public namespace ─────────────────────────────────────────────────────────

/**
 * Pure, synchronous schema annotation reader. Converts json-schema objects into
 * serialisable descriptor models for FE rendering. Browser-safe: no fs or
 * Node.js APIs.
 */
export namespace SchemaIntrospect {

  export interface SchemaLikeInterface {
    readonly 'allOf'?: readonly unknown[];
    readonly 'examples'?: readonly unknown[];
    readonly 'properties'?: Readonly<Record<string, unknown>>;
  }

  export type ControlType =
    | { 'type': 'boolean' }
    | { 'options': string[]; 'type': 'enum' }
    | { 'max'?: number; 'min'?: number; 'step'?: number; 'type': 'number' }
    | { 'type': 'string' };

  export type FieldDescriptorType = {
    'control': ControlType;
    'description': string;
    'label': string;
    'path': string;
  };

  export type GroupedFieldsType = {
    'fields': FieldDescriptorType[];
    'group': string;
    'groupDescription': string;
  };

  export function fields(opts: { 'schema': SchemaLikeInterface }): FieldDescriptorType[] {
    const merged = _collectMergedProps(opts.schema);
    const result: FieldDescriptorType[] = [];
    Object.entries(merged).forEach(([key, propDef]: [string, unknown]): void => {
      const descriptor = _buildFieldDescriptor(key, propDef);
      if (descriptor !== undefined) { result.push(descriptor); }
    });
    return result;
  }

  export function examples(opts: { 'schema': SchemaLikeInterface }): readonly unknown[] {
    return _asArray(opts.schema.examples) ?? [];
  }

  export function configFields(): GroupedFieldsType[] {
    const groups: GroupedFieldsType[] = [];
    Object.entries(ConfigEntity.Schema.properties).forEach(([groupKey, groupDef]: [string, unknown]): void => {
      const groupRec = _asRecord(groupDef);
      if (groupRec === undefined) { return; }
      const groupDesc = _asString(groupRec['description']) ?? '';
      const nestedProps = _asRecord(groupRec['properties']);

      if (nestedProps !== undefined) {
        const groupFields: FieldDescriptorType[] = [];
        Object.entries(nestedProps).forEach(([fieldKey, fieldDef]: [string, unknown]): void => {
          const fieldRec = _asRecord(fieldDef);
          // Two-level nesting: when the field itself is an object with sub-properties
          // (e.g. signals.validity → { enabled, weight }), iterate one level deeper.
          if (
            fieldRec !== undefined
            && _asRecord(fieldRec['properties']) !== undefined
            && _asString(fieldRec['type']) === 'object'
          ) {
            const subProps = _asRecord(fieldRec['properties'])!;
            Object.entries(subProps).forEach(([subKey, subDef]: [string, unknown]): void => {
              const subRec = _asRecord(subDef);
              const description = _asString(subRec?.['description']) ?? '';
              groupFields.push({
                'control': _resolvePropertyControl(subDef),
                'description': description,
                'label': _humanizeKey(`${fieldKey} ${subKey}`),
                'path': `${groupKey}.${fieldKey}.${subKey}`
              });
            });
          } else {
            const description = _asString(fieldRec?.['description']) ?? '';
            groupFields.push({
              'control': _resolvePropertyControl(fieldDef),
              'description': description,
              'label': _humanizeKey(fieldKey),
              'path': `${groupKey}.${fieldKey}`
            });
          }
        });
        groups.push({ 'fields': groupFields, 'group': groupKey, 'groupDescription': groupDesc });
      } else {
        groups.push({
          'fields': [{
            'control': _resolvePropertyControl(groupDef),
            'description': groupDesc,
            'label': _humanizeKey(groupKey),
            'path': groupKey
          }],
          'group': groupKey,
          'groupDescription': groupDesc
        });
      }
    });
    return groups;
  }

}
