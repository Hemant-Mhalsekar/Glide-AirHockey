import { describe, it, expect } from 'vitest';
import {
  TABLE,
  GOAL_WIDTH,
  PUCK_RADIUS,
  PADDLE_RADIUS,
  MAX_PUCK_SPEED,
  STEP,
  PLAYER,
  WIN_SCORE,
  COUNTDOWN_SECONDS,
} from '../shared/constants.js';
import {
  clampToHalf,
  collidePuckPaddle,
  collidePuckWalls,
  checkGoal,
  stepPhysics,
  movePaddle,
  speedOf,
} from '../shared/physics.js';
import { createGame, updateGame, STATUS, pauseGame, resumeGame } from '../shared/game.js';

const puckAt = (x, y, vx = 0, vy = 0) => ({ x, y, vx, vy });
const still = { x: 0, y: 0, vx: 0, vy: 0 };

describe('paddles', () => {
  it('stay in their own half', () => {
    const bottom = clampToHalf(PLAYER.BOTTOM, 200, 100);
    expect(bottom.y).toBeGreaterThanOrEqual(TABLE.height / 2 + PADDLE_RADIUS);
    const top = clampToHalf(PLAYER.TOP, 200, 650);
    expect(top.y).toBeLessThanOrEqual(TABLE.height / 2 - PADDLE_RADIUS);
  });

  it('move no faster than their max speed', () => {
    const paddle = { x: 200, y: 600, vx: 0, vy: 0 };
    movePaddle(paddle, PLAYER.BOTTOM, { x: 30, y: 600, maxSpeed: 600 }, STEP);
    expect(200 - paddle.x).toBeCloseTo(600 * STEP, 5);
    expect(paddle.vx).toBeCloseTo(-600, 5);
  });
});

describe('walls', () => {
  it('bounce the puck off a side wall', () => {
    const puck = puckAt(PUCK_RADIUS - 5, 300, -500, 0);
    expect(collidePuckWalls(puck)).toBe('wall');
    expect(puck.vx).toBeGreaterThan(0);
    expect(puck.x).toBe(PUCK_RADIUS);
  });

  it('bounce the puck off an end wall outside the goal mouth', () => {
    const puck = puckAt(40, PUCK_RADIUS - 5, 0, -500);
    expect(collidePuckWalls(puck)).toBe('wall');
    expect(puck.vy).toBeGreaterThan(0);
  });

  it('let the puck into the goal mouth', () => {
    const puck = puckAt(TABLE.width / 2, PUCK_RADIUS - 5, 0, -500);
    expect(collidePuckWalls(puck)).toBe(null);
    expect(puck.vy).toBeLessThan(0);
  });

  it('keep the puck inside the goal once it is in', () => {
    const left = (TABLE.width - GOAL_WIDTH) / 2;
    const puck = puckAt(left + 2, -10, -300, -100);
    collidePuckWalls(puck);
    expect(puck.x).toBe(left + PUCK_RADIUS);
  });
});

describe('paddle hits', () => {
  it('send the puck away from the paddle', () => {
    const paddle = { x: 200, y: 500, vx: 0, vy: 0 };
    const puck = puckAt(200, 500 - (PADDLE_RADIUS + PUCK_RADIUS) + 3, 0, 300);
    expect(collidePuckPaddle(puck, paddle)).toBe(true);
    expect(puck.vy).toBeLessThan(0);
    expect(Math.hypot(puck.x - paddle.x, puck.y - paddle.y)).toBeCloseTo(
      PADDLE_RADIUS + PUCK_RADIUS,
      5,
    );
  });

  it('pass on the paddle speed to a still puck', () => {
    const paddle = { x: 200, y: 500, vx: 0, vy: -800 };
    const puck = puckAt(200, 500 - (PADDLE_RADIUS + PUCK_RADIUS) + 2);
    collidePuckPaddle(puck, paddle);
    expect(puck.vy).toBeLessThan(-800);
  });

  it('never exceed the max puck speed', () => {
    const paddle = { x: 200, y: 500, vx: 0, vy: -5000 };
    const puck = puckAt(200, 500 - (PADDLE_RADIUS + PUCK_RADIUS) + 2, 0, 5000);
    collidePuckPaddle(puck, paddle);
    expect(speedOf(puck)).toBeLessThanOrEqual(MAX_PUCK_SPEED + 1e-6);
  });

  it('ignore a puck that is not touching', () => {
    expect(collidePuckPaddle(puckAt(10, 10), { ...still, x: 300, y: 600 })).toBe(false);
  });
});

