// Power-ups: a pickup appears in the middle of the table now and then. Whoever hit
// the puck last collects it when the puck rolls over it.
// Pure logic, used by game.js, so it works the same locally and on the server.

import { TABLE, PADDLE_RADIUS, PUCK_RADIUS, MAX_PUCK_SPEED, PLAYER } from './constants.js';

export const POWER_UPS = {
  big: { label: 'Big paddle', duration: 8 }, // your paddle grows
  freeze: { label: 'Freeze', duration: 5 }, // your opponent's paddle slows right down
  turbo: { label: 'Turbo', duration: 8 }, // your hits send the puck faster
};
export const POWER_UP_IDS = Object.keys(POWER_UPS);

export const ITEM_RADIUS = 18;
export const ITEM_LIFETIME = 10; // seconds a pickup waits before vanishing
export const SPAWN_DELAY = [6, 10]; // seconds between pickups (random in this range)
export const BIG_SCALE = 1.45;
export const FREEZE_SPEED = 0.4; // share of normal paddle speed while frozen
export const TURBO_BOOST = 1.3; // puck speed multiplier on a Turbo hit
export const TURBO_MAX_SPEED = MAX_PUCK_SPEED * 1.2;
export const ANNOUNCE_SECONDS = 1.4; // how long "Big paddle!" shows

/** Repeatable random numbers stored in the state, so the server and tests agree. */
export function nextRandom(state) {
  state.seed = (Math.imul(state.seed >>> 0, 1664525) + 1013904223) >>> 0;
  return state.seed / 2 ** 32;
}

function spawnDelay(state) {
  const [lo, hi] = SPAWN_DELAY;
  return lo + nextRandom(state) * (hi - lo);
}

/** Fresh power-up fields for a new game. */
export function initialPowerUps(enabled, seed) {
  return {
    powerUps: Boolean(enabled),
    seed: seed >>> 0,
    item: null, // { type, x, y, timeLeft }
    effects: [], // { type, player, timeLeft }
    spawnIn: SPAWN_DELAY[0],
    announce: null, // { type, player, timeLeft }
  };
}

export function hasEffect(state, type, player) {
  return Boolean(state.effects?.some((e) => e.type === type && e.player === player));
}

const other = (player) => (player === PLAYER.BOTTOM ? PLAYER.TOP : PLAYER.BOTTOM);

/** This player's paddle radius right now. */
export function paddleRadius(state, player) {
  return hasEffect(state, 'big', player) ? PADDLE_RADIUS * BIG_SCALE : PADDLE_RADIUS;
}

/** How fast this player's paddle may move right now, as a share of normal. */
export function speedFactor(state, player) {
  return hasEffect(state, 'freeze', other(player)) ? FREEZE_SPEED : 1;
}

/** Before a physics step: size paddles and slow frozen ones. Returns adjusted inputs. */
export function applyEffects(state, inputs, defaultMaxSpeed) {
  state.paddles.forEach((p, i) => {
    p.radius = paddleRadius(state, i);
  });
  state.maxPuckSpeed = state.effects?.some((e) => e.type === 'turbo')
    ? TURBO_MAX_SPEED
    : MAX_PUCK_SPEED;
  return inputs.map((input, i) => {
    const f = speedFactor(state, i);
    if (!input || f === 1) return input;
    return { ...input, maxSpeed: (input.maxSpeed ?? defaultMaxSpeed) * f };
  });
}

/**
 * After a physics step while playing: turbo hits, collecting, spawning, timers.
 * `events` is this step's event list; power-up events are added to it.
 */
export function updatePowerUps(state, dt, events) {
  if (!state.powerUps) return;

  // Turbo: a hit by a player with Turbo sends the puck off faster.
  if (events.includes('hit') && hasEffect(state, 'turbo', state.lastHitter)) {
    const { puck } = state;
    const speed = Math.hypot(puck.vx, puck.vy);
    const boosted = Math.min(TURBO_MAX_SPEED, speed * TURBO_BOOST);
    if (speed > 0) {
      puck.vx *= boosted / speed;
      puck.vy *= boosted / speed;
    }
  }

  // Effects wear off.
  for (const e of state.effects) e.timeLeft -= dt;
  const before = state.effects.length;
  state.effects = state.effects.filter((e) => e.timeLeft > 0);
  if (state.effects.length < before) events.push('powerup-end');

  if (state.announce) {
    state.announce.timeLeft -= dt;
    if (state.announce.timeLeft <= 0) state.announce = null;
  }

  // A pickup on the table: collected by the last hitter, or it fades away.
  if (state.item) {
    const item = state.item;
    item.timeLeft -= dt;
    const touched =
      Math.hypot(state.puck.x - item.x, state.puck.y - item.y) < PUCK_RADIUS + ITEM_RADIUS;
    if (touched && state.lastHitter !== null && state.lastHitter !== undefined) {
      const player = state.lastHitter;
      // Collecting the same kind again restarts its timer instead of stacking.
      state.effects = state.effects.filter((e) => !(e.type === item.type && e.player === player));
      state.effects.push({ type: item.type, player, timeLeft: POWER_UPS[item.type].duration });
      state.announce = { type: item.type, player, timeLeft: ANNOUNCE_SECONDS };
      state.item = null;
      state.spawnIn = spawnDelay(state);
      events.push('powerup');
    } else if (item.timeLeft <= 0) {
      state.item = null;
      state.spawnIn = spawnDelay(state);
    }
    return;
  }

  // Time for a new pickup? Place it in the middle band, away from the puck.
  state.spawnIn -= dt;
  if (state.spawnIn > 0) return;
  for (let attempt = 0; attempt < 8; attempt++) {
    const x = 60 + nextRandom(state) * (TABLE.width - 120);
    const y = TABLE.height * 0.32 + nextRandom(state) * TABLE.height * 0.36;
    if (Math.hypot(state.puck.x - x, state.puck.y - y) > 90) {
      const type = POWER_UP_IDS[Math.floor(nextRandom(state) * POWER_UP_IDS.length)];
      state.item = { type, x, y, timeLeft: ITEM_LIFETIME };
      events.push('powerup-spawn');
      return;
    }
  }
  state.spawnIn = 0.5; // the puck was in the way; try again shortly
}

/** After a goal: clear the table (effects keep running into the next point). */
export function resetItem(state) {
  if (!state.powerUps) return;
  state.item = null;
  state.spawnIn = spawnDelay(state);
}
