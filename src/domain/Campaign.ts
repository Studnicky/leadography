import type { CampaignEntity } from '../entities/CampaignEntity.js';

export class Campaign {
  get id(): string { return this.#id; }

  get name(): string { return this.#name; }
  get platform(): CampaignEntity.Type['platform'] { return this.#platform; }
  get status(): CampaignEntity.Type['status'] { return this.#status; }
  readonly #id: string;

  readonly #name: string;

  readonly #platform: CampaignEntity.Type['platform'];
  #status: CampaignEntity.Type['status'];
  protected constructor(options: CampaignEntity.Type) {
    this.#id = options.id;
    this.#name = options.name;
    this.#platform = options.platform;
    this.#status = options.status;
  }

  static create(options: CampaignEntity.Type): Campaign {
    return new this(options);
  }

  public analyze(): void {
    // Domain logic for analyzing the campaign
  }

  public updateStatus(newStatus: CampaignEntity.Type['status']): void {
    this.#status = newStatus;
  }
}
