/**
 * PlatformId — the canonical identifier for a traffic source or system that
 * the generators cover. Matches the PlatformPrimitive enum in src/schemas/primitives.ts.
 *
 * @module
 */

export namespace PlatformId {

  export type Type =
    | 'cake'
    | 'everflow'
    | 'google'
    | 'highlevel'
    | 'hubspot'
    | 'klaviyo'
    | 'mailchimp'
    | 'meta'
    | 'redtrack'
    | 'taboola'
    | 'tiktok'
    | 'tune';

}
