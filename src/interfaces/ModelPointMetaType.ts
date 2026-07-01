import type { Protocol } from '../app/worker/protocol.js';

type PocketPointMetaType = {
  readonly 'iri': string;
  readonly 'kind': 'pocket';
  readonly 'label': string;
  readonly 'pocketId': string;
  readonly 'tier': Protocol.LeadTierType;
};

type EntityPointMetaType = {
  readonly 'class': string;
  readonly 'iri': string;
  readonly 'kind': 'entity';
  readonly 'label': string;
};

export type ModelPointMetaType = EntityPointMetaType | PocketPointMetaType;
