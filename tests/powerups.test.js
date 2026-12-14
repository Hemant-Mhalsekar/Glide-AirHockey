import { describe, it, expect } from 'vitest';
import { STEP, PLAYER, PADDLE_RADIUS, PUCK_RADIUS, TABLE } from '../shared/constants.js';
import { createGame, updateGame, STATUS } from '../shared/game.js';
import {
  POWER_UPS,
  BIG_SCALE,
  FREEZE_SPEED,
  SPAWN_DELAY,
  ITEM_LIFETIME,
  paddleRadius,
  updatePowerUps,
} from '../shared/powerups.js';
import { collidePuckPaddle } from '../shared/physics.js';

function playing(opts = {}) {
  const state = createGame({ powerUps: true, seed: 42, ...opts });
  state.status = STATUS.PLAYING;
  // Puck sliding side to side in Player 1's half (slow enough to miss the paddles).
  state.puck = { x: 60, y: 560, vx: 300, vy: 0 };
  return state;
}

/** Run the match with both paddles held still in the corners, out of the way. */
function run(state, seconds) {
  const out = [];
  const still = [
    { x: 30, y: TABLE.height - 30 },
    { x: TABLE.width - 30, y: 30 },
  ];
  for (let t = 0; t < seconds; t += STEP) out.push(...updateGame(state, still, STEP));
  return out;
}

describe('power-ups', () => {
  it('never appear when switched off', () => {
    const state = playing({ powerUps: false });
    run(state, SPAWN_DELAY[1] + 2);
    expect(state.item).toBe(null);
  });

  it('appear in the middle of the table after a few seconds', () => {
    const state = playing();
    let spawned = false;
    for (let t = 0; t < SPAWN_DELAY[1] + 0.5 && !spawned; t += STEP) {
      spawned = updateGame(state, [null, null], STEP).includes('powerup-spawn');
    }
    expect(spawned).toBe(true);
    expect(state.item).not.toBe(null);
    expect(Object.keys(POWER_UPS)).toContain(state.item.type);
    expect(state.item.y).toBeGreaterThan(TABLE.height * 0.3);
    expect(state.item.y).toBeLessThan(TABLE.height * 0.7);
  });

  it('vanish if nobody takes them', () => {
    const state = playing();
    state.item = { type: 'big', x: 200, y: 350, timeLeft: ITEM_LIFETIME };
    run(state, ITEM_LIFETIME + 0.2);
    expect(state.item).toBe(null);
  });

  it('go to whoever hit the puck last', () => {
    const state = playing();
    state.item = { type: 'big', x: 200, y: 350, timeLeft: 5 };
    state.lastHitter = PLAYER.TOP;
    state.puck = { x: 200, y: 350, vx: 0, vy: 0 };
    const events = [];
    updatePowerUps(state, STEP, events);
    expect(events).toContain('powerup');
    expect(state.item).toBe(null);
    expect(state.effects).toEqual([expect.objectContaining({ type: 'big', player: PLAYER.TOP })]);
    expect(state.announce).toMatchObject({ type: 'big', player: PLAYER.TOP });
  });

  it('stay put if nobody has hit the puck yet', () => {
    const state = playing();
    state.item = { type: 'big', x: 200, y: 350, timeLeft: 5 };
    state.puck = { x: 200, y: 350, vx: 0, vy: 0 };
    updatePowerUps(state, STEP, []);
    expect(state.item).not.toBe(null);
  });

  it('Big paddle makes the paddle bigger, for collisions too', () => {
    const state = playing();
    state.effects = [{ type: 'big', player: PLAYER.BOTTOM, timeLeft: 8 }];
    expect(paddleRadius(state, PLAYER.BOTTOM)).toBeCloseTo(PADDLE_RADIUS * BIG_SCALE);
    expect(paddleRadius(state, PLAYER.TOP)).toBe(PADDLE_RADIUS);
    run(state, STEP);
    const paddle = state.paddles[PLAYER.BOTTOM];
    // A puck just outside normal reach but inside big reach gets hit.
    const gap = PUCK_RADIUS + PADDLE_RADIUS + 5;
    const puck = { x: paddle.x + gap, y: paddle.y, vx: -100, vy: 0 };
    expect(collidePuckPaddle(puck, paddle)).toBe(true);
  });

  it('Freeze slows the other player', () => {
    const state = playing();
    state.effects = [{ type: 'freeze', player: PLAYER.BOTTOM, timeLeft: 5 }];
    const top = state.paddles[PLAYER.TOP];
    const startX = top.x;
    updateGame(state, [null, { x: 0, y: top.y, maxSpeed: 1000 }], STEP);
    expect(startX - top.x).toBeCloseTo(1000 * FREEZE_SPEED * STEP, 5);
  });

  it('Turbo speeds up the puck on a hit', () => {
    const state = playing();
    state.effects = [{ type: 'turbo', player: PLAYER.BOTTOM, timeLeft: 8 }];
    state.lastHitter = PLAYER.BOTTOM;
    state.puck = { x: 200, y: 400, vx: 0, vy: -600 };
    updatePowerUps(state, STEP, ['hit']);
    expect(state.puck.vy).toBeCloseTo(-600 * 1.3, 5);
  });

  it('wear off after their time', () => {
    const state = playing();
    state.effects = [{ type: 'freeze', player: PLAYER.BOTTOM, timeLeft: 0.1 }];
    const events = run(state, 0.2);
    expect(state.effects).toEqual([]);
    expect(events).toContain('powerup-end');
  });

  it('are the same for the same seed (the server and replays agree)', () => {
    const a = playing({ seed: 7 });
    const b = playing({ seed: 7 });
    run(a, SPAWN_DELAY[1] + 0.5);
    run(b, SPAWN_DELAY[1] + 0.5);
    expect(a.item).toEqual(b.item);
    expect(a.seed).toBe(b.seed);
  });
});
