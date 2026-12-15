// Draws the game state on a canvas. Reads state, never changes it.

import { TABLE, GOAL_WIDTH, PUCK_RADIUS, PADDLE_RADIUS } from '@glide/shared/constants.js';
import { STATUS } from '@glide/shared/game.js';
import { POWER_UPS, ITEM_RADIUS, paddleRadius, hasEffect } from '@glide/shared/powerups.js';

import { THEMES } from './themes.js';

export { THEMES };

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
  if (!blur) {
    // Flat themes: a thin dark edge so pieces stand out on a light table.
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 2;
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  if (!blur) ctx.stroke();
  ctx.restore();
}

// Textures are built once per theme and reused every frame.
const textureCache = new Map();

function seeded(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

function makeTexture(ctx, kind) {
  if (kind === 'scanlines' || kind === 'holes') {
    const tile = document.createElement('canvas');
    tile.width = kind === 'holes' ? 20 : 4;
    tile.height = kind === 'holes' ? 20 : 4;
    const t = tile.getContext('2d');
    if (kind === 'holes') {
      t.fillStyle = 'rgba(100, 116, 139, 0.35)';
      t.beginPath();
      t.arc(10, 10, 1.4, 0, Math.PI * 2);
      t.fill();
    } else {
      t.fillStyle = 'rgba(0, 0, 0, 0.35)';
      t.fillRect(0, 2, 4, 1);
    }
    return { pattern: ctx.createPattern(tile, 'repeat') };
  }
  if (kind === 'frost') {
    // Skate scratches: gentle curves in random directions, the same every time.
    const rand = seeded(7);
    const path = new Path2D();
    for (let i = 0; i < 46; i++) {
      const x = rand() * TABLE.width;
      const y = rand() * TABLE.height;
      const len = 30 + rand() * 90;
      const angle = rand() * Math.PI;
      const bend = (rand() - 0.5) * 30;
      const ex = x + Math.cos(angle) * len;
      const ey = y + Math.sin(angle) * len;
      path.moveTo(x, y);
      path.quadraticCurveTo((x + ex) / 2 + bend, (y + ey) / 2 - bend, ex, ey);
    }
    return { path };
  }
  return null;
}

function drawTexture(ctx, theme) {
  if (!theme.texture) return;
  if (!textureCache.has(theme.texture)) {
    textureCache.set(theme.texture, makeTexture(ctx, theme.texture));
  }
  const tex = textureCache.get(theme.texture);
  ctx.save();
  ctx.beginPath();
  roundedRect(ctx, 0, 0, TABLE.width, TABLE.height, 18);
  ctx.clip();
  if (tex.pattern) {
    ctx.fillStyle = tex.pattern;
    ctx.fillRect(0, 0, TABLE.width, TABLE.height);
  } else if (tex.path) {
    ctx.strokeStyle = 'rgba(220, 245, 255, 0.12)';
    ctx.lineWidth = 1.2;
    ctx.stroke(tex.path);
  }
  ctx.restore();
}

function drawTable(ctx, theme) {
  const { width: W, height: H } = TABLE;
  const [bottomColor, topColor] = theme.players;

  // Surface
  ctx.fillStyle = theme.table;
  ctx.beginPath();
  roundedRect(ctx, 0, 0, W, H, 18);
  ctx.fill();
  drawTexture(ctx, theme);

  // Markings
  ctx.strokeStyle = theme.line;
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
  ctx.strokeStyle = theme.rail;
  ctx.shadowColor = theme.rail;
  ctx.shadowBlur = 14 * theme.glow;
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
  ctx.shadowBlur = 18 * theme.glow;
  ctx.strokeStyle = topColor;
  ctx.shadowColor = topColor;
  ctx.beginPath();
  ctx.moveTo(GOAL_LEFT, -3);
  ctx.lineTo(GOAL_RIGHT, -3);
  ctx.stroke();
  ctx.strokeStyle = bottomColor;
  ctx.shadowColor = bottomColor;
  ctx.beginPath();
  ctx.moveTo(GOAL_LEFT, H + 3);
  ctx.lineTo(GOAL_RIGHT, H + 3);
  ctx.stroke();
  ctx.restore();
}

// ----- Cached drawings -----
// Glow (canvas shadowBlur) is slow to draw: redrawing it for the rails, goals,
// paddles and puck every frame made high-resolution screens drop frames. So each
// glowing piece is drawn once into an offscreen image at the screen's pixel density
// and copied each frame, which is cheap. The cache resets when the size or theme changes.

const cache = { key: '', px: 1, sprites: new Map() };
const GLOW_MARGIN = 30; // room around a piece for its glow, in table units

function prepareCache(ctx, theme) {
  const m = ctx.getTransform();
  const px = Math.max(0.25, Math.round(Math.hypot(m.a, m.b) * 20) / 20); // device px per table unit
  const key = `${theme.label}|${px}`;
  if (cache.key !== key) {
    cache.key = key;
    cache.px = px;
    cache.sprites.clear();
  }
}

/** A cached image `halfW`x`halfH` table units each side of its centre, drawn by draw(g). */
function cached(id, halfW, halfH, draw) {
  let sprite = cache.sprites.get(id);
  if (!sprite) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(halfW * 2 * cache.px));
    canvas.height = Math.max(1, Math.ceil(halfH * 2 * cache.px));
    const g = canvas.getContext('2d');
    g.scale(cache.px, cache.px);
    g.translate(halfW, halfH);
    draw(g);
    sprite = { canvas, halfW, halfH };
    cache.sprites.set(id, sprite);
  }
  return sprite;
}

