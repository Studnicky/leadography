const _STATUS = ['approved', 'disqualified', 'pending', 'qualified', 'rejected', 'unknown'] as const;
export const Status = Object.freeze(
  Object.fromEntries(_STATUS.map((v) => {return [v, v];})) as { readonly [K in typeof _STATUS[number]]: K }
);
