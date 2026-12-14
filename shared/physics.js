// Pure physics: no DOM, canvas or sockets in this file.
// The same code will run on the server in Phase 3.

import {
  TABLE,
  GOAL_WIDTH,
  PUCK_RADIUS,
  PADDLE_RADIUS,
  MAX_PUCK_SPEED,
  PUCK_FRICTION,
  WALL_BOUNCE,
  PADDLE_BOUNCE,
  PADDLE_MAX_SPEED,
  PLAYER,
} from './constants.js';

const GOAL_LEFT = (TABLE.width - GOAL_WIDTH) / 2;
const GOAL_RIGHT = (TABLE.width + GOAL_WIDTH) / 2;

/** A paddle's radius: normally PADDLE_RADIUS, bigger with the Big paddle power-up. */
export function radiusOf(paddle) {
  return paddle?.radius ?? PADDLE_RADIUS;
}

/** Limits for where a player's paddle may go: their own half only. */
export function paddleBounds(player, r = PADDLE_RADIUS) {
  const half = TABLE.height / 2;
  const minX = r;
  const maxX = TABLE.width - r;
  if (player === PLAYER.BOTTOM) {
    return { minX, maxX, minY: half + r, maxY: TABLE.height - r };
  }
  return { minX, maxX, minY: r, maxY: half - r };
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function clampToHalf(player, x, y, r = PADDLE_RADIUS) {
  const b = paddleBounds(player, r);
  return { x: clamp(x, b.minX, b.maxX), y: clamp(y, b.minY, b.maxY) };
}

export function speedOf(body) {
  return Math.hypot(body.vx, body.vy);
}

export function capSpeed(body, max = MAX_PUCK_SPEED) {
  const s = speedOf(body);
  if (s > max) {
    body.vx = (body.vx / s) * max;
    body.vy = (body.vy / s) * max;
  }
}

/**
 * Move a paddle toward its target point, never faster than maxSpeed,
 * and never out of its own half. Stores the paddle's velocity for hits.
 */
export function movePaddle(paddle, player, input, dt) {
  const prevX = paddle.x;
  const prevY = paddle.y;
  const r = radiusOf(paddle);
  if (input) {
    const target = clampToHalf(player, input.x, input.y, r);
    const maxStep = (input.maxSpeed ?? PADDLE_MAX_SPEED) * dt;
    const dx = target.x - paddle.x;
    const dy = target.y - paddle.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= maxStep) {
      paddle.x = target.x;
      paddle.y = target.y;
    } else if (dist > 0) {
      paddle.x += (dx / dist) * maxStep;
      paddle.y += (dy / dist) * maxStep;
    }
  }
  const p = clampToHalf(player, paddle.x, paddle.y, r);
  paddle.x = p.x;
  paddle.y = p.y;
  paddle.vx = (paddle.x - prevX) / dt;
  paddle.vy = (paddle.y - prevY) / dt;
}

/**
 * Bounce the puck off a paddle. The paddle acts as if it were very heavy,
 * so the puck takes the paddle's speed plus its own bounce.
 * Returns true if they touched.
 */
export function collidePuckPaddle(puck, paddle) {
  const dx = puck.x - paddle.x;
  const dy = puck.y - paddle.y;
  const minDist = PUCK_RADIUS + radiusOf(paddle);
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist) return false;

  const dist = Math.sqrt(distSq);
  let nx;
  let ny;
  if (dist < 1e-6) {
    // Exactly on top of each other: push straight away from the paddle's side.
    nx = 0;
    ny = paddle.y > TABLE.height / 2 ? -1 : 1;
  } else {
    nx = dx / dist;
    ny = dy / dist;
  }

  // Push the puck out so they no longer overlap.
  puck.x = paddle.x + nx * minDist;
  puck.y = paddle.y + ny * minDist;

  // Reflect the puck's velocity relative to the paddle along the contact normal.
  const rvx = puck.vx - paddle.vx;
  const rvy = puck.vy - paddle.vy;
  const along = rvx * nx + rvy * ny;
  if (along < 0) {
    puck.vx -= (1 + PADDLE_BOUNCE) * along * nx;
    puck.vy -= (1 + PADDLE_BOUNCE) * along * ny;
  }
  capSpeed(puck);
  return true;
}

/**
 * Keep the puck inside the table and its goals.
 * Returns 'wall' if it bounced, or null.
 */
export function collidePuckWalls(puck) {
  const r = PUCK_RADIUS;
  let hit = null;
  const inMouth = puck.x - r > GOAL_LEFT && puck.x + r < GOAL_RIGHT;
  const inGoal = puck.y < 0 || puck.y > TABLE.height;

  // Side walls. Once the puck is inside a goal, the goal's own sides act as walls.
  const left = inGoal ? GOAL_LEFT + r : r;
  const right = inGoal ? GOAL_RIGHT - r : TABLE.width - r;
  if (puck.x < left) {
    puck.x = left;
    puck.vx = Math.abs(puck.vx) * WALL_BOUNCE;
    hit = 'wall';
  } else if (puck.x > right) {
    puck.x = right;
    puck.vx = -Math.abs(puck.vx) * WALL_BOUNCE;
    hit = 'wall';
  }

  // End walls, except where the goal mouth is open.
  if (!inMouth) {
    if (puck.y < r) {
      puck.y = r;
      puck.vy = Math.abs(puck.vy) * WALL_BOUNCE;
      hit = 'wall';
    } else if (puck.y > TABLE.height - r) {
      puck.y = TABLE.height - r;
      puck.vy = -Math.abs(puck.vy) * WALL_BOUNCE;
      hit = 'wall';
    }
  }
  return hit;
}

/**
 * Which player scored, if any. A goal counts when the whole puck
 * has crossed the goal line inside the goal mouth.
 */
export function checkGoal(puck) {
  if (puck.y + PUCK_RADIUS < 0) return PLAYER.BOTTOM; // in the top goal
  if (puck.y - PUCK_RADIUS > TABLE.height) return PLAYER.TOP; // in the bottom goal
  return null;
}

/**
 * One physics step. Mutates the state (and records state.lastHitter).
 * inputs: [bottomInput, topInput], each { x, y, maxSpeed? } or null.
 * Returns a list of events: 'hit', 'wall', or { type: 'goal', scorer }.
 */
export function stepPhysics(state, inputs, dt) {
  const events = [];
  const { puck, paddles } = state;

  movePaddle(paddles[PLAYER.BOTTOM], PLAYER.BOTTOM, inputs[PLAYER.BOTTOM], dt);
  movePaddle(paddles[PLAYER.TOP], PLAYER.TOP, inputs[PLAYER.TOP], dt);

  puck.x += puck.vx * dt;
  puck.y += puck.vy * dt;

  const keep = Math.pow(PUCK_FRICTION, dt);
  puck.vx *= keep;
  puck.vy *= keep;

  paddles.forEach((paddle, player) => {
    if (collidePuckPaddle(puck, paddle)) {
      state.lastHitter = player;
      events.push('hit');
    }
  });
  if (collidePuckWalls(puck)) events.push('wall');
  capSpeed(puck, state.maxPuckSpeed ?? MAX_PUCK_SPEED);

  const scorer = checkGoal(puck);
  if (scorer !== null) events.push({ type: 'goal', scorer });
  return events;
}
