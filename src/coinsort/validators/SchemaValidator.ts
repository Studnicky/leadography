/**
 * Coin-sorter: structural schema classifier and JSON Schema validator.
 *
 * Wraps AJV to provide two operations:
 * - `validate()` — validate an object against an ordered list of schemas
 * - `classify()` — classify an object against a named map of schemas,
 *   returning `pass` / `fail` buckets plus aggregate counts
 *
 * The validation cache is an LRU cache bounded by `cacheSize`. Cache keys
 * are derived from joined schema `$id` / `title` values plus the JSON serialisation
 * of the object — no `node:crypto` dependency.
 *
 * @module
 */

import type { ValidateFunction } from 'ajv';

import { LruCache } from '@studnicky/cache';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';

import type { SchemaValidatorInterface } from '../interfaces/SchemaValidatorInterface.js';
import type { CacheStatsType } from '../types/CacheStatsType.js';
import type { JsonSchemaType } from '../types/JsonSchemaInterface.js';
import type { MultiSchemaValidationResultType } from '../types/MultiSchemaValidationResultType.js';
import type { SchemaValidationDetailType } from '../types/SchemaValidationDetailType.js';
import type { SchemaValidationOptionsType } from '../types/SchemaValidationOptionsType.js';
import type { ValidationErrorType } from '../types/ValidationErrorType.js';
import type { ValidationResultType } from '../types/ValidationResultType.js';

import { validateConfig } from '../config/validateConfig.js';
import { LEADING_SLASH_PATTERN } from '../constants/LEADING_SLASH_PATTERN.js';
import { isNonEmptyId } from '../utils/isNonEmptyId.js';

/**
 * Structural schema classifier and JSON Schema validator.
 *
 * @example
 * ```typescript
 * const validator = SchemaValidator.create();
 *
 * // Classify against named schemas (the coin-sorter use case)
 * const result = validator.classify(obj, {
 *   'lead-event': leadEventSchema,
 *   'click-event': clickEventSchema
 * });
 * console.log(result.pass);   // { 'lead-event': { valid: true, errors: [] } }
 * console.log(result.fail);   // { 'click-event': { valid: false, errors: [...] } }
 *
 * // Validate against multiple schemas at once
 * const vr = validator.validate(obj, [baseSchema, extendedSchema]);
 * ```
 */
export class SchemaValidator implements SchemaValidatorInterface {
  protected ajv: Ajv;

  protected readonly defaultOptions: SchemaValidationOptionsType;
  protected validationCache: LruCache<string, ValidationResultType> | undefined;
  private cacheHits = 0;
  private cacheMisses = 0;
  protected constructor(config?: Partial<SchemaValidationOptionsType>) {
    this.defaultOptions = validateConfig(config ?? {});
    this.ajv = this.buildAjv();

    if (
      this.defaultOptions.cacheSize !== undefined
      && this.defaultOptions.cacheSize > 0
    ) {
      this.validationCache = LruCache.builder<string, ValidationResultType>()
        .withCapacity(this.defaultOptions.cacheSize)
        .build();
    }
  }

  /** Factory method — preferred over calling `new` directly. */
  public static create(config?: Partial<SchemaValidationOptionsType>): SchemaValidator {
    return new SchemaValidator(config);
  }

  /**
   * Classifies `jsonObject` against a record of named schemas.
   *
   * Each schema is validated independently; results are split into `pass`
   * and `fail` buckets. The overall `allValid` flag is `true` only when
   * every schema passes.
   *
   * @example
   * ```typescript
   * const result = validator.classify(data, {
   *   'user': userSchema,
   *   'device': deviceSchema
   * });
   * console.log(result.passCount); // 1
   * console.log(result.failCount); // 1
   * ```
   */
  public classify(
    jsonObject: Record<string, unknown>,
    schemas: Record<string, JsonSchemaType>,
    options?: Partial<SchemaValidationOptionsType>
  ): MultiSchemaValidationResultType {
    const pass: Record<string, SchemaValidationDetailType> = {};
    const fail: Record<string, SchemaValidationDetailType> = {};

    for (const [schemaName, schema] of Object.entries(schemas)) {
      const result = this.validate(jsonObject, [schema], options);

      const detail: SchemaValidationDetailType = {
        'errors': result.errors,
        'schemaName': schemaName,
        'valid': result.valid
      };

      if (result.valid) {
        pass[schemaName] = detail;
      }
      else {
        fail[schemaName] = detail;
      }
    }

    return {
      'allValid': Object.keys(fail).length === 0,
      'fail': fail,
      'failCount': Object.keys(fail).length,
      'pass': pass,
      'passCount': Object.keys(pass).length
    };
  }

