import type { SpendEntity } from '../entities/SpendEntity.js';

export class Spend {
  get campaignId(): null | string | undefined {
    return this.#campaignId;
  }

  get occurredAt(): string {
    return this.#occurredAt;
  }

  get spend(): number {
    return this.#spend;
  }

  readonly #campaignId: null | string | undefined;

  readonly #occurredAt: string;

  readonly #spend: number;

  protected constructor(options: SpendEntity.Type) {
    this.#occurredAt = options.occurredAt;
    this.#spend = options.spend;
    this.#campaignId = options.campaignId;
  }

  static create(options: SpendEntity.Type): Spend {
    return new Spend(options);
  }

  public calculateReturn(revenue: number): number {
    return revenue - this.#spend;
  }
}
