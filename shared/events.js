// Socket event names, shared by the browser and the server so they can't drift apart.

export const EVENTS = {
  // Host (the laptop or TV showing the table)
  HOST_CREATE: 'host:create', // host -> server: open a room; reply { code }
  HOST_SEATS: 'host:seats', // server -> host: which seats have a phone
  HOST_CLOSE: 'host:close', // host -> server: close the room

  // Phone pads
  PAD_JOIN: 'pad:join', // pad -> server: { code, token? }; reply { ok, seat, token } or { ok: false, reason }
  PAD_INPUT: 'pad:input', // pad -> server -> host: { x, y, t, lunge? } (x, y from 0 to 1), { up: true, t }, or null
  PAD_SIGNAL: 'pad:signal', // pad <-> server <-> host: direct-link (WebRTC) setup details
  PAD_FEEDBACK: 'pad:feedback', // host -> server -> pad: { kind: 'hit' | 'goal' | 'over' | 'state', ... }
  ROOM_CLOSED: 'room:closed', // server -> pads: the host left

  // Online 1v1 (the server runs the physics; both browsers only send paddle targets)
  ONLINE_CREATE: 'online:create', // { powerUps } -> server; reply { ok, code, seat: 0, token }
  ONLINE_JOIN: 'online:join', // { code, token? } -> server; reply { ok, code, seat, token } or { ok: false, reason }
  ONLINE_LOBBY: 'online:lobby', // server -> both: { players: [{ joined, connected, ready }], phase, powerUps }
  ONLINE_READY: 'online:ready', // -> server: this player is ready to start
  ONLINE_INPUT: 'online:input', // -> server: { x, y } paddle target in table units, or null
  ONLINE_STATE: 'online:state', // server -> both, 30 times a second: a snapshot of the match
  ONLINE_EVENTS: 'online:events', // server -> both: ['hit', 'wall', 'goal', ...] for sounds and effects
  ONLINE_REMATCH: 'online:rematch', // -> server: vote for a rematch
  ONLINE_LEAVE: 'online:leave', // -> server: leaving the room for good
};

export const ONLINE = {
  BROADCAST_HZ: 30, // state snapshots per second
  INTERPOLATION_DELAY_MS: 100, // clients draw the puck this far in the past, between two snapshots
  RECONNECT_GRACE_S: 15, // a dropped player has this long to come back before forfeiting
  EMPTY_ROOM_TTL_S: 60, // a room with nobody connected is deleted after this long
};

export const ROOM_CODE_LENGTH = 5;
// No 0/O, 1/I/L, so codes are easy to read and type.
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const SEAT_COUNT = 2;
export const MAX_INPUTS_PER_SECOND = 90; // per phone; extra inputs are dropped
