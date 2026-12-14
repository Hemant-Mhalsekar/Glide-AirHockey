// The computer player. It reads the game state and returns a target point
// for its paddle, exactly like a mouse would. Difficulty changes only numbers.
// Pure logic: no DOM, so it is easy to test and could run on the server.

import { TABLE, GOAL_WIDTH, PUCK_RADIUS, PADDLE_RADIUS, PLAYER } from './constants.js';
import { clamp, radiusOf } from './physics.js';

export const DIFFICULTIES = {
  easy: {
    label: 'Easy',
    maxSpeed: 420, // units per second the bot paddle can move
    reaction: 0.28, // seconds before it reacts to a new shot or bounce
    aimError: 45, // units of random error in where it aims and intercepts
    predict: false, // follows the puck instead of predicting its path
    bounces: false, // whether its prediction includes wall bounces
    attackBelowSpeed: 160, // only attacks a puck slower than this
    strikeSpeed: 0.75, // how hard it hits, as a share of maxSpeed
  },
  medium: {
    label: 'Medium',
    maxSpeed: 620,
    reaction: 0.2,
    aimError: 32,
    predict: true,
    bounces: false, // bank shots off the wall fool it
    attackBelowSpeed: 420,
    strikeSpeed: 1,
  },
  hard: {
    label: 'Hard',
    maxSpeed: 820,
    reaction: 0.12,
    aimError: 26,
    predict: true,
    bounces: true,
    attackBelowSpeed: Infinity, // attacks whenever the puck is in its half and not a threat
    strikeSpeed: 1,
  },
};

export const DIFFICULTY_IDS = Object.keys(DIFFICULTIES);

const ME = PLAYER.TOP; // the bot always plays the top half
const HALF = TABLE.height / 2;
const DEFEND_Y = PADDLE_RADIUS * 2.2; // how far in front of its goal it guards

/**
 * Where a puck moving from (x, y) with velocity (vx, vy) will cross the line y = lineY,
 * bouncing off the side walls. Returns null if it is moving away from that line.
 */
export function predictCrossingX(x, y, vx, vy, lineY, bounces = true) {
  if (vy === 0 || Math.sign(lineY - y) !== Math.sign(vy)) return null;
  const t = (lineY - y) / vy;
  const lo = PUCK_RADIUS;
  const hi = TABLE.width - PUCK_RADIUS;
  if (!bounces) return clamp(x + vx * t, lo, hi);
  const span = hi - lo;
  // Unfold the bounces: reflect the straight-line position back into [lo, hi].
  let pos = (x - lo + vx * t) % (2 * span);
  if (pos < 0) pos += 2 * span;
  return lo + (pos <= span ? pos : 2 * span - pos);
}

const flipBody = (b) => ({ ...b, y: TABLE.height - b.y, vy: -(b.vy ?? 0) });

/**
 * The game as the bottom player sees it (table turned round), so a bot that
 * plays the top half can also play the bottom half. Flip its answer back with
 * unmirrorInput.
 */
export function mirrorState(state) {
  return {
    ...state,
    puck: flipBody(state.puck),
    paddles: [flipBody(state.paddles[1]), flipBody(state.paddles[0])],
  };
}

export function unmirrorInput(input) {
  return input && { ...input, y: TABLE.height - input.y };
}

/**
 * level: 'easy' | 'medium' | 'hard'
 * rng: random number source (pass a seeded one in tests).
 */
