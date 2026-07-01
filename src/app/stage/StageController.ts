import type { ViewControllerInterface } from '../../interfaces/ViewControllerInterface.js';

export class StageController {
  #active: ViewControllerInterface | null = null;

  set(controller: ViewControllerInterface | null): void {
    this.#active = controller;
  }

  active(): ViewControllerInterface | null {
    return this.#active;
  }
}
