/**
 * RequiredFields — projects a record down to its required-key subset.
 *
 * @module
 */

export class RequiredFields {
  static build(
    record: Record<string, unknown>,
    requiredKeys: readonly string[]
  ): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const key of requiredKeys) {
      result[key] = record[key];
    }
    return result;
  }
}
