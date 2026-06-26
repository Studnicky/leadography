/**
 * DecodeOutcome — the result of a vendor-row decode edge-guard.
 *
 * A decode either succeeds with a canonical-shaped record (still `unknown`,
 * to be validated by the entity guard downstream) tagged with its record kind,
 * or fails with a human-readable reason that becomes a captured reject
 * (REQ-NORM-2: bad rows surface, never silently dropped or coerced).
 *
 * @module
 */

export namespace DecodeOutcome {

  export type Type =
    | {
      'ok': true;
      'recordKind': string;
      'value': Record<string, unknown>;
    }
    | {
      'ok': false;
      'reason': string;
    };

}
