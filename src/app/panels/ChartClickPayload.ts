/**
 * ChartClickPayload - typed access to Recharts click payloads.
 *
 * @module
 */

type PayloadEntryType = {
  readonly 'payload'?: Record<string, unknown>;
};

type ChartClickStateType = {
  readonly 'activePayload'?: readonly PayloadEntryType[];
};

export class ChartClickPayload {
  private static hasActivePayload(value: unknown): value is ChartClickStateType {
    return typeof value === 'object' && value !== null && 'activePayload' in value;
  }

  static string(value: unknown, field: string): string | null {
    if (!ChartClickPayload.hasActivePayload(value)) { return null; }
    const candidate: unknown = value.activePayload?.[0]?.payload?.[field];
    return typeof candidate === 'string' ? candidate : null;
  }
}
