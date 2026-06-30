/**
 * MyrmMood — the 17 visual/affective states for the Myrm sprite.
 *
 * Each mood maps to a `stage-*` CSS class applied to the sprite stage wrapper.
 * The sprite system reads this at render time and selects the appropriate FX
 * elements and CSS overrides.
 *
 * @module
 */

export namespace MyrmMood {
  export type Type =
    | 'dormant'
    | 'idle'
    | 'listening'
    | 'micro'
    | 'degraded'
    | 'thinking'
    | 'deep'
    | 'querying'
    | 'hits'
    | 'processing'
    | 'indexing'
    | 'speaking'
    | 'generating'
    | 'eureka'
    | 'alert'
    | 'ping'
    | 'confused';
}
