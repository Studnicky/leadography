const _PROVENANCE_TYPE = ['derived', 'inferred', 'provided'] as const;
export const ProvenanceType = Object.freeze(
  Object.fromEntries(_PROVENANCE_TYPE.map((v) => {return [v, v];})) as { readonly [K in typeof _PROVENANCE_TYPE[number]]: K }
);
