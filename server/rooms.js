// Room bookkeeping, with no sockets in it, so it is easy to test.
// A room has one host (the screen with the table) and two seats for phones.
// Each seated phone gets a secret token so it can take its seat back after a reconnect.

import { randomBytes } from 'node:crypto';
import { ROOM_CODE_LENGTH, ROOM_CODE_ALPHABET, SEAT_COUNT } from '@glide/shared/events.js';

export function createRoomStore({ random = Math.random } = {}) {
  const rooms = new Map(); // code -> room

  function newCode() {
    for (let attempt = 0; attempt < 1000; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
      }
      if (!rooms.has(code)) return code;
    }
    throw new Error('Could not find a free room code');
  }

  function create(hostId, now = Date.now()) {
    const code = newCode();
    const room = {
      code,
      hostId,
      seats: Array.from({ length: SEAT_COUNT }, () => null), // { socketId, token, connected }
      createdAt: now,
    };
    rooms.set(code, room);
    return room;
  }

  function get(code) {
    return rooms.get(String(code || '').toUpperCase()) ?? null;
  }

  /**
   * Seat a phone. A phone with a valid token gets its old seat back;
   * otherwise it gets the first free seat.
   */
  function join(code, socketId, token) {
    const room = get(code);
    if (!room) return { ok: false, reason: 'not-found' };

    if (token) {
      const seat = room.seats.findIndex((s) => s && s.token === token);
      if (seat !== -1) {
        room.seats[seat].socketId = socketId;
        room.seats[seat].connected = true;
        return { ok: true, room, seat, token };
      }
    }

    const seat = room.seats.findIndex((s) => s === null);
    if (seat === -1) return { ok: false, reason: 'full' };
    const newToken = randomBytes(12).toString('hex');
    room.seats[seat] = { socketId, token: newToken, connected: true };
    return { ok: true, room, seat, token: newToken };
  }

  /** Find the room and seat a phone socket is in. */
  function findPad(socketId) {
    for (const room of rooms.values()) {
      const seat = room.seats.findIndex((s) => s && s.socketId === socketId);
      if (seat !== -1) return { room, seat };
    }
    return null;
  }

  function findHosted(hostId) {
    for (const room of rooms.values()) if (room.hostId === hostId) return room;
    return null;
  }

  /** A phone dropped: keep its seat (it may come back), but mark it offline. */
  function padDisconnected(socketId) {
    const found = findPad(socketId);
    if (!found) return null;
    found.room.seats[found.seat].connected = false;
    return found;
  }

  /** The host left: the room is gone. Returns it so the caller can tell the phones. */
  function close(code) {
    const room = get(code);
    if (room) rooms.delete(room.code);
    return room;
  }

  /** Public view of a room's seats, for the host's lobby. */
  function seatSummary(room) {
    return room.seats.map((s) => (s ? { taken: true, connected: s.connected } : { taken: false }));
  }

  return {
    create,
    get,
    join,
    findPad,
    findHosted,
    padDisconnected,
    close,
    seatSummary,
    size: () => rooms.size,
  };
}
