import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { io as connect } from 'socket.io-client';
import { createOnlineManager } from '../server/online.js';
import { createGameServer } from '../server/app.js';
import { EVENTS, ONLINE } from '../shared/events.js';
import { STATUS } from '../shared/game.js';
import { TABLE, PLAYER, COUNTDOWN_SECONDS, WIN_SCORE } from '../shared/constants.js';

/** A manager with a fake network: every message lands in `inbox[socketId]`. */
function setup() {
  const inbox = {};
  const online = createOnlineManager({
    send: (id, event, payload) => (inbox[id] ??= []).push({ event, payload }),
  });
  const last = (id, event) => inbox[id]?.filter((m) => m.event === event).at(-1)?.payload;
  const run = (seconds) => {
    for (let t = 0; t < seconds; t += 1 / 60) online.tick(1 / 60);
  };
  return { online, inbox, last, run };
}

function startedMatch() {
  const s = setup();
  const { code } = s.online.create('a');
  s.online.join(code, 'b');
  s.online.ready('a');
  s.online.ready('b');
  return { ...s, code, room: s.online.get(code) };
}

describe('online rooms', () => {
  it('pairs two players and starts when both are ready', () => {
    const { online, last } = setup();
    const created = online.create('a');
    expect(created).toMatchObject({ ok: true, seat: 0 });
    expect(online.join(created.code, 'b')).toMatchObject({ ok: true, seat: 1 });
    expect(online.join(created.code, 'c')).toEqual({ ok: false, reason: 'full' });

    online.ready('a');
    expect(last('b', EVENTS.ONLINE_LOBBY).phase).toBe('lobby');
    online.ready('b');
    expect(last('a', EVENTS.ONLINE_LOBBY).phase).toBe('playing');
  });

  it('runs the physics and sends both players snapshots', () => {
    const { run, last } = startedMatch();
    run(COUNTDOWN_SECONDS + 0.5);
    const snapA = last('a', EVENTS.ONLINE_STATE);
    const snapB = last('b', EVENTS.ONLINE_STATE);
    expect(snapA.status).toBe(STATUS.PLAYING);
    expect(snapB.tick).toBe(snapA.tick);
  });

  it('broadcasts about 30 snapshots a second', () => {
    const { run, inbox } = startedMatch();
    run(2);
    const count = inbox.a.filter((m) => m.event === EVENTS.ONLINE_STATE).length;
    expect(count).toBeGreaterThan(ONLINE.BROADCAST_HZ * 2 - 6);
    expect(count).toBeLessThan(ONLINE.BROADCAST_HZ * 2 + 6);
  });

  it('moves a paddle toward its input but keeps it in its own half', () => {
    const { online, run, last } = startedMatch();
    online.input('b', { x: 50, y: 650 }); // player 2 tries to cross into player 1's half
    run(1);
    const p = last('a', EVENTS.ONLINE_STATE).paddles[PLAYER.TOP];
    expect(p.x).toBeCloseTo(50, 0);
    expect(p.y).toBeLessThan(TABLE.height / 2);
  });

  it('ignores junk input', () => {
    const { online, room } = startedMatch();
    online.input('a', { x: 'lots', y: NaN });
    expect(room.players[0].input).toBe(null);
    online.input('a', { x: 1e9, y: -5 });
    expect(room.players[0].input).toEqual({ x: TABLE.width, y: 0 });
  });

  it('pauses when a player drops and resumes with a countdown when they return', () => {
    const { online, run, last, code, room } = startedMatch();
    run(COUNTDOWN_SECONDS + 0.5);
    const token = room.players[1].token;
    online.disconnect('b');
    run(0.2);
    expect(last('a', EVENTS.ONLINE_STATE).status).toBe(STATUS.PAUSED);
    expect(last('a', EVENTS.ONLINE_STATE).dropped).toEqual([false, true]);

    expect(online.join(code, 'b2', token)).toMatchObject({ ok: true, seat: 1 });
    run(0.2);
    expect(last('b2', EVENTS.ONLINE_STATE).status).toBe(STATUS.COUNTDOWN);
  });

  it('gives the win to the other player if someone stays away too long', () => {
    const { online, run, last } = startedMatch();
    run(COUNTDOWN_SECONDS + 0.5);
    online.disconnect('a');
    run(ONLINE.RECONNECT_GRACE_S + 1);
    const snap = last('b', EVENTS.ONLINE_STATE);
    expect(snap.status).toBe(STATUS.OVER);
    expect(snap.winner).toBe(PLAYER.TOP);
  });

  it('starts a rematch only when both vote', () => {
    const { online, run, room, last } = startedMatch();
    room.game.status = STATUS.OVER;
    room.game.score = [WIN_SCORE, 3];
    online.rematch('a');
    expect(room.game.status).toBe(STATUS.OVER);
    online.rematch('b');
    run(0.1);
    expect(last('a', EVENTS.ONLINE_STATE).score).toEqual([0, 0]);
  });

  it('sends the other player back to the lobby when someone leaves', () => {
    const { online, last, room } = startedMatch();
    online.leave('b');
    expect(room.phase).toBe('lobby');
    expect(last('a', EVENTS.ONLINE_LOBBY).players[1].joined).toBe(false);
  });

  it("uses the room creator's power-up choice and sends pickups in snapshots", () => {
    const { online, run, last } = setup();
    const { code } = online.create('a', { powerUps: true });
    online.join(code, 'b');
    expect(last('b', EVENTS.ONLINE_LOBBY).powerUps).toBe(true);
    online.ready('a');
    online.ready('b');
    // Keep the puck moving so the stall rule doesn't reset the table.
    const room = online.get(code);
    run(COUNTDOWN_SECONDS + 0.1);
    room.game.puck.vx = 400;
    let item = null;
    for (let t = 0; t < 12 && !item; t += 0.5) {
      room.game.puck.vx = room.game.puck.vx >= 0 ? 400 : -400;
      run(0.5);
      item = last('a', EVENTS.ONLINE_STATE).item;
    }
    expect(last('a', EVENTS.ONLINE_STATE).powerUps).toBe(true);
    expect(item).toMatchObject({ type: expect.any(String) });
  });

  it('has power-ups off unless asked for', () => {
    const { online, last } = setup();
    online.create('a');
    expect(last('a', EVENTS.ONLINE_LOBBY).powerUps).toBe(false);
  });

  it('deletes rooms nobody is in', () => {
    const { online, run } = setup();
    online.create('a');
    online.disconnect('a');
    run(ONLINE.EMPTY_ROOM_TTL_S + 1);
    expect(online.size()).toBe(0);
  });
});

describe('online over sockets', () => {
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

  const client = () => {
    const s = connect(url, { transports: ['websocket'], forceNew: true });
    sockets.push(s);
    return s;
  };

  it('plays a real match: both sockets receive matching snapshots', async () => {
    const a = client();
    const b = client();
    const created = await new Promise((r) => a.emit(EVENTS.ONLINE_CREATE, r));
    const joined = await new Promise((r) => b.emit(EVENTS.ONLINE_JOIN, { code: created.code }, r));
    expect(joined.seat).toBe(1);

    const snaps = { a: [], b: [] };
    a.on(EVENTS.ONLINE_STATE, (s) => snaps.a.push(s));
    b.on(EVENTS.ONLINE_STATE, (s) => snaps.b.push(s));
    a.emit(EVENTS.ONLINE_READY);
    b.emit(EVENTS.ONLINE_READY);

    await new Promise((r) => setTimeout(r, 400));
    expect(snaps.a.length).toBeGreaterThan(5);
    expect(snaps.a.at(-1).status).toBe(STATUS.COUNTDOWN);
    const lastA = snaps.a.at(-1);
    const sameTick = snaps.b.find((s) => s.tick === lastA.tick);
    expect(sameTick?.puck).toEqual(lastA.puck);
  });
});
