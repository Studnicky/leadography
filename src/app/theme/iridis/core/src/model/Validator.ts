import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv';

import type {
  ValidationErrorInterfaceType,
  ValidationResultInterfaceType
} from '../types/index.ts';
import type { SchemaInterfaceType } from './SchemaInterfaceType.ts';

import { ColorRecordSchema }      from './ColorRecordSchema.ts';
import { InputSchema }            from './InputSchema.ts';
import { PaletteStateSchema }     from './PaletteStateSchema.ts';
import { PluginSchema }           from './PluginSchema.ts';
import { RoleSchemaSchema }       from './RoleSchemaSchema.ts';
import { TaskManifestSchema }     from './TaskManifestSchema.ts';

/**
 * Builds a configured ajv instance with the shared schema registry.
 */
class AjvFactory {
  static make(): Ajv {
    const ajv = new Ajv({
      'allErrors':        true,
      'removeAdditional': false,
      'strict':           false
    });
    // Register all cross-referenced schemas up front
    ajv.addSchema(ColorRecordSchema);
    ajv.addSchema(InputSchema);
    ajv.addSchema(PaletteStateSchema);
    ajv.addSchema(PluginSchema);
    ajv.addSchema(RoleSchemaSchema);
    ajv.addSchema(TaskManifestSchema);
    return ajv;
  }
}

/**
 * Normalise the ajv instancePath ("/a/b/0") to the legacy format ("a.b[0]").
 * - Leading slash is dropped
 * - Interior slashes before digit-only segments become "[N]"
 * - Other interior slashes become "."
 *
 * The legacy hand-rolled validator used dot-separated paths with bracket
 * notation for array indices (e.g. "color.hex", "items[1]"). Tests assert
 * against this format, so we preserve it here.
 */
