// Match rules on top of the physics: serve, countdown, goals, stalling, winning.
// Pure logic, no DOM. Shared by the browser now and the server later.

import {
  TABLE,
  PADDLE_RADIUS,
  WIN_SCORE,
  COUNTDOWN_SECONDS,
  GOAL_PAUSE_SECONDS,
  STALL_SECONDS,
  STALL_SPEED,
  PLAYER,
  PADDLE_MAX_SPEED,
} from './constants.js';
import { stepPhysics, speedOf } from './physics.js';
import { initialPowerUps, applyEffects, updatePowerUps, resetItem } from './powerups.js';

export const STATUS = {
  COUNTDOWN: 'countdown',
  PLAYING: 'playing',
  GOAL: 'goal',
  PAUSED: 'paused',
  OVER: 'over',
};

function startPaddle(player) {
  const y = player === PLAYER.BOTTOM ? TABLE.height - PADDLE_RADIUS * 3 : PADDLE_RADIUS * 3;
  return { x: TABLE.width / 2, y, vx: 0, vy: 0 };
}

/** Where the puck waits when this player serves: in front of them, in their half. */
export function servePosition(player) {
  const y = player === PLAYER.BOTTOM ? TABLE.height * 0.68 : TABLE.height * 0.32;
  return { x: TABLE.width / 2, y };
}

/**
 * firstServer: who serves first.
 * powerUps: turn power-ups on (see powerups.js).
 * seed: makes power-up placement repeatable; pass a random number for real games.
 */
export function createGame({ firstServer = PLAYER.BOTTOM, powerUps = false, seed = 1 } = {}) {
  const serve = servePosition(firstServer);
  return {
    ...initialPowerUps(powerUps, seed),
    lastHitter: null,
    puck: { x: serve.x, y: serve.y, vx: 0, vy: 0 },
    paddles: [startPaddle(PLAYER.BOTTOM), startPaddle(PLAYER.TOP)],
    score: [0, 0],
    status: STATUS.COUNTDOWN,
    statusBeforePause: null,
    timer: COUNTDOWN_SECONDS, // seconds left in countdown or goal pause
    server: firstServer,
    lastScorer: null,
    winner: null,
    stallTime: 0,
    tick: 0,
  };
}

function resetForServe(state) {
  const serve = servePosition(state.server);
  state.puck.x = serve.x;
  state.puck.y = serve.y;
  state.puck.vx = 0;
  state.puck.vy = 0;
  state.paddles[PLAYER.BOTTOM] = startPaddle(PLAYER.BOTTOM);
  state.paddles[PLAYER.TOP] = startPaddle(PLAYER.TOP);
  state.stallTime = 0;
  state.lastHitter = null;
  resetItem(state);
  state.status = STATUS.COUNTDOWN;
  state.timer = COUNTDOWN_SECONDS;
}

export function pauseGame(state) {
  if (state.status === STATUS.PAUSED || state.status === STATUS.OVER) return;
  state.statusBeforePause = state.status;
  state.status = STATUS.PAUSED;
}

export function resumeGame(state) {
  if (state.status !== STATUS.PAUSED) return;
  state.status = state.statusBeforePause ?? STATUS.PLAYING;
  state.statusBeforePause = null;
}

function halfOf(y) {
  return y > TABLE.height / 2 ? PLAYER.BOTTOM : PLAYER.TOP;
}

/**
 * Advance the match by one fixed step.
 * Returns events for sound and effects: 'hit', 'wall', 'goal', 'over', 'serve', 'stall'.
 */
export function updateGame(state, inputs, dt) {
  const events = [];
  state.tick += 1;

  switch (state.status) {
    case STATUS.PAUSED:
    case STATUS.OVER:
      return events;

    case STATUS.COUNTDOWN: {
      // Players can move their paddles while the countdown runs; the puck stays put.
      const puck = state.puck;
      const held = { x: puck.x, y: puck.y };
      stepPhysics(state, applyEffects(state, inputs, PADDLE_MAX_SPEED), dt);
      puck.x = held.x;
      puck.y = held.y;
      puck.vx = 0;
      puck.vy = 0;
      state.timer -= dt;
      if (state.timer <= 0) {
        state.status = STATUS.PLAYING;
        events.push('serve');
      }
      return events;
    }

    case STATUS.GOAL: {
      state.timer -= dt;
      if (state.timer <= 0) resetForServe(state);
      return events;
    }

    case STATUS.PLAYING: {
      const stepEvents = stepPhysics(state, applyEffects(state, inputs, PADDLE_MAX_SPEED), dt);
      updatePowerUps(state, dt, stepEvents);
      for (const e of stepEvents) {
        if (typeof e === 'string') {
          events.push(e);
          continue;
        }
        // A goal.
        state.score[e.scorer] += 1;
        state.lastScorer = e.scorer;
        state.server = e.scorer === PLAYER.BOTTOM ? PLAYER.TOP : PLAYER.BOTTOM; // conceder serves
        events.push('goal');
        if (state.score[e.scorer] >= WIN_SCORE) {
          state.status = STATUS.OVER;
          state.winner = e.scorer;
          events.push('over');
        } else {
          state.status = STATUS.GOAL;
          state.timer = GOAL_PAUSE_SECONDS;
        }
        return events;
      }

      // Stalling: a slow puck sitting in one half too long goes to the other player.
      if (speedOf(state.puck) < STALL_SPEED) {
        state.stallTime += dt;
        if (state.stallTime >= STALL_SECONDS) {
          const stuckIn = halfOf(state.puck.y);
          state.server = stuckIn === PLAYER.BOTTOM ? PLAYER.TOP : PLAYER.BOTTOM;
          resetForServe(state);
          events.push('stall');
        }
      } else {
        state.stallTime = 0;
      }
      return events;
    }

    default:
      return events;
  }
}