/** Copy a cached image centred on (x, y), optionally scaled. */
function blit(ctx, sprite, x, y, scale = 1) {
  const w = sprite.halfW * scale;
  const h = sprite.halfH * scale;
  ctx.drawImage(sprite.canvas, x - w, y - h, w * 2, h * 2);
}

export const POWER_UP_COLORS = {
  big: '#facc15',
  freeze: '#7dd3fc',
  turbo: '#fb923c',
};

function drawPaddle(ctx, paddle, color, theme, r = PADDLE_RADIUS) {
  glowCircle(ctx, paddle.x, paddle.y, r, color, 24 * theme.glow);
  ctx.fillStyle = theme.table;
  ctx.beginPath();
  ctx.arc(paddle.x, paddle.y, r * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(paddle.x, paddle.y, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
}

/** A ring around a paddle that has an effect on it (frozen, turbo). */
function effectRing(ctx, paddle, r, color, dashed, time) {
  ctx.save();
  ctx.strokeStyle = color;
  // A soft wide band under a crisp line looks like a glow without the cost of blur.
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(paddle.x, paddle.y, r + 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 3;
  if (dashed) ctx.setLineDash([6, 5]);
  ctx.lineDashOffset = -time * 30;
  ctx.beginPath();
  ctx.arc(paddle.x, paddle.y, r + 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** The pickup's symbol: a target for Big, a snowflake for Freeze, a bolt for Turbo. */
function drawIcon(ctx, type, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#0b1020';
  ctx.fillStyle = '#0b1020';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  if (type === 'big') {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.22, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'freeze') {
    for (let i = 0; i < 3; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(-size * 0.6, 0);
      ctx.lineTo(size * 0.6, 0);
      ctx.stroke();
    }
  } else {
    const k = size * 0.65;
    ctx.beginPath();
    ctx.moveTo(0.15 * k, -k);
    ctx.lineTo(-0.5 * k, 0.12 * k);
    ctx.lineTo(-0.02 * k, 0.12 * k);
    ctx.lineTo(-0.15 * k, k);
    ctx.lineTo(0.5 * k, -0.15 * k);
    ctx.lineTo(0.02 * k, -0.15 * k);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawItem(ctx, item, theme, time) {
  const color = POWER_UP_COLORS[item.type];
  // Gentle pulse; blinks in its last 2 seconds before it vanishes.
  const pulse = 1 + Math.sin(time * 5) * 0.06;
  if (item.timeLeft < 2 && Math.floor(time * 6) % 2 === 0) return;
  const half = ITEM_RADIUS + GLOW_MARGIN;
  const sprite = cached(`item|${item.type}`, half, half, (g) => {
    glowCircle(g, 0, 0, ITEM_RADIUS, color, 22 * Math.max(theme.glow, 0.5));
    drawIcon(g, item.type, 0, 0, ITEM_RADIUS * 0.8);
  });
  blit(ctx, sprite, item.x, item.y, pulse);
}

function drawTrail(ctx, trail, theme) {
  for (let i = 0; i < trail.length; i++) {
    const t = (i + 1) / trail.length;
    ctx.fillStyle = `rgba(${theme.trail}, ${0.18 * t})`;
    ctx.beginPath();
    ctx.arc(trail[i].x, trail[i].y, PUCK_RADIUS * (0.4 + 0.6 * t), 0, Math.PI * 2);
    ctx.fill();
  }
}

const DISPLAY_FONT = '"Big Shoulders Display Variable", system-ui, sans-serif';

function fontReady(font) {
  try {
    return document.fonts ? document.fonts.check(font) : true;
  } catch {
    return true;
  }
}

function centreText(ctx, text, size, color, glow, y = TABLE.height / 2) {
  const font = `800 ${size}px ${DISPLAY_FONT}`;
  // Until the web font arrives the text draws in a fallback; keep the two apart
  // in the cache so the real face replaces it as soon as it's ready.
  const ready = fontReady(font);
  ctx.save();
  ctx.font = font;
  const halfW = ctx.measureText(text).width / 2 + GLOW_MARGIN;
  ctx.restore();
  const sprite = cached(
    `text|${text}|${size}|${color}|${glow}|${ready}`,
    halfW,
    size * 0.7 + GLOW_MARGIN,
    (g) => {
      g.font = font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = color;
      g.shadowColor = color;
      g.shadowBlur = 20 * glow;
      g.fillText(text, 0, 0);
    },
  );
  blit(ctx, sprite, TABLE.width / 2, y);
}

/**
 * Draw one frame.
 * fx: { trail, shake, flash, flashPlayer } visual effects owned by the engine.
 * flip: turn the table round (online Player 2 sees their own paddle at the bottom).
 * theme: one of THEMES (colours and texture).
 */
export function render(
  ctx,
  state,
  view,
  cssWidth,
  cssHeight,
  fx,
  flip = false,
  theme = THEMES.neon,
) {
  const [bottomColor, topColor] = theme.players;
  // The page behind the canvas paints the arena (and its spotlight).
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  ctx.save();
  const shakeX = fx.shake > 0 ? (Math.random() - 0.5) * fx.shake : 0;
  const shakeY = fx.shake > 0 ? (Math.random() - 0.5) * fx.shake : 0;
  ctx.translate(view.offsetX + shakeX, view.offsetY + shakeY);
  ctx.scale(view.scale, view.scale);
  prepareCache(ctx, theme);

  ctx.save();
  if (flip) {
    ctx.translate(TABLE.width, TABLE.height);
    ctx.rotate(Math.PI);
  }
  const W = TABLE.width;
  const H = TABLE.height;
  const table = cached('table', W / 2 + GLOW_MARGIN, H / 2 + GLOW_MARGIN, (g) => {
    g.translate(-W / 2, -H / 2);
    drawTable(g, theme);
  });
  blit(ctx, table, W / 2, H / 2);
  drawTrail(ctx, fx.trail, theme);
  if (state.status !== STATUS.GOAL) {
    const half = PUCK_RADIUS + GLOW_MARGIN;
    const puck = cached('puck', half, half, (g) =>
      glowCircle(g, 0, 0, PUCK_RADIUS, theme.puck, 18 * theme.glow),
    );
    blit(ctx, puck, state.puck.x, state.puck.y);
  }
  const time = fx.time ?? 0;
  if (state.item) drawItem(ctx, state.item, theme, time);
  [bottomColor, topColor].forEach((color, i) => {
    const paddle = state.paddles[i];
    const r = paddleRadius(state, i);
    const half = r + GLOW_MARGIN;
    const sprite = cached(`paddle|${color}|${r.toFixed(1)}`, half, half, (g) =>
      drawPaddle(g, { x: 0, y: 0 }, color, theme, r),
    );
    blit(ctx, sprite, paddle.x, paddle.y);
    if (hasEffect(state, 'freeze', 1 - i)) {
      effectRing(ctx, paddle, r, POWER_UP_COLORS.freeze, true, time);
    }
    if (hasEffect(state, 'turbo', i))
      effectRing(ctx, paddle, r, POWER_UP_COLORS.turbo, false, time);
  });

  if (fx.flash > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.35, fx.flash);
    ctx.fillStyle = fx.flashPlayer === 1 ? topColor : bottomColor;
    ctx.beginPath();
    roundedRect(ctx, 0, 0, TABLE.width, TABLE.height, 18);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore(); // end of the (maybe flipped) table; text below is always upright

  if (state.status === STATUS.COUNTDOWN) {
    const n = Math.ceil(state.timer);
    centreText(ctx, n > 0 ? String(n) : 'GO', 116, theme.text, theme.glow);
  } else if (state.status === STATUS.GOAL) {
    const color = state.lastScorer === 0 ? bottomColor : topColor;
    centreText(ctx, 'GOAL!', 88, color, Math.max(theme.glow, 0.4));
  } else if (state.announce) {
    // "Big paddle!" in the colour of whoever picked it up.
    const { type, player } = state.announce;
    const color = player === 0 ? bottomColor : topColor;
    const label = `${POWER_UPS[type].label}!`;
    centreText(ctx, label, 40, color, Math.max(theme.glow, 0.5), TABLE.height / 2 + 90);
  }

  ctx.restore();
}
