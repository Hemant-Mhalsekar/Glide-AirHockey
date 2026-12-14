// The browser side of online 1v1: joins a room, sends where this player's paddle
// should go, and keeps recent server snapshots so the game can be drawn smoothly
// a little in the past (interpolation).

import { EVENTS, ONLINE } from '@glide/shared/events.js';
import { connect } from './socket.js';

const SNAPSHOTS_KEPT = 40;
const OFFSET_WINDOW_MS = 2000; // how far back to look when estimating the clock offset
const MAX_EXTRAPOLATE_MS = 60; // if snapshots are late, guess ahead this far at most
const INPUT_INTERVAL_MS = 16; // send the paddle target at most ~60 times a second

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function tokenKey(code) {
  return `glide:online:${code}`;
}

function readToken(code) {
  try {
    return sessionStorage.getItem(tokenKey(code));
  } catch {
    return null;
  }
}

function saveToken(code, token) {
  try {
    sessionStorage.setItem(tokenKey(code), token);
  } catch {
    // Without storage, a reload can't reclaim the seat; the rest still works.
  }
}

/**
 * onChange(info) fires when connection, room or lobby details change.
 * info: { connection: 'connecting' | 'online' | 'offline' | 'unreachable',
 *         code, seat, error, lobby: { phase, players } }
 */
export function createOnlineClient(onChange) {
  const socket = connect();
  let listener = onChange;
  let eventListener = null;
  let info = { connection: 'connecting', code: null, seat: null, error: null, lobby: null };
  let token = null;
  const snapshots = []; // { t (server ms), snap }
  const offsets = []; // { at (local ms), value (local - server ms) }
  let pendingInput;

  function update(patch) {
    info = { ...info, ...patch };
    listener?.(info);
  }

  function afterJoin(res) {
    if (!res?.ok) {
      update({ error: res?.reason ?? 'not-found' });
      return res;
    }
    token = res.token;
    saveToken(res.code, res.token);
    update({ code: res.code, seat: res.seat, error: null });
    return res;
  }

  socket.on('connect', () => {
    update({ connection: 'online' });
    // Back after a dropped connection: reclaim the same seat.
    if (info.code && token) {
      socket.emit(EVENTS.ONLINE_JOIN, { code: info.code, token }, afterJoin);
    }
  });
  socket.on('disconnect', () => update({ connection: 'offline' }));
  socket.on('connect_error', () => {
    if (info.connection !== 'online') update({ connection: 'unreachable' });
  });
  socket.on(EVENTS.ONLINE_LOBBY, (lobby) => {
    if (lobby.phase === 'playing' && info.lobby?.phase !== 'playing') snapshots.length = 0;
    update({ lobby });
  });
  socket.on(EVENTS.ONLINE_EVENTS, (events) => eventListener?.(events));
  socket.on(EVENTS.ONLINE_STATE, (snap) => {
    const now = performance.now();
    snapshots.push({ t: snap.t, snap });
    if (snapshots.length > SNAPSHOTS_KEPT) snapshots.shift();
    offsets.push({ at: now, value: now - snap.t });
    while (offsets.length && now - offsets[0].at > OFFSET_WINDOW_MS) offsets.shift();
  });

  // Send the newest paddle target on a steady beat, not on every mouse event.
  const inputTimer = setInterval(() => {
    if (pendingInput === undefined || !socket.connected) return;
    socket.emit(EVENTS.ONLINE_INPUT, pendingInput);
    pendingInput = undefined;
  }, INPUT_INTERVAL_MS);

  /**
   * The match as it was INTERPOLATION_DELAY_MS ago, blended between the two
   * snapshots around that moment. Returns null before the first snapshot.
   */
  function sample() {
    if (!snapshots.length) return null;
    const latest = snapshots[snapshots.length - 1].snap;
    // The fastest-arriving recent snapshot tells us the clock offset best.
    const offset = Math.min(...offsets.map((o) => o.value));
    const renderT = performance.now() - offset - ONLINE.INTERPOLATION_DELAY_MS;

    let a = null;
    let b = null;
    for (let i = snapshots.length - 1; i >= 0; i--) {
      if (snapshots[i].t <= renderT) {
        a = snapshots[i];
        b = snapshots[i + 1] ?? null;
        break;
      }
    }

    let puck;
    let paddles;
    if (a && b) {
      const t = (renderT - a.t) / (b.t - a.t || 1);
      const jump = Math.hypot(b.snap.puck.x - a.snap.puck.x, b.snap.puck.y - a.snap.puck.y);
      // A big jump means a reset (goal, serve): don't slide the puck across the table.
      const k = jump > 150 ? 1 : t;
      puck = {
        x: lerp(a.snap.puck.x, b.snap.puck.x, k),
        y: lerp(a.snap.puck.y, b.snap.puck.y, k),
      };
      paddles = a.snap.paddles.map((p, i) => ({
        x: lerp(p.x, b.snap.paddles[i].x, t),
        y: lerp(p.y, b.snap.paddles[i].y, t),
      }));
    } else {
      // Ahead of the newest snapshot (it's late): guess ahead a little from its velocity.
      const base = a ?? snapshots[0];
      const ahead = a ? Math.min(MAX_EXTRAPOLATE_MS, renderT - base.t) / 1000 : 0;
      const moving = base.snap.status === 'playing';
      puck = {
        x: base.snap.puck.x + (moving ? base.snap.puck.vx * ahead : 0),
        y: base.snap.puck.y + (moving ? base.snap.puck.vy * ahead : 0),
      };
      paddles = base.snap.paddles.map((p) => ({ ...p }));
    }

    return {
      ...latest, // status, score, timer, winner... always from the newest snapshot
      puck: { ...latest.puck, x: puck.x, y: puck.y },
      paddles,
      serverPaddles: latest.paddles,
    };
  }

  return {
    get info() {
      return info;
    },
    listen(fn) {
      listener = fn;
      fn?.(info);
    },
    onEvents(fn) {
      eventListener = fn;
    },
    /** options: { powerUps } for the new room. */
    create(options = {}) {
      return new Promise((resolve) => {
        socket.emit(EVENTS.ONLINE_CREATE, options, (res) => resolve(afterJoin(res)));
      });
    },
    join(code) {
      const clean = String(code || '')
        .trim()
        .toUpperCase();
      return new Promise((resolve) => {
        socket.emit(EVENTS.ONLINE_JOIN, { code: clean, token: readToken(clean) }, (res) =>
          resolve(afterJoin(res)),
        );
      });
    },
    ready() {
      socket.emit(EVENTS.ONLINE_READY);
    },
    rematch() {
      socket.emit(EVENTS.ONLINE_REMATCH);
    },
    /** Where this player wants their paddle, in table units (or null to hold still). */
    sendInput(target) {
      pendingInput = target;
    },
    sample,
    hasState() {
      return snapshots.length > 0;
    },
    leave() {
      socket.emit(EVENTS.ONLINE_LEAVE);
      token = null;
      snapshots.length = 0;
      update({ code: null, seat: null, lobby: null, error: null });
    },
    close() {
      clearInterval(inputTimer);
      socket.emit(EVENTS.ONLINE_LEAVE);
      socket.close();
      listener = null;
      eventListener = null;
    },
  };
}
