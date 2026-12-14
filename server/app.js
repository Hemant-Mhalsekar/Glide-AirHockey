// The game server: an HTTP server plus Socket.io.
// For phone controllers it only relays: phone input -> host, host feedback -> phone.
// The host's browser runs the physics, so there is no game state here.

import http from 'node:http';
import os from 'node:os';
import express from 'express';
import { Server } from 'socket.io';
import { EVENTS, MAX_INPUTS_PER_SECOND } from '@glide/shared/events.js';
import { createRoomStore } from './rooms.js';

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
 * Returns { app, server, io, rooms } so tests can start it on any port.
 */
export function createGameServer({ clientOrigin = '*' } = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: clientOrigin === '*' ? true : clientOrigin.split(',') },
  });
  const rooms = createRoomStore();

  app.get('/', (_req, res) => res.type('text').send('Glide game server is running.'));
  app.get('/health', (_req, res) => res.json({ ok: true, rooms: rooms.size() }));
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
      let input = null;
      if (msg) {
        const x = clamp01(msg.x);
        const y = clamp01(msg.y);
        if (x === null || y === null) return;
        input = { x, y };
      }
      io.to(found.room.hostId).volatile.emit(EVENTS.PAD_INPUT, { seat: found.seat, input });
    });

    socket.on('disconnect', () => {
      closeRoom(rooms.findHosted(socket.id));
      const found = rooms.padDisconnected(socket.id);
      if (found) {
        io.to(found.room.hostId).emit(EVENTS.PAD_INPUT, { seat: found.seat, input: null });
        sendSeats(found.room);
      }
    });
  });

  return { app, server, io, rooms };
}
