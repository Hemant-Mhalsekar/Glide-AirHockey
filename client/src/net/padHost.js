// The laptop side of phone controllers: opens a room on the server,
// keeps the latest input from each phone and sends feedback back to them.

import { EVENTS, SEAT_COUNT } from '@glide/shared/events.js';
import { connect } from './socket.js';
import { LUNGE_MS } from '../game/padMapping.js';

/**
 * onChange({ status, code, seats, error }) fires whenever any of those change.
 * status: 'connecting' | 'ready' | 'error'
 * seats: [{ taken, connected }, ...]
 */
export function createPadHost(onChange) {
  const socket = connect();
  const inputs = Array.from({ length: SEAT_COUNT }, () => null); // latest { x, y } in 0..1 per seat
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

  socket.on('connect', () => {
    // A reconnect (e.g. the server restarted) needs a fresh room: the old one is gone.
    inputs.fill(null);
    openRoom();
  });
  socket.on('connect_error', () => {
    if (info.status !== 'ready') update({ status: 'error', error: 'unreachable' });
  });
  socket.on('disconnect', () => update({ status: 'connecting', code: null }));
  socket.on(EVENTS.HOST_SEATS, (seats) => update({ seats }));
  socket.on(EVENTS.PAD_INPUT, ({ seat, input }) => {
    if (!(seat >= 0 && seat < SEAT_COUNT)) return;
    inputs[seat] = input && { x: input.x, y: input.y };
    if (input?.lunge) lungeUntil[seat] = performance.now() + LUNGE_MS;
  });

  return {
    get info() {
      return info;
    },
    /** Swap who gets told about changes (the lobby, then the game screen). */
    listen(fn) {
      listener = fn;
      fn?.(info);
    },
    /** Latest input from a seat's phone, or null if no finger is down. */
    input(seat) {
      return inputs[seat];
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
      socket.emit(EVENTS.HOST_CLOSE);
      socket.close();
      listener = null;
    },
  };
}
