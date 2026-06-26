import type { PostbackEntity } from '../entities/PostbackEntity.js';

export class Postback {
  get campaignId(): null | string | undefined {
    return this.#campaignId;
  }

  get clickId(): null | string | undefined {
    return this.#clickId;
  }

  get occurredAt(): string {
    return this.#occurredAt;
  }

  get payout(): number {
    return this.#payout;
  }

  get status(): PostbackEntity.Type['status'] {
    return this.#status;
  }

  readonly #campaignId: null | string | undefined;

  readonly #clickId: null | string | undefined;

  readonly #occurredAt: string;

  readonly #payout: number;

  readonly #status: PostbackEntity.Type['status'];

  protected constructor(options: PostbackEntity.Type) {
    this.#occurredAt = options.occurredAt;
    this.#clickId = options.clickId;
    this.#campaignId = options.campaignId;
    this.#payout = options.payout;
    this.#status = options.status;
  }

  static create(options: PostbackEntity.Type): Postback {
    return new Postback(options);
  }

  public isApproved(): boolean {
    return this.#status === 'approved';
  }
}
