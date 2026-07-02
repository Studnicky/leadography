const _DEVICE = ['desktop', 'mobile', 'tablet', 'unknown'] as const;
export const Device = Object.freeze(
  Object.fromEntries(_DEVICE.map((v) => {return [v, v];})) as { readonly [K in typeof _DEVICE[number]]: K }
);
