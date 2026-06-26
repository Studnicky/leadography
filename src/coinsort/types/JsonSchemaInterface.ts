/**
 * JSON Schema Draft-07 types used for validation with AJV.
 *
 * @module
 */

/**
 * JSON Schema Draft-07 property definition (nested within a root schema).
 */
export type JsonSchemaPropertyType = {
  /** Index signature for additional JSON Schema keywords. */
  [key: string]: unknown
  /** Reference to another schema definition via JSON Pointer. */
  '$ref'?: string
  /** Whether additional properties are allowed, or a schema for them. */
  'additionalProperties'?: boolean | JsonSchemaPropertyType
  /** Property must match all of these schemas. */
  'allOf'?: JsonSchemaPropertyType[]
  /** Property must match at least one of these schemas. */
  'anyOf'?: JsonSchemaPropertyType[]
  /** Constant value the property must equal. */
  'const'?: unknown
  /** Human-readable description. */
  'description'?: string
  /** Enumeration of allowed values. */
  'enum'?: (number | string)[]
  /** Format constraint for string types. */
  'format'?: string
  /** Schema for array items. */
  'items'?: JsonSchemaPropertyType
  /** Maximum value for numbers (inclusive). */
  'maximum'?: number
  /** Maximum array length. */
  'maxItems'?: number
  /** Maximum string length. */
  'maxLength'?: number
  /** Minimum value for numbers (inclusive). */
  'minimum'?: number
  /** Minimum array length. */
  'minItems'?: number
  /** Minimum string length. */
  'minLength'?: number
  /** Property must not match this schema. */
  'not'?: JsonSchemaPropertyType
  /** Property must match exactly one of these schemas. */
  'oneOf'?: JsonSchemaPropertyType[]
  /** Regular expression pattern for string validation. */
  'pattern'?: string
  /** Schemas for nested object properties. */
  'properties'?: Record<string, JsonSchemaPropertyType>
  /** JSON type(s) for this property. */
  'type'?: string | string[]
  /** Whether array items must be unique. */
  'uniqueItems'?: boolean
};

/**
 * JSON Schema Draft-07 root schema accepted by AJV.
 */
export type JsonSchemaType = {
  /** Index signature for additional JSON Schema keywords. */
  [key: string]: unknown
  /** Unique identifier URI for this schema. */
  '$id'?: string
  /** JSON Schema specification URI. */
  '$schema'?: string
  /** Whether additional properties are allowed, or a schema for them. */
  'additionalProperties'?: boolean | JsonSchemaPropertyType
  /** Schema must match all of these schemas. */
  'allOf'?: JsonSchemaType[]
  /** Schema must match at least one of these schemas. */
  'anyOf'?: JsonSchemaType[]
  /** Reusable schema definitions referenced via `$ref`. */
  'definitions'?: Record<string, JsonSchemaPropertyType>
  /** Human-readable description. */
  'description'?: string
  /** Schema must not match this schema. */
  'not'?: JsonSchemaType
  /** Schema must match exactly one of these schemas. */
  'oneOf'?: JsonSchemaType[]
  /** Schemas for the root object's properties. */
  'properties'?: Record<string, JsonSchemaPropertyType>
  /** Required property names. */
  'required'?: string[]
  /** Human-readable title. */
  'title'?: string
  /** JSON type(s) for the root object. */
  'type'?: string | string[]
};
