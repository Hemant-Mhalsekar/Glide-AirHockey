// Socket event names, shared by the browser and the server so they can't drift apart.

export const EVENTS = {
  // Host (the laptop or TV showing the table)
  HOST_CREATE: 'host:create', // host -> server: open a room; reply { code }
  HOST_SEATS: 'host:seats', // server -> host: which seats have a phone
  HOST_CLOSE: 'host:close', // host -> server: close the room

  // Phone pads
  PAD_JOIN: 'pad:join', // pad -> server: { code, token? }; reply { ok, seat, token } or { ok: false, reason }
  PAD_INPUT: 'pad:input', // pad -> server -> host: { x, y } from 0 to 1, or null when the finger lifts
  PAD_FEEDBACK: 'pad:feedback', // host -> server -> pad: { kind: 'hit' | 'goal' | 'over' | 'state', ... }
  ROOM_CLOSED: 'room:closed', // server -> pads: the host left
};

export const ROOM_CODE_LENGTH = 5;
// No 0/O, 1/I/L, so codes are easy to read and type.
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const SEAT_COUNT = 2;
export const MAX_INPUTS_PER_SECOND = 90; // per phone; extra inputs are dropped
