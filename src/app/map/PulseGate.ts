/**
 * PulseGate — decides whether the severity-marker pulse animation should be
 * running right now, mirroring worldmonitor.app's `needsPulseAnimation()`
 * gate: the pulse only runs while something is genuinely notable, so the map
 * pays zero animation cost the rest of the time.
 *
 * A qualifying event (a new critical/high-severity anomaly) opens the gate
 * for `RECENT_WINDOW_MS`, plus a trailing `COOLDOWN_MS` grace period so the
 * ring doesn't flicker on/off right at the recency boundary.
 *
 * @module
 */

export class PulseGate {
  static readonly RECENT_WINDOW_MS = 5 * 60_000;
  static readonly COOLDOWN_MS = 30_000;
  static readonly TICK_MS = 500;

  private lastQualifyingAtMs: number | null = null;

  /** Records that a genuinely notable anomaly was observed at `nowMs`. */
  noteQualifying(nowMs: number): void {
    this.lastQualifyingAtMs = nowMs;
  }

  /** True while within the recency window of the last qualifying event, or its trailing cooldown. */
  isActive(nowMs: number): boolean {
    if (this.lastQualifyingAtMs === null) { return false; }
    return nowMs - this.lastQualifyingAtMs < PulseGate.RECENT_WINDOW_MS + PulseGate.COOLDOWN_MS;
  }

  /** Sine-wave radius multiplier for a pulsing ring, sampled at the given pulse-clock time. */
  static radiusScale(pulseTimeMs: number): number {
    return 1.0 + 0.8 * (0.5 + 0.5 * Math.sin(pulseTimeMs / 400));
  }
}
