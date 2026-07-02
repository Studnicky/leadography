export interface ViewControllerInterface {
  readonly 'capabilities': { readonly 'rotate': boolean };
  center(): void;
  fit(): void;
  pan(dxPx: number, dyPx: number): void;
  zoomBy(factor: number): void;
}
