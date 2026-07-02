const _PLATFORM = ['cake', 'everflow', 'google', 'highlevel', 'hubspot', 'klaviyo', 'mailchimp', 'meta', 'redtrack', 'taboola', 'tiktok', 'tune'] as const;
export const Platform = Object.freeze(
  Object.fromEntries(_PLATFORM.map((v) => {return [v, v];})) as { readonly [K in typeof _PLATFORM[number]]: K }
);
