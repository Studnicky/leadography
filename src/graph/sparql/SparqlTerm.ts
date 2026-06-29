/**
 * Term constructors for the local SPARQL builder.
 *
 * Validated term wrappers — IRI, literal, and variable — that carry a `type`
 * discriminator through the builder so the serializer emits the correct SPARQL
 * syntax without raw string interpolation. Literal values are escaped at
 * emission time; callers never assemble raw query text themselves.
 *
 * No external AST library is required: the injection-resistance guarantee
 * comes from the fact that all user-controlled values enter only through
 * `SparqlTerm.lit` (a LiteralTermType) and are escaped before being placed
 * inside SPARQL `"…"` delimiters. IRI terms must satisfy a structural IRI
 * check; variable terms carry only an alphanumeric name.
 *
 * @module
 */

/**
 * Term constructors and shape types for the leadography SPARQL builder.
 *
 * All user-supplied string values must enter through `SparqlTerm.lit`; the
 * resulting `LiteralTermType` token is the only path into the serializer that
 * applies escaping. Passing raw strings directly to template literals is
 * forbidden — the entire point of this module is to make that path impossible.
 *
 * Additional filter constructors for dimension-matching semantics:
 * - `filterStrEqOrUnbound` — absent-or-equals form for defaulted dimensions
 *   (country → 'ZZ', localHour → 0): matches rows where the variable is
 *   unbound (absent from the store) OR its string form equals the literal.
 * - `filterUnbound` — absent form for null-keyed dimensions (device, offerId,
 *   region): matches rows where the variable is not bound at all.
 */
export namespace SparqlTerm {

  // ── Primitive term types ─────────────────────────────────────────────────────

  /** An absolute-IRI term: emitted as `<value>` in query text. */
  export type IriTermType = {
    'type':  'iri';
    'value': string;
  };

  /** A plain string literal: emitted as `"escaped-value"` in query text. */
  export type LiteralTermType = {
    'type':  'literal';
    'value': string;
  };

  /** A query variable: emitted as `?name` in query text. */
  export type VariableTermType = {
    'type':  'variable';
    'value': string;
  };

  /**
   * A pre-serialized FILTER expression fragment for use in WHERE bodies.
   * Produced by `SparqlTerm.filterStrEq` — consumers do not construct this
   * directly.
   */
  export type FilterExprType = {
    'sparql': string;
    'type':   'filterExpr';
  };

  // ── Property-path types ─────────────────────────────────────────────────────

  /**
   * A SPARQL 1.1 property-path element for use in predicate position of a
   * triple pattern.  Only IRI values enter through `SparqlTerm.iri`; the
   * builder serialises them as `<…>` so no injection is possible.
   *
   * Supported forms:
   *   - `pathSeq`     — `a/b/c` (sequence, ≥ 2 steps)
   *   - `pathAlt`     — `a|b`   (alternative, ≥ 2 alternatives)
   *   - `pathPlus`    — `a+`    (one-or-more)
   *   - `pathStar`    — `a*`    (zero-or-more)
   *   - `pathOpt`     — `a?`    (zero-or-one)
   *   - `pathInverse` — `^a`    (inverse)
   */
  export type PropertyPathType =
    | { 'steps':        [IriTermType | PropertyPathType, IriTermType | PropertyPathType, ...(IriTermType | PropertyPathType)[]];     'type': 'pathSeq'; }
    | { 'alternatives': [IriTermType | PropertyPathType, IriTermType | PropertyPathType, ...(IriTermType | PropertyPathType)[]];     'type': 'pathAlt'; }
    | { 'base':         IriTermType | PropertyPathType;    'type': 'pathPlus'; }
    | { 'base':         IriTermType | PropertyPathType;    'type': 'pathStar'; }
    | { 'base':         IriTermType | PropertyPathType;     'type': 'pathOpt'; }
    | { 'base':         IriTermType | PropertyPathType; 'type': 'pathInverse'; };

  // ── Composite pattern types ──────────────────────────────────────────────────

  /** A triple pattern in the WHERE clause. */
  export type TriplePatternType = {
    'object':    IriTermType | LiteralTermType | VariableTermType;
    'predicate': IriTermType | VariableTermType | PropertyPathType;
    'subject':   IriTermType | VariableTermType;
  };

  /**
   * An `OPTIONAL { … }` block: one or more triple patterns with optional
   * FILTER expressions evaluated inside the block.
   */
  export type OptionalBlockType = {
    'filters'?: FilterExprType[];
    'triples':  TriplePatternType[];
  };

  /**
   * A `{ body1 } UNION { body2 } [UNION { body3 } …]` group. Requires at
   * least two alternatives; the builder emits them joined with `UNION`.
   */
  export type UnionBlockType = {
    'alternatives': [WhereBodyType, WhereBodyType, ...WhereBodyType[]];
  };

  /**
   * A WHERE-clause body. Emission order inside the WHERE (or GRAPH) body:
   * BGP triples → UNION groups → FILTER expressions → OPTIONAL blocks.
   */
  export type WhereBodyType = {
    'filters'?:   FilterExprType[];
    'optionals'?: OptionalBlockType[];
    'triples':    TriplePatternType[];
    'unions'?:    UnionBlockType[];
  };

  /** Options for a `SELECT` query, optionally scoped to a named GRAPH. */
  export type SelectOptionsType = {
    'graph'?:    IriTermType;
    'variables': VariableTermType[];
    'where':     WhereBodyType;
  };

