export class RecordLodGate {
  static readonly ENTER_ZOOM = 8.15;
  static readonly EXIT_ZOOM = 7.85;

  static enabledForZoom(zoom: number, wasEnabled: boolean): boolean {
    if (wasEnabled) {
      return zoom >= RecordLodGate.EXIT_ZOOM;
    }
    return zoom >= RecordLodGate.ENTER_ZOOM;
  }
}
