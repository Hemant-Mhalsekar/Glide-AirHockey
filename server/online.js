// Online 1v1 rooms. The server is the single source of truth: it runs the shared
// physics for every room and sends both players snapshots. Browsers only send
// where they want their paddle to go.
//
// No sockets in here: the caller passes `send(socketId, event, payload)`,
// so this file is easy to test with a fake clock.

import { randomBytes } from 'node:crypto';
import { STEP, TABLE, COUNTDOWN_SECONDS, PLAYER } from '@glide/shared/constants.js';
import { createGame, updateGame, pauseGame, STATUS } from '@glide/shared/game.js';
import { EVENTS, ONLINE, ROOM_CODE_LENGTH, ROOM_CODE_ALPHABET } from '@glide/shared/events.js';

const BROADCAST_EVERY = 1 / ONLINE.BROADCAST_HZ;

function finite(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function createOnlineManager({ send, random = Math.random }) {
  const rooms = new Map(); // code -> room
  const bySocket = new Map(); // socketId -> { room, seat }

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

  function newPlayer(socketId) {
    return {
      socketId,
      token: randomBytes(12).toString('hex'),
      connected: true,
      ready: false,
      input: null,
      droppedFor: 0, // seconds since this player's connection dropped
      rematch: false,
    };
  }

  // ----- Messages -----

  function eachConnected(room, fn) {
    room.players.forEach((p, seat) => {
      if (p?.connected) fn(p, seat);
    });
  }

  function lobbyInfo(room) {
    return {
      code: room.code,
      phase: room.phase,
      powerUps: room.powerUps,
      players: room.players.map((p) =>
        p
          ? { joined: true, connected: p.connected, ready: p.ready, rematch: p.rematch }
          : { joined: false, connected: false, ready: false, rematch: false },
      ),
    };
  }

  function sendLobby(room) {
    const info = lobbyInfo(room);
    eachConnected(room, (p) => send(p.socketId, EVENTS.ONLINE_LOBBY, info));
  }

  function snapshot(room) {
    const g = room.game;
    return {
      t: room.clock * 1000, // server match time in ms
      tick: g.tick,
      status: g.status,
      timer: g.timer,
      score: [...g.score],
      winner: g.winner,
      lastScorer: g.lastScorer,
      puck: { x: g.puck.x, y: g.puck.y, vx: g.puck.vx, vy: g.puck.vy },
      paddles: g.paddles.map((p) => ({ x: p.x, y: p.y })),
      powerUps: g.powerUps,
      item: g.item && { ...g.item },
      effects: g.effects.map((e) => ({ ...e })),
      announce: g.announce && { ...g.announce },
      dropped: room.players.map((p) => Boolean(p && !p.connected)),
      graceLeft: Math.max(
        0,
        ONLINE.RECONNECT_GRACE_S - Math.max(...room.players.map((p) => (p ? p.droppedFor : 0))),
      ),
    };
  }

  function sendState(room) {
    const snap = snapshot(room);
    eachConnected(room, (p) => send(p.socketId, EVENTS.ONLINE_STATE, snap));
  }

  // ----- Room life cycle -----

  function startMatch(room) {
    room.game = createGame({
      firstServer: random() < 0.5 ? PLAYER.BOTTOM : PLAYER.TOP,
      powerUps: room.powerUps,
      seed: Math.floor(random() * 2 ** 32),
    });
    room.phase = 'playing';
    room.accumulator = 0;
    room.sinceBroadcast = BROADCAST_EVERY; // send the first snapshot right away
    for (const p of room.players) {
      p.rematch = false;
      p.input = null;
    }
    sendLobby(room);
  }

  /** options: { powerUps } chosen by the player who creates the room. */
  function create(socketId, options = {}) {
    leave(socketId); // one room per connection
    const room = {
      code: newCode(),
      powerUps: Boolean(options.powerUps),
      players: [newPlayer(socketId), null],
      phase: 'lobby', // 'lobby' | 'playing'
      game: null,
      clock: 0,
      accumulator: 0,
      sinceBroadcast: 0,
      emptyFor: 0,
    };
    rooms.set(room.code, room);
    bySocket.set(socketId, { room, seat: 0 });
    sendLobby(room);
    return { ok: true, code: room.code, seat: 0, token: room.players[0].token };
  }

  function join(code, socketId, token) {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room) return { ok: false, reason: 'not-found' };

    // Coming back after a dropped connection: same seat, same paddle.
    if (token) {
      const seat = room.players.findIndex((p) => p && p.token === token);
      if (seat !== -1) {
        const p = room.players[seat];
        if (p.socketId !== socketId) bySocket.delete(p.socketId);
        p.socketId = socketId;
        p.connected = true;
        p.droppedFor = 0;
        bySocket.set(socketId, { room, seat });
        resumeIfEveryoneBack(room);
        sendLobby(room);
        return { ok: true, code: room.code, seat, token: p.token };
      }
    }

    if (bySocket.get(socketId)?.room === room) {
      const { seat } = bySocket.get(socketId);
      return { ok: true, code: room.code, seat, token: room.players[seat].token };
    }

    const seat = room.players.findIndex((p) => p === null);
    if (seat === -1) return { ok: false, reason: 'full' };
    leave(socketId);
    room.players[seat] = newPlayer(socketId);
    bySocket.set(socketId, { room, seat });
    sendLobby(room);
    return { ok: true, code: room.code, seat, token: room.players[seat].token };
  }

  function ready(socketId) {
    const found = bySocket.get(socketId);
    if (!found || found.room.phase !== 'lobby') return;
    const { room, seat } = found;
    room.players[seat].ready = true;
    const allReady = room.players.every((p) => p && p.connected && p.ready);
    if (allReady) startMatch(room);
    else sendLobby(room);
  }

  function input(socketId, msg) {
    const found = bySocket.get(socketId);
    if (!found) return;
    const p = found.room.players[found.seat];
    if (!msg) {
      p.input = null;
      return;
    }
    const x = finite(msg.x);
    const y = finite(msg.y);
    if (x === null || y === null) return;
    // Physics clamps it to the player's half and caps the paddle's speed,
    // so a modified client can't teleport or cross the centre line.
    p.input = {
      x: Math.min(TABLE.width, Math.max(0, x)),
      y: Math.min(TABLE.height, Math.max(0, y)),
    };
  }

  function rematch(socketId) {
    const found = bySocket.get(socketId);
    if (!found) return;
    const { room, seat } = found;
    if (room.phase !== 'playing' || room.game?.status !== STATUS.OVER) return;
    room.players[seat].rematch = true;
    if (room.players.every((p) => p && p.connected && p.rematch)) startMatch(room);
    else sendLobby(room);
  }

  /** The player left on purpose: free the seat, send the other player back to the lobby. */
  function leave(socketId) {
    const found = bySocket.get(socketId);
    if (!found) return;
    bySocket.delete(socketId);
    const { room, seat } = found;
    room.players[seat] = null;
    room.phase = 'lobby';
    room.game = null;
    for (const p of room.players) {
      if (p) {
        p.ready = false;
        p.rematch = false;
      }
    }
    if (room.players.every((p) => p === null)) rooms.delete(room.code);
    else sendLobby(room);
  }

  /** The connection dropped: keep the seat for a while and pause the match. */
  function disconnect(socketId) {
    const found = bySocket.get(socketId);
    if (!found) return;
    bySocket.delete(socketId);
    const { room, seat } = found;
    const p = room.players[seat];
    p.connected = false;
    p.droppedFor = 0;
    p.input = null;
    if (room.phase === 'playing' && room.game.status !== STATUS.OVER) pauseGame(room.game);
    if (room.phase === 'lobby') p.ready = false;
    sendLobby(room);
    if (room.phase === 'playing') sendState(room);
  }

  function resumeIfEveryoneBack(room) {
    if (room.phase !== 'playing' || !room.game) return;
    if (!room.players.every((p) => p && p.connected)) return;
    if (room.game.status === STATUS.PAUSED) {
      // Give both players a moment: a fresh countdown, the puck stays where it was.
      room.game.status = STATUS.COUNTDOWN;
      room.game.statusBeforePause = null;
      room.game.timer = COUNTDOWN_SECONDS;
      room.game.puck.vx = 0;
      room.game.puck.vy = 0;
    }
  }

  // ----- The loop -----

  function stepRoom(room, dt) {
    const g = room.game;

    // A player who stays away too long forfeits.
    room.players.forEach((p, seat) => {
      if (p && !p.connected) {
        p.droppedFor += dt;
        if (p.droppedFor >= ONLINE.RECONNECT_GRACE_S && g.status !== STATUS.OVER) {
          g.status = STATUS.OVER;
          g.winner = seat === PLAYER.BOTTOM ? PLAYER.TOP : PLAYER.BOTTOM;
          eachConnected(room, (q) => send(q.socketId, EVENTS.ONLINE_EVENTS, ['over', 'forfeit']));
          sendLobby(room);
        }
      }
    });

    room.accumulator += dt;
    const events = [];
    let steps = 0;
    while (room.accumulator >= STEP && steps < 30) {
      const inputs = room.players.map((p) => (p?.connected ? p.input : null));
      events.push(...updateGame(g, inputs, STEP));
      room.accumulator -= STEP;
      room.clock += STEP;
      steps++;
    }
    if (steps === 30) room.accumulator = 0; // way behind (server stalled): don't spiral

    if (events.length) {
      eachConnected(room, (p) => send(p.socketId, EVENTS.ONLINE_EVENTS, events));
      if (events.includes('over')) sendLobby(room);
    }

    room.sinceBroadcast += dt;
    if (room.sinceBroadcast >= BROADCAST_EVERY) {
      room.sinceBroadcast = 0;
      sendState(room);
    }
  }

  /** Advance every room by dt seconds. Called by the server's timer. */
  function tick(dt) {
    for (const room of rooms.values()) {
      const anyoneHere = room.players.some((p) => p?.connected);
      if (!anyoneHere) {
        room.emptyFor += dt;
        if (room.emptyFor > ONLINE.EMPTY_ROOM_TTL_S) {
          for (const p of room.players) if (p) bySocket.delete(p.socketId);
          rooms.delete(room.code);
        }
        continue;
      }
      room.emptyFor = 0;
      if (room.phase === 'playing' && room.game) stepRoom(room, dt);
    }
  }

  return {
    create,
    join,
    ready,
    input,
    rematch,
    leave,
    disconnect,
    tick,
    size: () => rooms.size,
    get: (code) => rooms.get(code) ?? null,
  };
}
