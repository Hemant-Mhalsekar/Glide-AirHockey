// The laptop side of phone controllers: opens a room on the server,
// keeps the latest input from each phone and sends feedback back to them.

import { EVENTS, SEAT_COUNT } from '@glide/shared/events.js';
import { connect } from './socket.js';
import { LUNGE_MS } from '../game/padMapping.js';
import { createInputBuffer, GAP_SHARE } from './inputBuffer.js';
import { getSettings } from '../settings.js';
import { createHostLinks } from './directLink.js';

const DEBUG =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug');

/**
 * onChange({ status, code, seats, error }) fires whenever any of those change.
 * status: 'connecting' | 'ready' | 'error'
 * seats: [{ taken, connected }, ...]
 */
export function createPadHost(onChange) {
  const socket = connect();
  // Each phone's input goes through a jitter buffer, so uneven Wi-Fi timing
  // doesn't make the paddle stop and jump (see inputBuffer.js).
  const gapShare = () => GAP_SHARE[getSettings().padFeel] ?? GAP_SHARE.balanced;
  const buffers = Array.from({ length: SEAT_COUNT }, () => createInputBuffer({ gapShare }));
  const links = Array.from({ length: SEAT_COUNT }, () => 'server'); // 'direct' | 'server'
  const lungeUntil = Array.from({ length: SEAT_COUNT }, () => 0); // flick lunge end time per seat
  let info = {
    status: 'connecting',
    code: null,
    seats: Array.from({ length: SEAT_COUNT }, () => ({ taken: false })),
    error: null,
  };
  let listener = onChange;

  function update(patch) {
    info = { ...info, ...patch };
    listener?.(info);
  }

  function openRoom() {
    socket.emit(EVENTS.HOST_CREATE, ({ code }) => update({ status: 'ready', code, error: null }));
  }

  /** One message from a phone, whichever way it came (direct link or server). */
  function handleInput(seat, msg) {
    if (!(seat >= 0 && seat < SEAT_COUNT)) return;
    const now = performance.now();
    if (DEBUG)
      (window.__glideInputs ??= []).push({ seat, now, t: msg?.t, x: msg?.x, link: links[seat] });
    const t = Number.isFinite(msg?.t) ? msg.t : now; // older phones send no timestamp
    if (!msg || msg.up) {
      buffers[seat].push(t, null, now);
      return;
    }
    const x = Number(msg.x);
    const y = Number(msg.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    buffers[seat].push(t, { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) }, now);
    if (msg.lunge) lungeUntil[seat] = now + LUNGE_MS;
  }

  const hostLinks = createHostLinks(socket, {
    onInput: handleInput,
    onState: (seat, state) => {
      links[seat] = state;
    },
  });

  socket.on('connect', () => {
    // A reconnect (e.g. the server restarted) needs a fresh room: the old one is gone.
    buffers.forEach((b) => b.clear());
    hostLinks.close();
    openRoom();
  });
  socket.on('connect_error', () => {
    if (info.status !== 'ready') update({ status: 'error', error: 'unreachable' });
  });
  socket.on('disconnect', () => update({ status: 'connecting', code: null }));
  socket.on(EVENTS.HOST_SEATS, (seats) => {
    seats.forEach((s, i) => {
      if (!s.connected) {
        buffers[i].clear(); // a dropped phone lets go of its paddle
        links[i] = 'server';
      }
    });
    update({ seats });
  });
  socket.on(EVENTS.PAD_INPUT, ({ seat, input }) => handleInput(seat, input));

  return {
    get info() {
      return info;
    },
    /** Swap who gets told about changes (the lobby, then the game screen). */
    listen(fn) {
      listener = fn;
      fn?.(info);
    },
    /** This seat's phone input right now (smoothed), or null if no finger/tilt is active. */
    input(seat) {
      return buffers[seat].sample(performance.now());
    },
    /** For the debug overlay: how input reaches us and how much smoothing delay is used. */
    stats(seat) {
      return { link: links[seat], delayMs: buffers[seat].delay };
    },
    /** True while this seat's phone is doing a flick (the paddle lunges forward). */
    lunging(seat) {
      return performance.now() < lungeUntil[seat];
    },
    /** True if a phone is sitting in this seat and connected right now. */
    hasPhone(seat) {
      return Boolean(info.seats[seat]?.taken && info.seats[seat]?.connected);
    },
    /** True if a phone joined this seat at some point (even if it dropped). */
    seatTaken(seat) {
      return Boolean(info.seats[seat]?.taken);
    },
    feedback(msg) {
      socket.emit(EVENTS.PAD_FEEDBACK, msg);
    },
    close() {
      hostLinks.close();
      socket.emit(EVENTS.HOST_CLOSE);
      socket.close();
      listener = null;
    },
  };
}
