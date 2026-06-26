import type { ClickEntity } from '../entities/ClickEntity.js';

export class Click {
  get clickId(): null | string | undefined { return this.#clickId; }

  get ip(): null | string | undefined { return this.#ip; }
  get occurredAt(): string { return this.#occurredAt; }
  get userAgent(): null | string | undefined { return this.#userAgent; }
  readonly #clickId: null | string | undefined;

  readonly #ip: null | string | undefined;

  readonly #occurredAt: string;
  readonly #userAgent: null | string | undefined;
  protected constructor(options: ClickEntity.Type) {
    this.#clickId = options.clickId;
    this.#occurredAt = options.occurredAt;
    this.#ip = options.ip;
    this.#userAgent = options.userAgent;
  }

  static create(options: ClickEntity.Type): Click {
    return new this(options);
  }

  public evaluateFraud(): boolean {
    const result = false;
    return result;
  }

  public process(): void {
    // Domain logic for processing the click
  }
}
