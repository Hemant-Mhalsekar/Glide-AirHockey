// The game loop: read input, step physics at a fixed 120 Hz, draw.
// Game state lives here in a plain object, never in React state.

import { STEP, MAX_PUCK_SPEED, PADDLE_MAX_SPEED, PLAYER, TABLE } from '@glide/shared/constants.js';
import { createGame, updateGame, pauseGame, resumeGame, STATUS } from '@glide/shared/game.js';
import { speedOf, movePaddle } from '@glide/shared/physics.js';
import { paddleRadius, speedFactor } from '@glide/shared/powerups.js';
import { createBot, mirrorState, unmirrorInput } from '@glide/shared/bot.js';
import { createInput } from './input.js';
import { render, computeView } from './render.js';
import { getTheme } from './themes.js';
import { padToTable } from './padMapping.js';
import * as audio from './audio.js';
import { getSettings } from '../settings.js';

// ?debug in the address: record recent frames for measuring smoothness (see tests/perf).
const DEBUG =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug');

const MAX_FRAME_TIME = 0.25; // seconds; avoids a huge catch-up after a background tab
const TRAIL_LENGTH = 10;

/**
 * callbacks: { onScore(score), onStatus(status), onOver(winner, score), onEvent(event),
 *   onView(tableRect), onEffects(effects),
 *   onDropped(droppedBySeat, secondsLeft) (online only) }
 * React uses these to show the scoreboard and menus; they fire only on change.
 * onEvent gets { type: 'hit', player, strength, speed } | { type: 'goal', scorer, score }
 *   | { type: 'over', winner, score }.
 * options:
 *   mode: 'local' | 'bot' | 'pad' | 'online' | 'demo' (computer vs computer, for screenshots)
 *   difficulty: 'easy' | 'medium' | 'hard' (the computer, in 'bot' mode or an empty phone seat)
 *   padHost: phone-controller connection, in 'pad' mode
 *   onlineClient: connection to an online match, in 'online' mode. The server runs the
 *     physics; this engine only draws its snapshots and predicts this player's own paddle.
 */
