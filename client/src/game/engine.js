// The game loop: read input, step physics at a fixed 120 Hz, draw.
// Game state lives here in a plain object, never in React state.

import { STEP, MAX_PUCK_SPEED, PLAYER } from '@glide/shared/constants.js';
import { createGame, updateGame, pauseGame, resumeGame, STATUS } from '@glide/shared/game.js';
import { speedOf } from '@glide/shared/physics.js';
import { createBot } from '@glide/shared/bot.js';
import { createInput } from './input.js';
import { render, computeView, COLORS } from './render.js';
import * as audio from './audio.js';

const MAX_FRAME_TIME = 0.25; // seconds; avoids a huge catch-up after a background tab
const TRAIL_LENGTH = 10;

/**
 * callbacks: { onScore(score), onStatus(status), onOver(winner, score) }
 * React uses these to show the scoreboard and menus; they fire only on change.
 * options: { mode: 'local' | 'bot', difficulty: 'easy' | 'medium' | 'hard' }
 */
export function createEngine(
  canvas,
  callbacks = {},
  { mode = 'local', difficulty = 'medium' } = {},
) {
  const ctx = canvas.getContext('2d');
  let state = createGame();
  let view = { scale: 1, offsetX: 0, offsetY: 0 };
  let cssWidth = 0;
  let cssHeight = 0;
  let rafId = null;
  let lastTime = null;
  let accumulator = 0;
  let lastScore = '';
  let lastStatus = null;
  let lastCountdown = null;
  const fx = { trail: [], shake: 0, flash: 0, flashColor: COLORS.bottom };

  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.offsetX) / view.scale,
      y: (clientY - rect.top - view.offsetY) / view.scale,
    };
  }

  const bot = mode === 'bot' ? createBot(difficulty) : null;
  const input = createInput(canvas, toLogical, { twoPlayer: !bot });

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cssWidth = rect.width;
    cssHeight = rect.height;
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view = computeView(cssWidth, cssHeight);
    draw();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);

  function handleEvents(events) {
    const strength = Math.min(1, speedOf(state.puck) / MAX_PUCK_SPEED);
    for (const e of events) {
      if (e === 'hit') audio.playHit(Math.max(0.2, strength));
      else if (e === 'wall') audio.playWall(strength);
      else if (e === 'goal') {
        audio.playGoal();
        fx.shake = 14;
        fx.flash = 0.6;
        fx.flashColor = state.lastScorer === PLAYER.BOTTOM ? COLORS.bottom : COLORS.top;
        fx.trail.length = 0;
      } else if (e === 'over') audio.playWin();
      else if (e === 'stall') fx.trail.length = 0;
    }
  }

  function notify() {
    const scoreKey = state.score.join(':');
    if (scoreKey !== lastScore) {
      lastScore = scoreKey;
      callbacks.onScore?.([...state.score]);
    }
    if (state.status !== lastStatus) {
      lastStatus = state.status;
      callbacks.onStatus?.(state.status);
      if (state.status === STATUS.OVER) callbacks.onOver?.(state.winner, [...state.score]);
    }
    if (state.status === STATUS.COUNTDOWN) {
      const n = Math.ceil(state.timer);
      if (n !== lastCountdown) {
        lastCountdown = n;
        audio.playTick();
      }
    } else {
      lastCountdown = null;
    }
  }

  function step(dt) {
    const inputs = input.read(state);
    if (bot) inputs[PLAYER.TOP] = bot.update(state, dt);
    const events = updateGame(state, inputs, dt);
    if (events.length) handleEvents(events);
    if (state.status === STATUS.PLAYING) {
      fx.trail.push({ x: state.puck.x, y: state.puck.y });
      if (fx.trail.length > TRAIL_LENGTH) fx.trail.shift();
    }
  }

  function draw() {
    if (!cssWidth) return;
    render(ctx, state, view, cssWidth, cssHeight, fx);
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const t = now / 1000;
    const elapsed = lastTime === null ? 0 : Math.min(t - lastTime, MAX_FRAME_TIME);
    lastTime = t;

    if (state.status !== STATUS.PAUSED) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        step(STEP);
        accumulator -= STEP;
      }
    }

    fx.shake = Math.max(0, fx.shake - elapsed * 40);
    fx.flash = Math.max(0, fx.flash - elapsed * 1.5);
    if (state.status !== STATUS.PLAYING && fx.trail.length) fx.trail.shift();

    notify();
    draw();
  }

  return {
    start() {
      if (rafId !== null) return;
      lastTime = null;
      rafId = requestAnimationFrame(frame);
    },
    stop() {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
    },
    pause() {
      pauseGame(state);
    },
    resume() {
      resumeGame(state);
      accumulator = 0;
    },
    togglePause() {
      if (state.status === STATUS.PAUSED) this.resume();
      else this.pause();
    },
    restart() {
      state = createGame();
      bot?.reset();
      accumulator = 0;
      fx.trail.length = 0;
      lastScore = '';
      lastStatus = null;
    },
    getState() {
      return state;
    },
    destroy() {
      this.stop();
      resizeObserver.disconnect();
      input.destroy();
    },
  };
}
