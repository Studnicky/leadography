import type { LeadEntity } from '../entities/LeadEntity.js';

export class Lead {
  get clickId(): null | string | undefined { return this.#clickId; }

  get leadId(): null | string | undefined { return this.#leadId; }
  get occurredAt(): string { return this.#occurredAt; }
  get status(): LeadEntity.Type['status'] { return this.#status; }
  readonly #clickId: null | string | undefined;

  readonly #leadId: null | string | undefined;

  readonly #occurredAt: string;
  readonly #status: LeadEntity.Type['status'];
  protected constructor(options: LeadEntity.Type) {
    this.#occurredAt = options.occurredAt;
    this.#clickId = options.clickId;
    this.#leadId = options.leadId;
    this.#status = options.status;
  }

  static create(options: LeadEntity.Type): Lead {
    return new this(options);
  }

  public evaluate(): void {
    // Domain logic for evaluating the lead quality
  }
}
