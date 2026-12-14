// Draws the game state on a canvas. Reads state, never changes it.

import { TABLE, GOAL_WIDTH, PUCK_RADIUS, PADDLE_RADIUS } from '@glide/shared/constants.js';
import { STATUS } from '@glide/shared/game.js';

export const COLORS = {
  background: '#070b18',
  table: '#0c1430',
  line: 'rgba(148, 163, 255, 0.28)',
  rail: '#7c8cff',
  bottom: '#22d3ee', // player 1
  top: '#f472b6', // player 2
  puck: '#f8fafc',
  text: '#f8fafc',
};

const GOAL_LEFT = (TABLE.width - GOAL_WIDTH) / 2;
const GOAL_RIGHT = (TABLE.width + GOAL_WIDTH) / 2;

/** A rounded rectangle path. Uses the built-in roundRect where the browser has it
 * (Chrome 99+, Safari 16+, Firefox 112+) and draws the corners by hand elsewhere. */
function roundedRect(ctx, x, y, w, h, r) {
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Works out how to fit the table into the canvas, centred, keeping its shape. */
export function computeView(cssWidth, cssHeight) {
  const margin = 16;
  const scale = Math.min(
    (cssWidth - margin * 2) / TABLE.width,
    (cssHeight - margin * 2) / TABLE.height,
  );
  return {
    scale,
    offsetX: (cssWidth - TABLE.width * scale) / 2,
    offsetY: (cssHeight - TABLE.height * scale) / 2,
  };
}

function glowCircle(ctx, x, y, r, color, blur) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTable(ctx) {
  const { width: W, height: H } = TABLE;

  // Surface
  ctx.fillStyle = COLORS.table;
  ctx.beginPath();
  roundedRect(ctx, 0, 0, W, H, 18);
  ctx.fill();

  // Markings
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, H / 2);
  ctx.lineTo(W, H / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 55, 0, Math.PI * 2);
  ctx.stroke();
  // Goal creases
  ctx.beginPath();
  ctx.arc(W / 2, 0, GOAL_WIDTH / 2 + 10, 0, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W / 2, H, GOAL_WIDTH / 2 + 10, Math.PI, Math.PI * 2);
  ctx.stroke();

  // Rails with gaps for the goals, glowing.
  ctx.save();
  ctx.strokeStyle = COLORS.rail;
  ctx.shadowColor = COLORS.rail;
  ctx.shadowBlur = 14;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  // Top rail, left part, down the left side, bottom rail left part
  ctx.moveTo(GOAL_LEFT, 0);
  ctx.lineTo(0, 0);
  ctx.lineTo(0, H);
  ctx.lineTo(GOAL_LEFT, H);
  // Right side
  ctx.moveTo(GOAL_RIGHT, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, H);
  ctx.lineTo(GOAL_RIGHT, H);
  ctx.stroke();
  ctx.restore();

  // Goal mouths in each player's colour.
  ctx.save();
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.shadowBlur = 18;
  ctx.strokeStyle = COLORS.top;
  ctx.shadowColor = COLORS.top;
  ctx.beginPath();
  ctx.moveTo(GOAL_LEFT, -3);
  ctx.lineTo(GOAL_RIGHT, -3);
  ctx.stroke();
  ctx.strokeStyle = COLORS.bottom;
  ctx.shadowColor = COLORS.bottom;
  ctx.beginPath();
  ctx.moveTo(GOAL_LEFT, H + 3);
  ctx.lineTo(GOAL_RIGHT, H + 3);
  ctx.stroke();
  ctx.restore();
}

function drawPaddle(ctx, paddle, color) {
  glowCircle(ctx, paddle.x, paddle.y, PADDLE_RADIUS, color, 24);
  ctx.fillStyle = COLORS.table;
  ctx.beginPath();
  ctx.arc(paddle.x, paddle.y, PADDLE_RADIUS * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(paddle.x, paddle.y, PADDLE_RADIUS * 0.34, 0, Math.PI * 2);
  ctx.fill();
}

function drawTrail(ctx, trail) {
  for (let i = 0; i < trail.length; i++) {
    const t = (i + 1) / trail.length;
    ctx.fillStyle = `rgba(248, 250, 252, ${0.18 * t})`;
    ctx.beginPath();
    ctx.arc(trail[i].x, trail[i].y, PUCK_RADIUS * (0.4 + 0.6 * t), 0, Math.PI * 2);
    ctx.fill();
  }
}

function centreText(ctx, text, size, color, y = TABLE.height / 2) {
  ctx.save();
  ctx.font = `800 ${size}px system-ui, -apple-system, Segoe UI, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 20;
  ctx.fillText(text, TABLE.width / 2, y);
  ctx.restore();
}

/**
 * Draw one frame.
 * fx: { trail, shake, flash, flashColor } visual effects owned by the engine.
 * flip: turn the table round (online Player 2 sees their own paddle at the bottom).
 */
export function render(ctx, state, view, cssWidth, cssHeight, fx, flip = false) {
  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  ctx.save();
  const shakeX = fx.shake > 0 ? (Math.random() - 0.5) * fx.shake : 0;
  const shakeY = fx.shake > 0 ? (Math.random() - 0.5) * fx.shake : 0;
  ctx.translate(view.offsetX + shakeX, view.offsetY + shakeY);
  ctx.scale(view.scale, view.scale);

  ctx.save();
  if (flip) {
    ctx.translate(TABLE.width, TABLE.height);
    ctx.rotate(Math.PI);
  }
  drawTable(ctx);
  drawTrail(ctx, fx.trail);
  if (state.status !== STATUS.GOAL) {
    glowCircle(ctx, state.puck.x, state.puck.y, PUCK_RADIUS, COLORS.puck, 18);
  }
  drawPaddle(ctx, state.paddles[0], COLORS.bottom);
  drawPaddle(ctx, state.paddles[1], COLORS.top);

  if (fx.flash > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.35, fx.flash);
    ctx.fillStyle = fx.flashColor;
    ctx.beginPath();
    roundedRect(ctx, 0, 0, TABLE.width, TABLE.height, 18);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore(); // end of the (maybe flipped) table; text below is always upright

  if (state.status === STATUS.COUNTDOWN) {
    const n = Math.ceil(state.timer);
    centreText(ctx, n > 0 ? String(n) : 'GO', 96, COLORS.text);
  } else if (state.status === STATUS.GOAL) {
    const color = state.lastScorer === 0 ? COLORS.bottom : COLORS.top;
    centreText(ctx, 'GOAL!', 72, color);
  }

  ctx.restore();
}
