/**
 * RejectCapture — inspectable artifact for a row rejected at any pipeline
 * stage (REQ-DAG-1).
 *
 * Rejected rows are never silently dropped. Each captures the stage name,
 * the rejection reason, the raw row (when available), and the file/row
 * reference so the UI can surface them for remap.
 *
 * @module
 */

export namespace RejectCapture {

  /**
   * Pipeline stage that produced the rejection.
   * Matches the node names in the §9 `ingest-upload` / `normalize-<model>` DAGs.
   */
  export type StageType =
    | 'decode'
    | 'decompress'
    | 'detect-format'
    | 'detect-model'
    | 'enrich'
    | 'llm-fallback'
    | 'parse'
    | 'reify'
    | 'schema-mapping'
    | 'validate-canonical';

  /**
   * A captured reject artifact.
   *
   * Stored in state (e.g. via `NodeStateBase.collectError` or a dedicated
   * rejects accumulator) and surfaced in the UI rejected-rows inspector.
   */
  export type Type = {
    /**
     * Detected adapter id at time of rejection, or 'unknown' / 'ambiguous'
     * if rejected before or during `detect-model`. null when rejected at
     * file level (format/decompress/parse stages).
     */
    'detectedModel': string | null;
    /** Stable per-session file identifier. */
    'fileId': string;
    /**
     * The raw vendor row as received from the parser. null when the
     * rejection occurred before parse (format / decompress stages).
     */
    'rawRow': Record<string, string | undefined> | null;
    /** Human-readable description of why the row was rejected. */
    'reason': string;
    /**
     * Zero-based row index within the source file. null when the rejection
     * is at file level rather than row level.
     */
    'rowIndex': number | null;
    /** Pipeline stage that produced the rejection. */
    'stage': StageType;
    /** Epoch milliseconds when the rejection was captured. */
    'timestamp': number;
  };

}