  /**
   * Resets the validation cache and re-initialises a fresh AJV instance.
   *
   * Clears compiled schemas as well as the cache hit/miss counters.
   */
  public clearCache(): void {
    if (this.validationCache !== undefined) {
      this.validationCache.clear();
    }

    this.cacheHits = 0;
    this.cacheMisses = 0;
    this.ajv = this.buildAjv();
  }

  /**
   * Returns a snapshot of cache performance metrics.
   *
   * Returns `undefined` when caching is disabled (`cacheSize === 0`).
   */
  public getCacheStats(): CacheStatsType | undefined {
    if (this.validationCache === undefined) {
      return undefined;
    }

    const total = this.cacheHits + this.cacheMisses;

    return {
      'hitRate': total > 0 ? this.cacheHits / total : 0,
      'hits': this.cacheHits,
      'misses': this.cacheMisses,
      'size': this.validationCache.size
    };
  }

  /**
   * Validates `jsonObject` against an ordered list of schemas.
   *
   * Errors from all schemas are collected into a single array.
   * The result is invalid if any schema fails.
   *
   * When `cacheSize > 0`, results are memoised by a key derived from the
   * schema identifiers and the serialised object.
   */
  public validate(
    jsonObject: Record<string, unknown>,
    schemas: JsonSchemaType[],
    options?: Partial<SchemaValidationOptionsType>
  ): ValidationResultType {
    const resolvedOptions
      = options === undefined
        ? this.defaultOptions
        : validateConfig({ ...this.defaultOptions, ...options });

    const cacheKey
      = this.validationCache === undefined
        ? undefined
        : `${schemas.map((s) => { return s.$id ?? s.title ?? ''; }).join('|')}::${JSON.stringify(jsonObject)}`;

    if (cacheKey !== undefined && this.validationCache !== undefined) {
      const cached = this.validationCache.get(cacheKey);

      if (cached !== undefined) {
        this.cacheHits++;

        return cached;
      }

      this.cacheMisses++;
    }

    const allErrors: ValidationErrorType[] = [];

    for (let i = 0; i < schemas.length; i++) {
      const schema = schemas[i];

      if (schema === undefined) {
        continue;
      }

      if (resolvedOptions.allowCustomExtensions === true) {
        schema.additionalProperties = true;
      }

      let validateFunc: ValidateFunction;
      const schemaId = schema.$id;

      if (isNonEmptyId(schemaId)) {
        const existing = this.ajv.getSchema(schemaId);

        validateFunc = existing ?? this.ajv.compile(schema);
      }
      else {
        validateFunc = this.ajv.compile(schema);
      }

      const valid = validateFunc(jsonObject);

      if (!valid && validateFunc.errors !== null && validateFunc.errors !== undefined) {
        for (const error of validateFunc.errors) {
          const instancePath = error.instancePath.replace(LEADING_SLASH_PATTERN, '');
          const params = error.params as Record<string, unknown>;
          const missingProperty
            = typeof params['missingProperty'] === 'string'
              ? params['missingProperty']
              : undefined;
          const fieldValue = instancePath === '' ? missingProperty : instancePath;

          const baseError: ValidationErrorType = {
            'code': error.keyword,
            'message': error.message ?? 'Validation error'
          };

          if (fieldValue !== undefined && fieldValue !== '') {
            baseError.field = fieldValue;
          }

          const finalError: ValidationErrorType
            = schemas.length > 1
              ? { ...baseError, 'message': `[Schema ${i}] ${baseError.message}` }
              : baseError;

          allErrors.push(finalError);
        }
      }
    }

    const result: ValidationResultType = {
      'errors': allErrors,
      'valid': allErrors.length === 0
    };

    if (cacheKey !== undefined && this.validationCache !== undefined) {
      this.validationCache.set(cacheKey, result);
    }

    return result;
  }

  /**
   * Validates multiple objects in a single pass.
   *
   * Returns a `Map` keyed by the index of each object in the input array.
   */
  public validateMany(
    jsonObjects: Record<string, unknown>[],
    schemas: JsonSchemaType[],
    options?: Partial<SchemaValidationOptionsType>
  ): Map<number, ValidationResultType> {
    const results = new Map<number, ValidationResultType>();

    for (const [i, jsonObject] of jsonObjects.entries()) {
      results.set(i, this.validate(jsonObject, schemas, options));
    }

    return results;
  }

  /** Builds a fresh AJV instance with consistent options. */
  private buildAjv(): Ajv {
    const instance = new Ajv({
      'allErrors': true,
      'strict': this.defaultOptions.strict ?? false,
      'validateFormats': true,
      'validateSchema': true,
      'verbose': true
    });

    addFormats(instance);

    return instance;
  }
}
