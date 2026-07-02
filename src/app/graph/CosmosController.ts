import type { Graph } from '@cosmos.gl/graph';

import type { ViewControllerInterface } from '../../interfaces/ViewControllerInterface.js';

const PAN_DURATION_MS = 120;
const ZOOM_DURATION_MS = 200;
const FIT_DURATION_MS = 300;

export class CosmosController implements ViewControllerInterface {
  readonly capabilities = { 'rotate': false as const };

  readonly #graph: Graph;
  readonly #getSize: () => { readonly 'height': number; readonly 'width': number; };

  constructor(
    graph: Graph,
    getSize: () => { readonly 'height': number; readonly 'width': number; }
  ) {
    this.#graph = graph;
    this.#getSize = getSize;
  }

  pan(dxPx: number, dyPx: number): void {
    const { height, width } = this.#getSize();
    // Convert the screen point that is (dxPx, dyPx) away from center to space coords.
    // That space point becomes the new viewport center — camera pans without touching node positions.
    const newCenter = this.#graph.screenToSpacePosition([width / 2 + dxPx, height / 2 + dyPx]);
    const currentZoom = this.#graph.getZoomLevel();
    this.#graph.setZoomTransformByPointPositions(
      new Float32Array([newCenter[0], newCenter[1]]),
      PAN_DURATION_MS,
      currentZoom,  // preserve zoom — only translate
      0             // no padding around a single anchor point
    );
  }

  zoomBy(factor: number): void {
    const newZoom = this.#graph.getZoomLevel() * factor;
    this.#graph.setZoomLevel(newZoom, ZOOM_DURATION_MS, false);
  }

  fit(): void {
    this.#graph.fitView(FIT_DURATION_MS);
  }

  center(): void {
    this.#graph.fitView(FIT_DURATION_MS);
  }
}