export function createEngine(
  canvas,
  callbacks = {},
  { mode = 'local', difficulty = 'medium', padHost = null, onlineClient = null } = {},
) {
  const ctx = canvas.getContext('2d');
  // Power-ups follow the player's setting (online, the server decides).
  const newGame = () =>
    createGame({
      powerUps: getSettings().powerUps,
      seed: Math.floor(Math.random() * 2 ** 32),
    });
  let state = newGame();
  const online = mode === 'online' && onlineClient;
  const mySeat = online ? onlineClient.info.seat : null;
  const flip = mySeat === PLAYER.TOP; // online Player 2 sees the table turned round
  let ownPaddle = null; // online: where this player's paddle is drawn, without waiting for the server
  let sentTarget = null;
  let lastDropKey = '';
  let view = { scale: 1, offsetX: 0, offsetY: 0 };
  let cssWidth = 0;
  let cssHeight = 0;
  let rafId = null;
  let lastTime = null;
  let accumulator = 0;
  let lastScore = '';
  let lastEffects = '';
  let lastStatus = null;
  let lastCountdown = null;
  const fx = { trail: [], shake: 0, flash: 0, flashPlayer: PLAYER.BOTTOM };

  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left - view.offsetX) / view.scale;
    const y = (clientY - rect.top - view.offsetY) / view.scale;
    return flip ? { x: TABLE.width - x, y: TABLE.height - y } : { x, y };
  }

  // In phone mode, the computer plays Player 2 until a second phone joins.
  const bot = mode === 'bot' || mode === 'pad' || mode === 'demo' ? createBot(difficulty) : null;
  const bottomBot = mode === 'demo' ? createBot('medium') : null;
  const input = createInput(canvas, toLogical, { twoPlayer: mode === 'local' });
  // Online, a pointer controls this player's own paddle, wherever they sit.
  const myInput = () => input.read(state)[PLAYER.BOTTOM];

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cssWidth = rect.width;
    cssHeight = rect.height;
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view = computeView(cssWidth, cssHeight);
    // Where the table sits on screen, so the side panels can line up with it.
    callbacks.onView?.({
      left: view.offsetX,
      top: view.offsetY,
      width: TABLE.width * view.scale,
      height: TABLE.height * view.scale,
      canvasWidth: cssWidth,
      canvasHeight: cssHeight,
    });
    draw();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);

  function nearestPaddle() {
    const [a, b] = state.paddles;
    const { x, y } = state.puck;
    return Math.hypot(a.x - x, a.y - y) <= Math.hypot(b.x - x, b.y - y)
      ? PLAYER.BOTTOM
      : PLAYER.TOP;
  }

  function handleEvents(events) {
    const speed = speedOf(state.puck);
    const strength = Math.min(1, speed / MAX_PUCK_SPEED);
    for (const e of events) {
      switch (e) {
        case 'hit':
          audio.playHit(Math.max(0.2, strength));
          callbacks.onEvent?.({ type: 'hit', player: nearestPaddle(), strength, speed });
          break;
        case 'wall':
          audio.playWall(strength);
          break;
        case 'goal':
          audio.playGoal();
          fx.shake = 14;
          fx.flash = 0.6;
          fx.flashPlayer = state.lastScorer ?? PLAYER.BOTTOM;
          fx.trail.length = 0;
          callbacks.onEvent?.({ type: 'goal', scorer: state.lastScorer, score: [...state.score] });
          break;
        case 'over':
          audio.playWin();
          callbacks.onEvent?.({ type: 'over', winner: state.winner, score: [...state.score] });
          break;
        case 'stall':
          fx.trail.length = 0;
          break;
        case 'powerup':
          audio.playPowerUp();
          break;
        case 'powerup-spawn':
          audio.playPowerUpAppear();
          break;
        default:
          break;
      }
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
    if (online && state.dropped) {
      // Tell the screen when the other player drops or comes back (and the seconds left).
      const key = `${state.dropped.join()}|${Math.ceil(state.graceLeft ?? 0)}`;
      if (key !== lastDropKey) {
        lastDropKey = key;
        callbacks.onDropped?.(state.dropped, Math.ceil(state.graceLeft ?? 0));
      }
    }
    // Running power-ups, about once a second, for the side panels.
    const effects = state.effects ?? [];
    const effectsKey = effects.map((e) => `${e.type}${e.player}${Math.ceil(e.timeLeft)}`).join();
    if (effectsKey !== lastEffects) {
      lastEffects = effectsKey;
      callbacks.onEffects?.(
        effects.map((e) => ({ type: e.type, player: e.player, timeLeft: e.timeLeft })),
      );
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
    if (padHost) {
      for (const seat of [PLAYER.BOTTOM, PLAYER.TOP]) {
        if (padHost.hasPhone(seat)) {
          inputs[seat] = padToTable(seat, padHost.input(seat), padHost.lunging(seat));
        }
      }
    }
    const topIsPhone = padHost?.seatTaken(PLAYER.TOP);
    if (bot && !topIsPhone) inputs[PLAYER.TOP] = bot.update(state, dt);
    if (bottomBot) inputs[PLAYER.BOTTOM] = unmirrorInput(bottomBot.update(mirrorState(state), dt));
    const events = updateGame(state, inputs, dt);
    if (events.length) handleEvents(events);
    if (state.status === STATUS.PLAYING) {
      fx.trail.push({ x: state.puck.x, y: state.puck.y });
      if (fx.trail.length > TRAIL_LENGTH) fx.trail.shift();
    }
  }

  /**
   * Online: build this frame's state from the server's snapshots, then draw this
   * player's own paddle where their mouse or finger has taken it (prediction), so it
   * never feels laggy. The puck and the other paddle come from the server, slightly
   * in the past, blended smoothly between snapshots (interpolation).
   */
  function onlineFrame(elapsed) {
    const snap = onlineClient.sample();
    if (!snap) return;
    const target = myInput();

    if (!ownPaddle || !target) {
      const server = snap.serverPaddles[mySeat];
      ownPaddle = { x: server.x, y: server.y, vx: 0, vy: 0 };
    }
    if (target && elapsed > 0) {
      // Predict with the same power-up effects the server applies (Big paddle, Freeze).
      ownPaddle.radius = paddleRadius(snap, mySeat);
      const maxSpeed = PADDLE_MAX_SPEED * speedFactor(snap, mySeat);
      movePaddle(ownPaddle, mySeat, { ...target, maxSpeed }, elapsed);
    }

    if (target && (!sentTarget || target.x !== sentTarget.x || target.y !== sentTarget.y)) {
      onlineClient.sendInput({ x: target.x, y: target.y });
      sentTarget = target;
    }

    const paddles = snap.paddles.map((p) => ({ ...p }));
    paddles[mySeat] = { ...ownPaddle };
    state = { ...state, ...snap, paddles };
    if (state.status === STATUS.PLAYING) {
      fx.trail.push({ x: state.puck.x, y: state.puck.y });
      if (fx.trail.length > TRAIL_LENGTH) fx.trail.shift();
    }
  }

  if (online) onlineClient.onEvents(handleEvents);

  // ?debug overlay: frames per second, slowest recent frame, and each phone's route/delay.
  const perf = { frames: 0, since: performance.now(), fps: 0, worst: 0, worstNow: 0, last: null };
  function drawDebug(now) {
    perf.frames++;
    if (perf.last !== null) perf.worstNow = Math.max(perf.worstNow, now - perf.last);
    perf.last = now;
    if (now - perf.since >= 1000) {
      perf.fps = Math.round((perf.frames * 1000) / (now - perf.since));
      perf.worst = perf.worstNow;
      perf.frames = 0;
      perf.worstNow = 0;
      perf.since = now;
    }
    const lines = [`${perf.fps} fps · slowest frame ${perf.worst.toFixed(0)} ms`];
    if (padHost) {
      for (const seat of [PLAYER.BOTTOM, PLAYER.TOP]) {
        if (!padHost.hasPhone(seat)) continue;
        const st = padHost.stats(seat);
        lines.push(`P${seat + 1} phone: ${st.link} · smoothing ${st.delayMs.toFixed(0)} ms`);
      }
    }
    ctx.save();
    ctx.font = '12px ui-monospace, Menlo, monospace';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(8, cssHeight - 12 - lines.length * 16, 260, lines.length * 16 + 6);
    ctx.fillStyle = '#a7f3d0';
    lines.forEach((l, i) => ctx.fillText(l, 14, cssHeight - 14 - (lines.length - 1 - i) * 16));
    ctx.restore();
  }

  function draw() {
    if (!cssWidth) return;
    const { effects, trail, theme } = getSettings();
    // Settings can turn off screen shake / goal flash and the puck trail.
    const shown = {
      ...fx,
      shake: effects ? fx.shake : 0,
      flash: effects ? fx.flash : 0,
      trail: trail ? fx.trail : [],
    };
    render(ctx, state, view, cssWidth, cssHeight, shown, flip, getTheme(theme));
    if (DEBUG) drawDebug(performance.now());
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const t = now / 1000;
    const elapsed = lastTime === null ? 0 : Math.min(t - lastTime, MAX_FRAME_TIME);
    lastTime = t;

    if (online) {
      onlineFrame(elapsed);
    } else if (state.status !== STATUS.PAUSED) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        step(STEP);
        accumulator -= STEP;
      }
    }

    fx.time = (fx.time ?? 0) + elapsed;
    fx.shake = Math.max(0, fx.shake - elapsed * 40);
    fx.flash = Math.max(0, fx.flash - elapsed * 1.5);
    if (state.status !== STATUS.PLAYING && fx.trail.length) fx.trail.shift();

    notify();
    draw();
    if (DEBUG) {
      const d = (window.__glideDebug ??= { frames: [] });
      d.frames.push({
        t: now,
        status: state.status,
        paddles: state.paddles.map((p) => ({ x: p.x, y: p.y })),
      });
      if (d.frames.length > 3000) d.frames.shift();
    }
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
      if (!online) pauseGame(state); // online matches can't be paused by one player
    },
    resume() {
      if (online) return;
      resumeGame(state);
      accumulator = 0;
    },
    togglePause() {
      if (state.status === STATUS.PAUSED) this.resume();
      else this.pause();
    },
    restart() {
      if (online) return; // online rematches go through the server
      state = newGame();
      bot?.reset();
      bottomBot?.reset();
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
      if (online) onlineClient.onEvents(null);
    },
  };
}
