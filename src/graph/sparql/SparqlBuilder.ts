/**
 * SPARQL 1.1 SELECT query builder for the leadography graph layer.
 *
 * Produces query strings from typed term nodes rather than raw string
 * concatenation, so user-controlled values cannot inject structural SPARQL
 * fragments. All IRI and literal values enter through `SparqlTerm` constructors;
 * only pre-validated, pre-escaped tokens reach the serializer.
 *
 * Supported form: `SELECT … WHERE { [GRAPH <g> {] BGP-triples UNION-groups
 * FILTER(…) OPTIONAL { … } … [}] }`. This covers drilldown, UNION-style
 * type-dispatch, and multi-hop property-path traversal without breaking the
 * injection guarantee.
 *
 * Cross-type aggregating queries (GROUP BY / HAVING / subquery / ORDER BY
 * with aggregates) that appear in `presets.ts` require SPARQL 1.1 constructs
 * beyond this builder's scope — those are fixed-text queries over constant IRI
 * values with no user input, so they carry no injection risk and are left as
 * template literals in presets.ts.
 *
 * @module
 */

import type { SparqlTerm } from './SparqlTerm.js';

/**
 * Injection-proof SPARQL SELECT query builder.
 *
 * Accepts `SparqlTerm` nodes rather than raw strings — every value was
 * validated (IRIs) or will be escaped (literals) before reaching the
 * serializer, so structural SPARQL injection is impossible by construction.
 */
export class SparqlBuilder {

  /**
   * Build a `SELECT … WHERE { … }` query string.
   *
   * When `options.graph` is supplied, the entire WHERE body is wrapped in a
   * `GRAPH <graph> { … }` clause. Emission order inside the WHERE (or GRAPH)
   * body: BGP triples → UNION groups → OPTIONAL blocks → FILTER expressions.
   *
   * OPTIONALs are emitted before FILTERs even though SPARQL 1.1 scopes FILTERs
   * to the entire group regardless of textual position. Comunica 5.x hangs when
   * a FILTER referencing an OPTIONAL-bound variable appears before that OPTIONAL
   * block in the query text inside a GRAPH clause. Placing OPTIONALs first
   * avoids the hang without altering query semantics.
   */
  public static select(options: SparqlTerm.SelectOptionsType): string {
    const varList = options.variables
      .map((v) => {
        const result = `?${v.value}`;
        return result;
      })
      .join(' ');

    const body = SparqlBuilder.serializeWhereBody(options.where);

    let whereContent: string;
    if (options.graph !== undefined) {
      const graphBody = SparqlBuilder.indentLines(body, 4);
      whereContent = `  GRAPH <${options.graph.value}> {\n${graphBody}\n  }`;
    } else {
      whereContent = SparqlBuilder.indentLines(body, 2);
    }

    return `SELECT ${varList}\nWHERE {\n${whereContent}\n}`;
  }

  // ── Private serializer helpers ─────────────────────────────────────────────