function normalisePath(instancePath: string, keyword: string, params: Record<string, unknown>): string {
  if (keyword === 'required') {
    const missing = params['missingProperty'] as string | undefined;
    if (missing !== undefined) {
      const base = instancePath.replace(/^\//, '').replace(/\//g, '.');
      return base === '' ? missing : `${base}.${missing}`;
    }
  }

  if (instancePath === '') { return ''; }

  const segments = instancePath.replace(/^\//, '').split('/');
  let result = '';
  for (const seg of segments) {
    if (/^\d+$/.test(seg)) {
      result += `[${seg}]`;
    } else {
      result += result === '' ? seg : `.${seg}`;
    }
  }
  return result;
}

class AdditionalProperties {
  static format(params: Record<string, unknown>, _value: unknown): string {
    const prop = params['additionalProperty'] as string;
    return `additional property "${prop}" is not allowed`;
  }
}

class Enum {
  static format(params: Record<string, unknown>, value: unknown): string {
    const allowed = params['allowedValues'] as unknown[];
    return `expected one of [${allowed.join(', ')}], got ${String(value)}`;
  }
}

class Maximum {
  static format(params: Record<string, unknown>, value: unknown): string {
    const limit = params['limit'] as number;
    return `${String(value)} is greater than maximum ${limit}`;
  }
}

class MaxItems {
  static format(params: Record<string, unknown>, value: unknown): string {
    const limit  = params['limit'] as number;
    const actual = Array.isArray(value) ? value.length : 0;
    return `array length ${actual} is greater than maxItems ${limit}`;
  }
}

class Minimum {
  static format(params: Record<string, unknown>, value: unknown): string {
    const limit = params['limit'] as number;
    return `${String(value)} is less than minimum ${limit}`;
  }
}

class MinItems {
  static format(params: Record<string, unknown>, value: unknown): string {
    const limit  = params['limit'] as number;
    const actual = Array.isArray(value) ? value.length : 0;
    return `array length ${actual} is less than minItems ${limit}`;
  }
}

class Pattern {
  static format(params: Record<string, unknown>, value: unknown): string {
    const pattern = params['pattern'] as string;
    return `value "${String(value)}" does not match pattern ${pattern}`;
  }
}

class Required {
  static format(params: Record<string, unknown>, _value: unknown): string {
    const prop = params['missingProperty'] as string;
    return `required property "${prop}" is missing`;
  }
}

class Type {
  static format(params: Record<string, unknown>, value: unknown): string {
    const expected = (params['type'] as string | string[]);
    const expectedStr = Array.isArray(expected) ? expected.join(' | ') : expected;
    let actual: string;
    if (value === null) {
      actual = 'null';
    } else if (Array.isArray(value)) {
      actual = 'array';
    } else {
      actual = typeof value;
    }
    return `expected ${expectedStr}, got ${actual}`;
  }
}

const MESSAGE_FORMATTERS: Record<string, (params: Record<string, unknown>, value: unknown) => string> = {
  'additionalProperties': AdditionalProperties.format,
  'enum':                 Enum.format,
  'maximum':              Maximum.format,
  'maxItems':             MaxItems.format,
  'minimum':              Minimum.format,
  'minItems':             MinItems.format,
  'pattern':              Pattern.format,
  'required':             Required.format,
  'type':                 Type.format
};

/**
 * Normalise an ajv error message to the legacy format the existing tests
 * expect. The hand-rolled validator produced specific phrasing; we mirror
 * it here so all tests continue to pass without modification.
 *
 * Legacy messages:
 *   type:                "expected {type}, got {actual}"
 *   required:            "required property \"{name}\" is missing"
 *   additionalProperties:"additional property \"{name}\" is not allowed"
 *   minItems:            "array length {n} is less than minItems {limit}"
 *   maxItems:            "array length {n} is greater than maxItems {limit}"
 *   minimum:             "{value} is less than minimum {limit}"
 *   maximum:             "{value} is greater than maximum {limit}"
 *   pattern:             "value \"{value}\" does not match pattern {pattern}"
 *   enum:                "expected one of [{values}], got {value}"
 */
function normaliseMessage(
  e:     ErrorObject,
  value: unknown
): string {
  const params = e.params as Record<string, unknown>;

  return MESSAGE_FORMATTERS[e.keyword]?.(params, value) ?? e.message ?? 'validation error';
}

/**
 * Resolves the actual data value at the instancePath for an ajv error.
 * Used to produce legacy-style messages that reference the actual value.
 */
class Value {
  static resolve(root: unknown, instancePath: string): unknown {
    if (instancePath === '') { return root; }
    const segments = instancePath.replace(/^\//, '').split('/');
    let current: unknown = root;
    for (const seg of segments) {
      if (current === null || current === undefined) { return undefined; }
      if (typeof current === 'object' && !Array.isArray(current)) {
        current = (current as Record<string, unknown>)[seg];
      } else if (Array.isArray(current)) {
        current = current[Number(seg)];
      } else {
        return undefined;
      }
    }
    return current;
  }
}

/**
 * Cached validator wrapper backed by ajv.
 *
 * `compile()` cost is paid once per unique schema object (identity cache).
 * Subsequent `validate()` calls with the same schema object are O(1) lookup
 * + O(n) walk — no recompilation.
 *
 * Error messages are normalised to match the legacy hand-rolled validator
 * format so all existing test assertions continue to pass.
 */
export class Validator {
  private readonly ajv:   Ajv;
  private readonly cache: WeakMap<object, ValidateFunction>;

  constructor() {
    this.ajv   = AjvFactory.make();
    this.cache = new WeakMap();
  }

  validate(schema: SchemaInterfaceType, value: unknown): ValidationResultInterfaceType {
    let fn = this.cache.get(schema);
    if (fn === undefined) {
      fn = this.ajv.compile(schema);
      this.cache.set(schema, fn);
    }

    const valid = fn(value);
    if (valid) {
      return { 'errors': [], 'valid': true };
    }

    const errors: ValidationErrorInterfaceType[] = (fn.errors ?? []).map((e) => {
      const params = e.params as Record<string, unknown>;
      const path   = normalisePath(e.instancePath, e.keyword, params);
      const actual = Value.resolve(value, e.instancePath);
      const msg    = normaliseMessage(e, actual);
      return { 'message': msg, 'path': path };
    });

    return { 'errors': errors, 'valid': false };
  }

  /**
   * Attempt to compile a schema to verify it is well-formed.
   * Returns true if the schema compiles without error, false otherwise.
   */
  tryCompile(schema: SchemaInterfaceType): boolean {
    try {
      this.ajv.compile(schema);
      return true;
    } catch {
      return false;
    }
  }
}