export function createBot(level = 'medium', rng = Math.random) {
  const cfg = DIFFICULTIES[level] ?? DIFFICULTIES.medium;
  let aimOffset = 0;
  let lastDirY = 0;
  let lastDirX = 0;
  let attackTime = 0; // how long it has been trying to line up a shot
  let frozen = 0; // seconds left before it reacts to the puck's latest change of direction
  let lastInput = null;

  function rollAim() {
    aimOffset = (rng() * 2 - 1) * cfg.aimError;
  }
  rollAim();

  function home() {
    return { x: TABLE.width / 2, y: DEFEND_Y };
  }

  /** Stand on the line between the puck and the middle of our goal. */
  function guard(puck) {
    const gx = TABLE.width / 2;
    if (!cfg.predict) {
      // Easy: just shadows the puck from side to side, leaving angles open.
      return {
        x: clamp(puck.x + aimOffset, PADDLE_RADIUS, TABLE.width - PADDLE_RADIUS),
        y: DEFEND_Y,
      };
    }
    const dx = puck.x - gx;
    const dy = Math.max(puck.y, 1);
    const k = DEFEND_Y / dy;
    const x = gx + dx * k;
    // Stay roughly within the goal mouth; no point guarding the corners.
    const reach = GOAL_WIDTH / 2 + PADDLE_RADIUS * 0.5;
    return { x: clamp(x + aimOffset * 0.6, gx - reach, gx + reach), y: DEFEND_Y };
  }

  /** Block a puck heading for our goal. */
  function intercept(puck) {
    if (!cfg.predict) {
      return { x: puck.x + aimOffset, y: DEFEND_Y };
    }
    const x = predictCrossingX(puck.x, puck.y, puck.vx, puck.vy, DEFEND_Y, cfg.bounces);
    if (x === null) return guard(puck);
    return { x: x + aimOffset, y: DEFEND_Y };
  }

  /** Get behind the puck, line up with the other goal, then hit through it. */
  function attack(puck, paddle) {
    // Centre-to-centre distance at contact (bigger with the Big paddle power-up).
    const contact = PUCK_RADIUS + radiusOf(paddle);
    const aim = { x: TABLE.width / 2 + aimOffset, y: TABLE.height + PUCK_RADIUS };
    let dx = aim.x - puck.x;
    let dy = aim.y - puck.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;

    // The puck flies off along the line from paddle centre to puck centre,
    // so the paddle must sit on the shot line before it strikes.
    const ux = puck.x - paddle.x;
    const uy = puck.y - paddle.y;
    const dist = Math.hypot(ux, uy) || 1;
    const lined = (ux * dx + uy * dy) / dist;
    const offLine = Math.abs(ux * dy - uy * dx); // distance from the shot line

    // The longer it takes to line up, the rougher a line it accepts, so it never dithers.
    const tolerance = 4 + Math.hypot(puck.vx, puck.vy) * 0.02 + attackTime * 12;
    if (lined > 0 && offLine < tolerance && dist < contact + 60) {
      // Lined up and close: strike through the puck.
      return { x: puck.x + dx * 90, y: puck.y + dy * 90, strike: true };
    }

    // Stuck (puck trapped against a wall): just drive into it, as long as that
    // can't knock it into our own goal.
    if (attackTime > 1.1 && paddle.y < puck.y + 10) {
      return { x: puck.x, y: puck.y + 30, strike: true };
    }

    const approach = { x: puck.x - dx * (contact + 10), y: puck.y - dy * (contact + 10) };
    if (lined < 0.2) {
      // We are beside or in front of the puck: go around it, never through it,
      // and never push it toward our own goal.
      const side = paddle.x < puck.x ? -1 : 1;
      return { x: puck.x + side * (contact + 14), y: Math.min(approach.y, puck.y - 10) };
    }
    return approach;
  }

  /** Called once per physics step. Returns the bot paddle's input. */
  function update(state, dt) {
    const puck = state.puck;
    const paddle = state.paddles[ME];

    // Before the serve (countdown, goal pause): wait in front of the goal,
    // never parked on top of the puck.
    if (state.status && state.status !== 'playing') {
      attackTime = 0;
      lastInput = { ...guard(puck), maxSpeed: cfg.maxSpeed };
      return lastInput;
    }

    // Whenever the puck changes direction (a hit or a wall bounce), the bot needs a
    // moment to react: it keeps doing what it was doing, then picks a new aim error.
    const dirY = Math.sign(puck.vy);
    const dirX = Math.sign(puck.vx);
    const turnedY = dirY !== 0 && dirY !== lastDirY;
    const turnedX = dirX !== 0 && dirX !== lastDirX && Math.abs(puck.vx) > 150;
    if (turnedY || turnedX) {
      frozen = cfg.reaction;
      if (turnedY) rollAim();
    }
    if (dirY !== 0) lastDirY = dirY;
    if (dirX !== 0) lastDirX = dirX;
    if (frozen > 0 && lastInput) {
      frozen -= dt;
      return lastInput;
    }

    const speed = Math.hypot(puck.vx, puck.vy);
    const inMyHalf = puck.y < HALF;
    const comingAtMe = puck.vy < -60;

    let target;
    let maxSpeed = cfg.maxSpeed;

    if (inMyHalf && !(comingAtMe && speed > 300) && speed < cfg.attackBelowSpeed) {
      attackTime += dt;
      target = attack(puck, paddle);
      if (target.strike) maxSpeed = cfg.maxSpeed * cfg.strikeSpeed;
      lastInput = { x: target.x, y: target.y, maxSpeed };
      return lastInput;
    }
    attackTime = 0;
    if (comingAtMe) {
      target = intercept(puck);
    } else if (!inMyHalf) {
      target = guard(puck);
    } else {
      target = home();
    }

    lastInput = { x: target.x, y: target.y, maxSpeed };
    return lastInput;
  }

  function reset() {
    lastDirY = 0;
    lastDirX = 0;
    attackTime = 0;
    frozen = 0;
    lastInput = null;
    rollAim();
  }

  return { update, reset, level, config: cfg };
}