  /**
   * SPARQL string-escape for literal values embedded in `"…"` delimiters:
   * `\\`, `\"`, `\n`, `\r`, `\t`. Mirrors the escaping in
   * `SparqlTerm.filterStrEq` so both literal-value paths are consistent.
   */
  private static escapeLit(value: string): string {
    const result = value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\t/g, '\\t');
    return result;
  }

  /** Emit the SPARQL token for a primitive term node (IRI, literal, or variable). */
  private static termToken(
    t: SparqlTerm.IriTermType | SparqlTerm.LiteralTermType | SparqlTerm.VariableTermType
  ): string {
    if (t.type === 'iri') {
      return `<${t.value}>`;
    }
    if (t.type === 'literal') {
      return `"${SparqlBuilder.escapeLit(t.value)}"`;
    }
    // variable — final branch
    return `?${t.value}`;
  }

  /**
   * Emit the SPARQL token for a single property-path element (IRI or nested
   * path). IRIs are emitted as `<…>`; nested paths are serialised recursively.
   */
  private static pathElementToken(
    t: SparqlTerm.IriTermType | SparqlTerm.PropertyPathType
  ): string {
    if (t.type === 'iri') {
      return `<${t.value}>`;
    }
    return SparqlBuilder.pathToken(t);
  }

  /**
   * Emit the SPARQL syntax for a `PropertyPathType` node.
   *
   * Sequence and alternative paths wrap each element in the serialized token
   * directly (no extra parens needed at the top level). Modifier paths
   * (`+`, `*`, `?`) and inverse (`^`) wrap their base in parentheses to ensure
   * correct precedence when the base is itself a compound path.
   */
  private static pathToken(p: SparqlTerm.PropertyPathType): string {
    if (p.type === 'pathSeq') {
      return p.steps.map((s) => { const result = SparqlBuilder.pathElementToken(s); return result; }).join('/');
    }
    if (p.type === 'pathAlt') {
      return p.alternatives.map((a) => { const result = SparqlBuilder.pathElementToken(a); return result; }).join('|');
    }
    if (p.type === 'pathPlus') {
      return `(${SparqlBuilder.pathElementToken(p.base)})+`;
    }
    if (p.type === 'pathStar') {
      return `(${SparqlBuilder.pathElementToken(p.base)})*`;
    }
    if (p.type === 'pathOpt') {
      return `(${SparqlBuilder.pathElementToken(p.base)})?`;
    }
    // pathInverse — final branch
    return `^(${SparqlBuilder.pathElementToken(p.base)})`;
  }

  /** Serialize one triple pattern to a space-separated subject-predicate-object string. */
  private static tripleToken(t: SparqlTerm.TriplePatternType): string {
    const pred = t.predicate.type === 'iri' || t.predicate.type === 'variable'
      ? SparqlBuilder.termToken(t.predicate)
      : SparqlBuilder.pathToken(t.predicate);
    const result = `${SparqlBuilder.termToken(t.subject)} ${pred} ${SparqlBuilder.termToken(t.object)}`;
    return result;
  }

  /** Indent every non-empty line in `text` by `spaces` spaces. */
  private static indentLines(text: string, spaces: number): string {
    const pad = ' '.repeat(spaces);
    return text
      .split('\n')
      .map((line) => {
        return line.length > 0 ? `${pad}${line}` : line;
      })
      .join('\n');
  }

  /** Serialize a WHERE body to SPARQL lines (no surrounding `{}`). */
  private static serializeWhereBody(where: SparqlTerm.WhereBodyType): string {
    const lines: string[] = [];

    // BGP triples — each gets a trailing `.`
    for (const triple of where.triples) {
      lines.push(`${SparqlBuilder.tripleToken(triple)} .`);
    }

    // UNION groups — emitted after BGP triples, before OPTIONAL blocks
    for (const unionBlock of (where.unions ?? [])) {
      const parts = unionBlock.alternatives.map((alt) => {
        const inner = SparqlBuilder.serializeWhereBody(alt);
        return `{\n${SparqlBuilder.indentLines(inner, 2)}\n}`;
      });
      lines.push(parts.join('\nUNION\n'));
    }

    // OPTIONAL blocks — single-line form: `OPTIONAL { s p o }`
    // Emitted before FILTERs: Comunica 5.x hangs when a FILTER referencing an
    // OPTIONAL-bound variable appears before that OPTIONAL in the query text.
    for (const optional of (where.optionals ?? [])) {
      const innerParts: string[] = optional.triples.map((t) => {
        const result = SparqlBuilder.tripleToken(t);
        return result;
      });
      for (const f of (optional.filters ?? [])) {
        innerParts.push(f.sparql);
      }
      lines.push(`OPTIONAL { ${innerParts.join(' ')} }`);
    }

    // FILTER expressions — emitted after OPTIONALs so variable bindings from
    // OPTIONAL blocks are visible before the filter text in the serialized query.
    for (const filter of (where.filters ?? [])) {
      lines.push(filter.sparql);
    }

    return lines.join('\n');
  }
}
