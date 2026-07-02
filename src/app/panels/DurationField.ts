/**
 * DurationField — millisecond↔minute conversion for editable duration fields
 * whose underlying config value is stored in milliseconds (e.g.
 * `sourceEval.bucketMs`) but whose edit control should read/write in minutes,
 * matching the user's mental model. Storage stays milliseconds; only the
 * display/edit boundary converts.
 *
 * @module
 */

/** Domain object for ms↔minute conversion at a field's display/edit boundary. */
export class DurationField {
  /** Convert a stored millisecond value to the minutes an edit control shows. */
  static toMinutes(ms: number): number {
    return ms / 60_000;
  }

  /** Convert an edit control's minute value back to milliseconds for storage. */
  static toMs(minutes: number): number {
    const result = Math.round(minutes * 60_000);
    return result;
  }
}
