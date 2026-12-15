import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { io as connect } from 'socket.io-client';
import { createRoomStore } from '../server/rooms.js';
import { createGameServer } from '../server/app.js';
import { EVENTS, ROOM_CODE_LENGTH } from '../shared/events.js';

describe('room store', () => {
  it('creates readable room codes', () => {
    const rooms = createRoomStore();
    const room = rooms.create('host-1');
    expect(room.code).toHaveLength(ROOM_CODE_LENGTH);
    expect(room.code).not.toMatch(/[01OIL]/);
  });

  it('seats two phones, then says full', () => {
    const rooms = createRoomStore();
    const { code } = rooms.create('host-1');
    expect(rooms.join(code, 'a').seat).toBe(0);
    expect(rooms.join(code, 'b').seat).toBe(1);
    expect(rooms.join(code, 'c')).toEqual({ ok: false, reason: 'full' });
  });

  it('accepts lowercase codes and rejects unknown ones', () => {
    const rooms = createRoomStore();
    const { code } = rooms.create('host-1');
    expect(rooms.join(code.toLowerCase(), 'a').ok).toBe(true);
    expect(rooms.join('ZZZZZ', 'b')).toEqual({ ok: false, reason: 'not-found' });
  });

  it('gives a phone its seat back with its token after a reconnect', () => {
    const rooms = createRoomStore();
    const { code } = rooms.create('host-1');
    rooms.join(code, 'a');
    const second = rooms.join(code, 'b');
    rooms.padDisconnected('b');
    rooms.join(code, 'c'); // can't take seat 1: it is kept for 'b'
    const back = rooms.join(code, 'b-again', second.token);
    expect(back.seat).toBe(1);
    expect(rooms.get(code).seats[1].connected).toBe(true);
  });
});

describe('game server', () => {
  let server;
  let url;
  const sockets = [];

  beforeAll(async () => {
    ({ server } = createGameServer());
    await new Promise((resolve) => server.listen(0, resolve));
    url = `http://localhost:${server.address().port}`;
  });

  afterAll(async () => {
    for (const s of sockets) s.close();
    await new Promise((resolve) => server.close(resolve));
  });

  function client() {
    const s = connect(url, { transports: ['websocket'], forceNew: true });
    sockets.push(s);
    return s;
  }

  const ask = (socket, event, payload) =>
    new Promise((resolve) =>
      payload === undefined ? socket.emit(event, resolve) : socket.emit(event, payload, resolve),
    );
  const next = (socket, event) => new Promise((resolve) => socket.once(event, resolve));

  it('relays phone input to the host and host feedback to the phone', async () => {
    const host = client();
    const { code } = await ask(host, EVENTS.HOST_CREATE);
    expect(code).toHaveLength(ROOM_CODE_LENGTH);

    const pad1 = client();
    const pad2 = client();
    const seatsUpdate = next(host, EVENTS.HOST_SEATS);
    const j1 = await ask(pad1, EVENTS.PAD_JOIN, { code });
    await seatsUpdate;
    const j2 = await ask(pad2, EVENTS.PAD_JOIN, { code });
    expect([j1.seat, j2.seat]).toEqual([0, 1]);

    const got = next(host, EVENTS.PAD_INPUT);
    pad2.emit(EVENTS.PAD_INPUT, { x: 0.25, y: 2 }); // y is out of range and gets clamped
    expect(await got).toEqual({ seat: 1, input: { x: 0.25, y: 1 } });

    // A flick (tilt mode) arrives with a lunge flag; junk flags are dropped.
    const flick = next(host, EVENTS.PAD_INPUT);
    pad1.emit(EVENTS.PAD_INPUT, { x: 0.5, y: 0.5, lunge: true });
    expect(await flick).toEqual({ seat: 0, input: { x: 0.5, y: 0.5, lunge: true } });
    const plain = next(host, EVENTS.PAD_INPUT);
    pad1.emit(EVENTS.PAD_INPUT, { x: 0.5, y: 0.5, lunge: 'yes' });
    expect(await plain).toEqual({ seat: 0, input: { x: 0.5, y: 0.5 } });

    const fb = next(pad1, EVENTS.PAD_FEEDBACK);
    host.emit(EVENTS.PAD_FEEDBACK, { seat: 0, kind: 'hit' });
    expect(await fb).toEqual({ seat: 0, kind: 'hit' });
  });

  it('tells the phones when the host leaves', async () => {
    const host = client();
    const { code } = await ask(host, EVENTS.HOST_CREATE);
    const pad = client();
    await ask(pad, EVENTS.PAD_JOIN, { code });
    const closed = next(pad, EVENTS.ROOM_CLOSED);
    host.close();
    await closed;
    const again = await ask(client(), EVENTS.PAD_JOIN, { code });
    expect(again).toEqual({ ok: false, reason: 'not-found' });
  });
});