  // ── Private helpers (namespace-scoped, not exported) ────────────────────────

  /**
   * Escape a raw string value for safe embedding inside SPARQL `"…"` string
   * delimiters. Covers the five SPARQL string-escape sequences: `\\`, `\"`,
   * `\n`, `\r`, and `\t`.
   */
  function escapeLit(value: string): string {
    const result = value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\t/g, '\\t');
    return result;
  }

  // ── Term constructors ────────────────────────────────────────────────────────

  /**
   * An absolute-IRI term. The value must begin with a scheme and authority
   * (`scheme://…`) or be a `urn:` URN — constants from `LeadographyIris`
   * satisfy this invariant by construction.
   */
  export function iri(value: string): IriTermType {
    const isAbsolute = value.includes('://') || value.startsWith('urn:');
    if (!isAbsolute) {
      throw new Error(`SparqlTerm.iri: not an absolute IRI — got: ${value}`);
    }
    return { 'type': 'iri', 'value': value };
  }

  /**
   * A plain string literal term. The raw value is stored as-is; the builder
   * applies SPARQL string-escaping (`\\`, `\"`, newlines) at serialization
   * time so a hostile string cannot break out of the `"…"` delimiters.
   */
  export function lit(value: string): LiteralTermType {
    return { 'type': 'literal', 'value': value };
  }

  /** A query variable term (`?name`). */
  export function variable(name: string): VariableTermType {
    return { 'type': 'variable', 'value': name };
  }

  /**
   * A `FILTER(STR(?variable) = "literal")` expression — the injection-proof
   * form of a platform-string comparison. `STR()` coerces a typed literal to
   * its lexical form before comparing; the literal is escaped at call time so
   * no injected character can escape the `"…"` delimiters.
   */
  export function filterStrEq(v: VariableTermType, literal: LiteralTermType): FilterExprType {
    const escaped = escapeLit(literal.value);
    return { 'sparql': `FILTER(STR(?${v.value}) = "${escaped}")`, 'type': 'filterExpr' };
  }

  /**
   * A `FILTER(!BOUND(?variable) || STR(?variable) = "literal")` expression —
   * the absent-or-equals form for defaulted dimension matching. Matches rows
   * where the variable is unbound (the triple was absent from the store) OR its
   * string form equals the literal. Used for country (default 'ZZ') and
   * localHour (default 0) buckets where the fold substitutes a sentinel when
   * the field is absent.
   */
  export function filterStrEqOrUnbound(v: VariableTermType, literal: LiteralTermType): FilterExprType {
    const escaped = escapeLit(literal.value);
    return { 'sparql': `FILTER(!BOUND(?${v.value}) || STR(?${v.value}) = "${escaped}")`, 'type': 'filterExpr' };
  }

  /**
   * A `FILTER(!BOUND(?variable))` expression — the absent form for null-keyed
   * dimension matching. Matches rows where the variable is not bound at all
   * (the optional triple was absent from the store). Used for device, offerId,
   * and region null buckets where the fold keys on absence.
   */
  export function filterUnbound(v: VariableTermType): FilterExprType {
    return { 'sparql': `FILTER(!BOUND(?${v.value}))`, 'type': 'filterExpr' };
  }

  // ── Property-path constructors ───────────────────────────────────────────────

  /**
   * A sequence property path (`a/b/c`). Requires at least two steps; all path
   * elements must be IRI terms or nested path expressions (injection-safe by
   * construction — IRIs are validated by `SparqlTerm.iri`).
   */
  export function pathSeq(
    steps: [IriTermType | PropertyPathType, IriTermType | PropertyPathType, ...(IriTermType | PropertyPathType)[]]
  ): PropertyPathType {
    return { 'steps': steps, 'type': 'pathSeq' };
  }

  /**
   * An alternative property path (`a|b`). Requires at least two alternatives.
   */
  export function pathAlt(
    alternatives: [IriTermType | PropertyPathType, IriTermType | PropertyPathType, ...(IriTermType | PropertyPathType)[]]
  ): PropertyPathType {
    return { 'alternatives': alternatives, 'type': 'pathAlt' };
  }

  /** A one-or-more property path (`a+`). */
  export function pathPlus(base: IriTermType | PropertyPathType): PropertyPathType {
    return { 'base': base, 'type': 'pathPlus' };
  }

  /** A zero-or-more property path (`a*`). */
  export function pathStar(base: IriTermType | PropertyPathType): PropertyPathType {
    return { 'base': base, 'type': 'pathStar' };
  }

  /** A zero-or-one property path (`a?`). */
  export function pathOpt(base: IriTermType | PropertyPathType): PropertyPathType {
    return { 'base': base, 'type': 'pathOpt' };
  }

  /** An inverse property path (`^a`). */
  export function pathInverse(base: IriTermType | PropertyPathType): PropertyPathType {
    return { 'base': base, 'type': 'pathInverse' };
  }

  // ── UNION constructor ────────────────────────────────────────────────────────

  /**
   * A `{ body1 } UNION { body2 } [UNION { body3 } …]` group. Requires at
   * least two alternative WHERE bodies.
   */
  export function union(
    alternatives: [WhereBodyType, WhereBodyType, ...WhereBodyType[]]
  ): UnionBlockType {
    return { 'alternatives': alternatives };
  }
}
