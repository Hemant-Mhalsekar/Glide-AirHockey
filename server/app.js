// The game server: an HTTP server plus Socket.io.
// For phone controllers it only relays: phone input -> host, host feedback -> phone.
// The host's browser runs the physics, so there is no game state here.

import http from 'node:http';
import os from 'node:os';
import express from 'express';
import { Server } from 'socket.io';
import { EVENTS, MAX_INPUTS_PER_SECOND } from '@glide/shared/events.js';
import { createRoomStore } from './rooms.js';
import { createOnlineManager } from './online.js';

/** IPv4 addresses of this machine on the local network (for QR codes in development). */
export function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) out.push(a.address);
    }
  }
  return out;
}

function clamp01(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null;
}

/**
 * clientOrigin: which website may connect ('*' in development).
 * simulatedJitterMs: for testing phone controllers; delays each relayed phone input by a
 *   random 0..this many ms (in order, like Wi-Fi). Leave at 0 in production.
 * simulatedLagMs: for testing online play on one machine; adds this much round-trip delay
 *   to online messages (half each way). Leave at 0 in production.
 * Returns { app, server, io, rooms, online } so tests can start it on any port.
 */
export function createGameServer({
  clientOrigin = '*',
  simulatedLagMs = 0,
  simulatedJitterMs = 0,
} = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: clientOrigin === '*' ? true : clientOrigin.split(',') },
  });
  const rooms = createRoomStore();
  const oneWayLag = Math.max(0, simulatedLagMs) / 2;
  const later = (fn) => (oneWayLag ? setTimeout(fn, oneWayLag) : fn());
  // Wi-Fi-like jitter for phone input: random delay, but never out of order.
  let jitterQueueEnd = 0;
  const jittered = (fn) => {
    if (!simulatedJitterMs) return fn();
    const now = performance.now();
    jitterQueueEnd = Math.max(jitterQueueEnd, now + Math.random() * simulatedJitterMs);
    setTimeout(fn, jitterQueueEnd - now);
  };

  // Online 1v1: the server runs the physics for every room at a fixed rate.
  const online = createOnlineManager({
    send: (socketId, event, payload) => later(() => io.to(socketId).emit(event, payload)),
  });
  let lastTick = performance.now();
  const loop = setInterval(() => {
    const now = performance.now();
    online.tick(Math.min(0.25, (now - lastTick) / 1000));
    lastTick = now;
  }, 1000 / 120);
  server.on('close', () => clearInterval(loop));

  app.get('/', (_req, res) => res.type('text').send('Glide game server is running.'));
  app.get('/health', (_req, res) =>
    res.json({ ok: true, rooms: rooms.size(), onlineRooms: online.size() }),
  );
  // The host page asks this in development so its QR code can point phones at the laptop's IP.
  app.get('/lan', (_req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.json({ addresses: lanAddresses() });
  });

  function sendSeats(room) {
    io.to(room.hostId).emit(EVENTS.HOST_SEATS, rooms.seatSummary(room));
  }

  function closeRoom(room) {
    if (!room) return;
    rooms.close(room.code);
    for (const seat of room.seats) {
      if (seat) io.to(seat.socketId).emit(EVENTS.ROOM_CLOSED);
    }
  }

  io.on('connection', (socket) => {
    let inputWindowStart = 0;
    let inputCount = 0;

    // ----- Host -----
    socket.on(EVENTS.HOST_CREATE, (reply) => {
      closeRoom(rooms.findHosted(socket.id)); // one room per host
      const room = rooms.create(socket.id);
      if (typeof reply === 'function') reply({ code: room.code });
      sendSeats(room);
    });

    socket.on(EVENTS.HOST_CLOSE, () => closeRoom(rooms.findHosted(socket.id)));

    socket.on(EVENTS.PAD_FEEDBACK, (msg) => {
      const room = rooms.findHosted(socket.id);
      if (!room || !msg || typeof msg !== 'object') return;
      const targets =
        Number.isInteger(msg.seat) && room.seats[msg.seat] ? [room.seats[msg.seat]] : room.seats;
      for (const seat of targets) {
        if (seat?.connected) io.to(seat.socketId).emit(EVENTS.PAD_FEEDBACK, msg);
      }
    });

    // ----- Phone pad -----
    socket.on(EVENTS.PAD_JOIN, (msg, reply) => {
      const result = rooms.join(msg?.code, socket.id, msg?.token);
      if (typeof reply !== 'function') return;
      if (!result.ok) {
        reply({ ok: false, reason: result.reason });
        return;
      }
      reply({ ok: true, seat: result.seat, token: result.token });
      sendSeats(result.room);
    });

    socket.on(EVENTS.PAD_INPUT, (msg) => {
      // Drop floods from a misbehaving client.
      const now = Date.now();
      if (now - inputWindowStart > 1000) {
        inputWindowStart = now;
        inputCount = 0;
      }
      if (++inputCount > MAX_INPUTS_PER_SECOND) return;

      const found = rooms.findPad(socket.id);
      if (!found) return;
      // Input is { x, y, t, lunge? } (a position), { up: true, t } (finger lifted),
      // or null (older phones). t is the phone's own timestamp, used to smooth timing.
      let input = null;
      if (msg) {
        if (msg.up === true) {
          input = { up: true };
        } else {
          const x = clamp01(msg.x);
          const y = clamp01(msg.y);
          if (x === null || y === null) return;
          input = { x, y };
          if (msg.lunge === true) input.lunge = true; // a flick of the phone (tilt mode)
        }
        if (Number.isFinite(msg.t)) input.t = msg.t;
      }
      // Flicks and finger-ups must arrive; plain positions may be dropped under load.
      const important = !input || input.up || input.lunge;
      const target = important ? io.to(found.room.hostId) : io.to(found.room.hostId).volatile;
      jittered(() => target.emit(EVENTS.PAD_INPUT, { seat: found.seat, input }));
    });

    // Direct-link setup (WebRTC): pass connection details between a phone and the laptop.
    // After that, input can travel straight between them over the Wi-Fi.
    socket.on(EVENTS.PAD_SIGNAL, (msg) => {
      if (!msg || typeof msg !== 'object') return;
      const signal = {};
      if (msg.description && typeof msg.description === 'object')
        signal.description = msg.description;
      if (msg.candidate && typeof msg.candidate === 'object') signal.candidate = msg.candidate;
      if (!signal.description && !signal.candidate) return;
      const pad = rooms.findPad(socket.id);
      if (pad) {
        io.to(pad.room.hostId).emit(EVENTS.PAD_SIGNAL, { ...signal, seat: pad.seat });
        return;
      }
      const room = rooms.findHosted(socket.id);
      const seat = room && Number.isInteger(msg.seat) ? room.seats[msg.seat] : null;
      if (seat?.connected) io.to(seat.socketId).emit(EVENTS.PAD_SIGNAL, signal);
    });

    // ----- Online 1v1 -----
    socket.on(EVENTS.ONLINE_CREATE, (options, reply) => {
      // Older clients send only the reply callback.
      if (typeof options === 'function') [reply, options] = [options, {}];
      const result = online.create(socket.id, { powerUps: options?.powerUps === true });
      if (typeof reply === 'function') reply(result);
    });

    socket.on(EVENTS.ONLINE_JOIN, (msg, reply) => {
      const result = online.join(msg?.code, socket.id, msg?.token);
      if (typeof reply === 'function') reply(result);
    });

    socket.on(EVENTS.ONLINE_READY, () => online.ready(socket.id));
    socket.on(EVENTS.ONLINE_REMATCH, () => online.rematch(socket.id));
    socket.on(EVENTS.ONLINE_LEAVE, () => online.leave(socket.id));

    let onlineInputs = 0;
    let onlineWindow = 0;
    socket.on(EVENTS.ONLINE_INPUT, (msg) => {
      const now = Date.now();
      if (now - onlineWindow > 1000) {
        onlineWindow = now;
        onlineInputs = 0;
      }
      if (++onlineInputs > MAX_INPUTS_PER_SECOND) return;
      later(() => online.input(socket.id, msg));
    });

    socket.on('disconnect', () => {
      online.disconnect(socket.id);
      closeRoom(rooms.findHosted(socket.id));
      const found = rooms.padDisconnected(socket.id);
      if (found) {
        io.to(found.room.hostId).emit(EVENTS.PAD_INPUT, { seat: found.seat, input: null });
        sendSeats(found.room);
      }
    });
  });

  return { app, server, io, rooms, online };
}
