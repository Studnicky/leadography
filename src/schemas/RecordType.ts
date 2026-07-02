const _RECORD_TYPE = ['click_fact', 'lead_fact', 'postback_fact', 'quality_fact', 'spend_fact'] as const;
export const RecordType = Object.freeze(
  Object.fromEntries(_RECORD_TYPE.map((v) => {return [v, v];})) as { readonly [K in typeof _RECORD_TYPE[number]]: K }
);
