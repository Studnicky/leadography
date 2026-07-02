/**
 * PlayState — the three playback states for the timeline cursor.
 *
 * @module
 */

/** The three playback states for the timeline cursor. */
export const PlayState = Object.freeze({
  'idle': 'idle',
  'paused': 'paused',
  'playing': 'playing'
} as const);
