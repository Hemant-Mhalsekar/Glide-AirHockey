// Where a phone controller puts its player's paddle on the table.

import { TABLE, PLAYER } from '@glide/shared/constants.js';

export const LUNGE_DISTANCE = 110; // table units toward the centre line during a flick
export const LUNGE_MS = 200; // how long a flick lunge lasts

/**
 * A phone's input (0..1 across its pad, from a finger or from tilting) mapped onto
 * that player's half of the table. Everyone looks at the same screen, so "up" on a
 * phone is "up" on the table for both players.
 * lunging: a flick is in progress, so reach toward the centre line to hit.
 */
export function padToTable(seat, input, lunging = false) {
  if (!input) return null;
  const half = TABLE.height / 2;
  const bottom = seat === PLAYER.BOTTOM;
  const y = bottom ? half + input.y * half : input.y * half;
  const reach = lunging ? LUNGE_DISTANCE : 0;
  return {
    x: input.x * TABLE.width,
    y: bottom ? y - reach : y + reach,
  };
}
