import type { Protocol } from '../app/worker/protocol.js';

type PocketPointMetaType = {
  readonly 'iri': string;
  readonly 'label': string;
  readonly 'nodeType': 'pocket';
  readonly 'pocketId': string;
  readonly 'tier': Protocol.LeadTierType;
};

type EntityPointMetaType = {
  readonly 'class': string;
  readonly 'iri': string;
  readonly 'label': string;
  readonly 'nodeType': 'entity';
};

export type ModelPointMetaType = EntityPointMetaType | PocketPointMetaType;
