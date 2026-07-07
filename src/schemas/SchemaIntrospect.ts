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

// ── Module-scope domain helpers (unexported) ─────────────────────────────────

class SchemaNode {
  static asRecord(val: unknown): Record<string, unknown> | undefined {
    if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
      return val as Record<string, unknown>;
    }
    return undefined;
  }

  static asString(val: unknown): string | undefined {
    if (typeof val === 'string') { return val; }
    return undefined;
  }

  static asNumber(val: unknown): number | undefined {
    if (typeof val === 'number') { return val; }
    return undefined;
  }

  static asArray(val: unknown): readonly unknown[] | undefined {
    if (Array.isArray(val)) { return val as unknown[]; }
    return undefined;
  }

  static humanizeKey(key: string): string {
    const parts = key.split(/(?=[A-Z])/);
    const joined = parts.join(' ').toLowerCase();
    if (joined.length === 0) { return joined; }
    return `${joined.charAt(0).toUpperCase()}${joined.slice(1)}`;
  }

  static deriveControl(node: Record<string, unknown>): SchemaIntrospect.ControlType {
    const enumArr = SchemaNode.asArray(node['enum']);
    if (enumArr !== undefined) {
      const options: string[] = [];
      enumArr.forEach((item: unknown): void => {
        const s = SchemaNode.asString(item);
        if (s !== undefined) { options.push(s); }
      });
      return { 'options': options, 'type': 'enum' };
    }
    const typeStr = SchemaNode.asString(node['type']);
    if (typeStr === 'boolean') { return { 'type': 'boolean' }; }
    if (typeStr === 'number' || typeStr === 'integer') {
      const ctrl: { 'max'?: number; 'min'?: number; 'type': 'number' } = { 'type': 'number' };
      const maxVal = SchemaNode.asNumber(node['maximum']);
      const minVal = SchemaNode.asNumber(node['minimum']);
      if (minVal !== undefined) { ctrl.min = minVal; }
      if (maxVal !== undefined) { ctrl.max = maxVal; }
      return ctrl;
    }
    return { 'type': 'string' };
  }

  static resolvePropertyControl(propDef: unknown): SchemaIntrospect.ControlType {
    const rec = SchemaNode.asRecord(propDef);
    if (rec === undefined) { return { 'type': 'string' }; }
    const ref = SchemaNode.asString(rec['$ref']);
    if (ref !== undefined) {
      const prim = _primitiveMap.get(ref);
      if (prim !== undefined) { return SchemaNode.deriveControl(prim); }
    }
    const anyOf = SchemaNode.asArray(rec['anyOf']);
    if (anyOf !== undefined) {
      let found: SchemaIntrospect.ControlType | undefined;
      anyOf.forEach((arm: unknown): void => {
        if (found !== undefined) { return; }
        const armRec = SchemaNode.asRecord(arm);
        if (armRec === undefined) { return; }
        if (SchemaNode.asString(armRec['type']) === 'null') { return; }
        found = SchemaNode.resolvePropertyControl(arm);
      });
      if (found !== undefined) { return found; }
    }
    return SchemaNode.deriveControl(rec);
  }

  static collectMergedProps(schema: SchemaIntrospect.SchemaLikeInterface): Record<string, unknown> {
    const merged: Record<string, unknown> = {};
    if (schema.properties !== undefined) {
      Object.entries(schema.properties).forEach(([key, val]: [string, unknown]): void => {
        merged[key] = val;
      });
    }
    if (schema.allOf !== undefined) {
      schema.allOf.forEach((item: unknown): void => {
        const itemRec = SchemaNode.asRecord(item);
        if (itemRec === undefined) { return; }
        const itemProps = SchemaNode.asRecord(itemRec['properties']);
        if (itemProps === undefined) { return; }
        Object.entries(itemProps).forEach(([key, val]: [string, unknown]): void => {
          merged[key] = val;
        });
      });
    }
    return merged;
  }

  static buildFieldDescriptor(
    key: string,
    propDef: unknown
  ): SchemaIntrospect.FieldDescriptorType | undefined {
    const propRec = SchemaNode.asRecord(propDef);
    if (
      propRec !== undefined
      && SchemaNode.asRecord(propRec['properties']) !== undefined
      && SchemaNode.asString(propRec['type']) === 'object'
    ) {
      return undefined;
    }
    const description = SchemaNode.asString(propRec?.['description']) ?? '';
    const titleVal = propRec !== undefined ? SchemaNode.asString(propRec['title']) : undefined;
    const label = titleVal ?? SchemaNode.humanizeKey(key);
    return {
      'control': SchemaNode.resolvePropertyControl(propDef),
      'description': description,
      'label': label,
      'path': key
    };
  }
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
    const merged = SchemaNode.collectMergedProps(opts.schema);
    const result: FieldDescriptorType[] = [];
    Object.entries(merged).forEach(([key, propDef]: [string, unknown]): void => {
      const descriptor = SchemaNode.buildFieldDescriptor(key, propDef);
      if (descriptor !== undefined) { result.push(descriptor); }
    });
    return result;
  }

  export function examples(opts: { 'schema': SchemaLikeInterface }): readonly unknown[] {
    return SchemaNode.asArray(opts.schema.examples) ?? [];
  }

  export function configFields(): GroupedFieldsType[] {
    const groups: GroupedFieldsType[] = [];
    Object.entries(ConfigEntity.Schema.properties).forEach(([groupKey, groupDef]: [string, unknown]): void => {
      const groupRec = SchemaNode.asRecord(groupDef);
      if (groupRec === undefined) { return; }
      const groupDesc = SchemaNode.asString(groupRec['description']) ?? '';
      const nestedProps = SchemaNode.asRecord(groupRec['properties']);

      if (nestedProps !== undefined) {
        const groupFields: FieldDescriptorType[] = [];
        Object.entries(nestedProps).forEach(([fieldKey, fieldDef]: [string, unknown]): void => {
          const fieldRec = SchemaNode.asRecord(fieldDef);
          // Two-level nesting: when the field itself is an object with sub-properties
          // (e.g. signals.validity → { enabled, weight }), iterate one level deeper.
          if (
            fieldRec !== undefined
            && SchemaNode.asRecord(fieldRec['properties']) !== undefined
            && SchemaNode.asString(fieldRec['type']) === 'object'
          ) {
            const subProps = SchemaNode.asRecord(fieldRec['properties'])!;
            Object.entries(subProps).forEach(([subKey, subDef]: [string, unknown]): void => {
              const subRec = SchemaNode.asRecord(subDef);
              const description = SchemaNode.asString(subRec?.['description']) ?? '';
              groupFields.push({
                'control': SchemaNode.resolvePropertyControl(subDef),
                'description': description,
                'label': SchemaNode.humanizeKey(`${fieldKey} ${subKey}`),
                'path': `${groupKey}.${fieldKey}.${subKey}`
              });
            });
          } else {
            const description = SchemaNode.asString(fieldRec?.['description']) ?? '';
            groupFields.push({
              'control': SchemaNode.resolvePropertyControl(fieldDef),
              'description': description,
              'label': SchemaNode.humanizeKey(fieldKey),
              'path': `${groupKey}.${fieldKey}`
            });
          }
        });
        groups.push({ 'fields': groupFields, 'group': groupKey, 'groupDescription': groupDesc });
      } else {
        groups.push({
          'fields': [{
            'control': SchemaNode.resolvePropertyControl(groupDef),
            'description': groupDesc,
            'label': SchemaNode.humanizeKey(groupKey),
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
