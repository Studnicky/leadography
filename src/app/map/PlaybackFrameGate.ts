export class PlaybackFrameGate {
  static readonly STATE_PUBLISH_INTERVAL_MS = 50;

  static shouldPublish(nowMs: number, lastPublishedMs: number): boolean {
    return nowMs - lastPublishedMs >= PlaybackFrameGate.STATE_PUBLISH_INTERVAL_MS;
  }
}
