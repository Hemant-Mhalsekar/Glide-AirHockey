import { describe, it, expect } from 'vitest';
import { TABLE, STEP, PLAYER, PUCK_RADIUS, PADDLE_RADIUS } from '../shared/constants.js';
import { createGame, updateGame, STATUS } from '../shared/game.js';
import { createBot, predictCrossingX, DIFFICULTIES } from '../shared/bot.js';

/** Repeatable random numbers so tests don't flake. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

const flip = (o) => ({ ...o, y: TABLE.height - o.y, vy: -o.vy });

/** The game as the bottom player sees it, so a second bot can play the bottom half. */
function mirror(state) {
  return {
    ...state,
    puck: flip(state.puck),
    paddles: [flip(state.paddles[1]), flip(state.paddles[0])],
  };
}

function playMatch(topLevel, bottomLevel, seed) {
  const rng = seeded(seed);
  const top = createBot(topLevel, rng);
  const bottom = createBot(bottomLevel, rng);
  const state = createGame();
  for (let t = 0; t < 600 && state.status !== STATUS.OVER; t += STEP) {
    const b = bottom.update(mirror(state), STEP);
    updateGame(state, [{ ...b, y: TABLE.height - b.y }, top.update(state, STEP)], STEP);
  }
  return state;
}

describe('path prediction', () => {
  it('finds where a straight shot crosses a line', () => {
    expect(predictCrossingX(200, 400, 100, -400, 100)).toBeCloseTo(275, 5);
  });

  it('follows bounces off the side walls', () => {
    // Heading right at a steep angle: hits the right wall and comes back.
    const x = predictCrossingX(300, 400, 400, -200, 300);
    const hi = TABLE.width - PUCK_RADIUS;
    expect(x).toBeCloseTo(hi - (300 + 200 - hi), 5);
  });

  it('returns null for a puck moving away from the line', () => {
    expect(predictCrossingX(200, 400, 0, 300, 100)).toBe(null);
  });

  it('can ignore bounces (Medium)', () => {
    expect(predictCrossingX(300, 400, 400, -200, 300, false)).toBe(TABLE.width - PUCK_RADIUS);
  });
});

describe('bot', () => {
  it('has three difficulty levels with rising speed', () => {
    expect(DIFFICULTIES.easy.maxSpeed).toBeLessThan(DIFFICULTIES.medium.maxSpeed);
    expect(DIFFICULTIES.medium.maxSpeed).toBeLessThan(DIFFICULTIES.hard.maxSpeed);
  });

  it('keeps its paddle in its own (top) half', () => {
    const state = createGame();
    const bot = createBot('hard', seeded(1));
    state.status = STATUS.PLAYING;
    state.puck = { x: 200, y: 600, vx: 0, vy: 0 };
    for (let i = 0; i < 240; i++) updateGame(state, [null, bot.update(state, STEP)], STEP);
    expect(state.paddles[PLAYER.TOP].y).toBeLessThanOrEqual(TABLE.height / 2 - PADDLE_RADIUS);
  });

  it('blocks a straight shot on Hard', () => {
    const state = createGame();
    const bot = createBot('hard', seeded(2));
    state.status = STATUS.PLAYING;
    state.puck = { x: 200, y: 500, vx: 0, vy: 0 };
    for (let i = 0; i < 60; i++) bot.update(state, STEP); // settle first
    state.puck = { x: 260, y: 500, vx: -60, vy: -1000 };
    let conceded = false;
    for (let i = 0; i < 120; i++) {
      const events = updateGame(state, [null, bot.update(state, STEP)], STEP);
      if (events.includes('goal')) conceded = true;
    }
    expect(conceded).toBe(false);
  });

  it('attacks a slow puck in its half and sends it toward the other goal', () => {
    const state = createGame();
    const bot = createBot('medium', seeded(3));
    state.status = STATUS.PLAYING;
    state.puck = { x: 150, y: 220, vx: 0, vy: 0 };
    let hit = false;
    for (let i = 0; i < 240 && !hit; i++) {
      hit = updateGame(state, [null, bot.update(state, STEP)], STEP).includes('hit');
    }
    expect(hit).toBe(true);
    expect(state.puck.vy).toBeGreaterThan(300);
  });

  it('Hard beats Easy', () => {
    for (const seed of [1, 2, 3]) {
      const end = playMatch('hard', 'easy', seed);
      expect(end.status).toBe(STATUS.OVER);
      expect(end.winner).toBe(PLAYER.TOP);
    }
  });

  it('Medium beats Easy', () => {
    const end = playMatch('medium', 'easy', 4);
    expect(end.winner).toBe(PLAYER.TOP);
  });
});

describe('serve', () => {
  it('bot waits during the countdown instead of sitting on the puck', () => {
    const state = createGame({ firstServer: PLAYER.TOP });
    const bot = createBot('hard', seeded(5));
    let hitAtServe = false;
    while (state.status === STATUS.COUNTDOWN) {
      updateGame(state, [null, bot.update(state, STEP)], STEP);
    }
    // First step of play: the puck must not be launched by an overlapping paddle.
    const events = updateGame(state, [null, bot.update(state, STEP)], STEP);
    if (events.includes('hit') && state.puck.vy < 0) hitAtServe = true;
    expect(hitAtServe).toBe(false);
    const p = state.paddles[PLAYER.TOP];
    expect(Math.hypot(p.x - state.puck.x, p.y - state.puck.y)).toBeGreaterThan(
      PUCK_RADIUS + PADDLE_RADIUS,
    );
  });
});