describe('goals', () => {
  it('count only when the whole puck is over the line', () => {
    expect(checkGoal(puckAt(200, -PUCK_RADIUS + 1))).toBe(null);
    expect(checkGoal(puckAt(200, -PUCK_RADIUS - 1))).toBe(PLAYER.BOTTOM);
    expect(checkGoal(puckAt(200, TABLE.height + PUCK_RADIUS + 1))).toBe(PLAYER.TOP);
  });

  it('happen when a fast puck flies straight in', () => {
    const state = createGame();
    state.paddles[PLAYER.TOP].x = 40; // move the top paddle out of the way
    state.puck = puckAt(TABLE.width / 2, 200, 0, -1400);
    let goal;
    for (let i = 0; i < 120 && !goal; i++) {
      goal = stepPhysics(state, [null, { x: 40, y: 40 }], STEP).find((e) => e.type === 'goal');
    }
    expect(goal?.scorer).toBe(PLAYER.BOTTOM);
  });
});

describe('fast puck', () => {
  it('does not pass through a still paddle', () => {
    const state = createGame();
    const paddle = state.paddles[PLAYER.TOP];
    paddle.x = 200;
    paddle.y = 150;
    state.puck = puckAt(200, 340, 0, -MAX_PUCK_SPEED);
    for (let i = 0; i < 60; i++) {
      stepPhysics(state, [null, { x: 200, y: 150 }], STEP);
      expect(state.puck.y).toBeGreaterThan(paddle.y);
      if (state.puck.vy > 0) break;
    }
    expect(state.puck.vy).toBeGreaterThan(0);
  });
});

describe('match', () => {
  it('starts with a countdown, then plays', () => {
    const state = createGame();
    expect(state.status).toBe(STATUS.COUNTDOWN);
    const steps = Math.ceil(COUNTDOWN_SECONDS / STEP) + 1;
    for (let i = 0; i < steps; i++) updateGame(state, [null, null], STEP);
    expect(state.status).toBe(STATUS.PLAYING);
  });

  it('scores a goal, gives the serve to the conceder and ends at the win score', () => {
    const state = createGame();
    state.status = STATUS.PLAYING;
    state.score = [WIN_SCORE - 1, 0];
    state.paddles[PLAYER.TOP].x = 40; // out of the way
    state.puck = puckAt(TABLE.width / 2, 20, 0, -1200);
    const events = [];
    for (let i = 0; i < 60 && state.status === STATUS.PLAYING; i++) {
      events.push(...updateGame(state, [null, { x: 40, y: 40 }], STEP));
    }
    expect(events).toContain('goal');
    expect(events).toContain('over');
    expect(state.score[PLAYER.BOTTOM]).toBe(WIN_SCORE);
    expect(state.winner).toBe(PLAYER.BOTTOM);
    expect(state.server).toBe(PLAYER.TOP);
    expect(state.status).toBe(STATUS.OVER);
  });

  it('pauses and resumes', () => {
    const state = createGame();
    state.status = STATUS.PLAYING;
    pauseGame(state);
    expect(state.status).toBe(STATUS.PAUSED);
    const before = { ...state.puck };
    updateGame(state, [null, null], STEP);
    expect(state.puck).toEqual(before);
    resumeGame(state);
    expect(state.status).toBe(STATUS.PLAYING);
  });

  it('moves a stalled puck to the other player', () => {
    const state = createGame();
    state.status = STATUS.PLAYING;
    state.puck = puckAt(60, 600);
    state.paddles[PLAYER.BOTTOM].x = 340;
    let stalled = false;
    for (let i = 0; i < 6 / STEP && !stalled; i++) {
      stalled = updateGame(state, [{ x: 340, y: 640 }, null], STEP).includes('stall');
    }
    expect(stalled).toBe(true);
    expect(state.server).toBe(PLAYER.TOP);
    expect(state.puck.y).toBeLessThan(TABLE.height / 2);
  });
});
