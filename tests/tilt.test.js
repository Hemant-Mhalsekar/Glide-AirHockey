import { describe, it, expect } from 'vitest';
import {
  tiltToPad,
  smooth,
  createOneEuro,
  jolt,
  createFlickDetector,
  TILT_RANGE_SIDE,
  TILT_RANGE_FORWARD,
  FLICK_THRESHOLD,
  FLICK_COOLDOWN_MS,
} from '../client/src/game/tilt.js';
import { padToTable } from '../client/src/game/padMapping.js';
import { TABLE, PLAYER } from '../shared/constants.js';

const neutral = { beta: 40, gamma: 0 };

describe('tilt to pad position', () => {
  it('puts the neutral pose in the middle', () => {
    expect(tiltToPad(neutral, neutral)).toEqual({ x: 0.5, y: 0.5 });
  });

  it('moves right when the phone tilts right, and reaches the edge at the full range', () => {
    expect(tiltToPad({ beta: 40, gamma: TILT_RANGE_SIDE / 2 }, neutral).x).toBeCloseTo(0.75);
    expect(tiltToPad({ beta: 40, gamma: TILT_RANGE_SIDE }, neutral).x).toBe(1);
    expect(tiltToPad({ beta: 40, gamma: -80 }, neutral).x).toBe(0); // clamped
  });

  it('moves up the table when the top of the phone tips away', () => {
    const away = tiltToPad({ beta: 40 - TILT_RANGE_FORWARD, gamma: 0 }, neutral);
    expect(away.y).toBe(0);
    const toward = tiltToPad({ beta: 40 + TILT_RANGE_FORWARD / 2, gamma: 0 }, neutral);
    expect(toward.y).toBeCloseTo(0.75);
  });

  it('works from any comfortable holding angle (calibrated neutral)', () => {
    const flatish = { beta: 15, gamma: -5 };
    expect(tiltToPad(flatish, flatish)).toEqual({ x: 0.5, y: 0.5 });
  });

  it('smooths shaky input', () => {
    const s = smooth({ x: 0, y: 0 }, { x: 1, y: 1 }, 0.25);
    expect(s).toEqual({ x: 0.25, y: 0.25 });
    expect(smooth(null, { x: 0.3, y: 0.7 })).toEqual({ x: 0.3, y: 0.7 });
  });
});

describe('flick detection', () => {
  it('measures a jolt with or without gravity data', () => {
    expect(jolt({ acceleration: { x: 3, y: 4, z: 12 } })).toBeCloseTo(13);
    expect(
      jolt({ acceleration: null, accelerationIncludingGravity: { x: 0, y: 0, z: 9.81 + 15 } }),
    ).toBeCloseTo(15);
    expect(jolt({})).toBe(0);
  });

  it('fires once per flick, then waits for the cooldown', () => {
    const flick = createFlickDetector();
    expect(flick(FLICK_THRESHOLD - 1, 0)).toBe(false);
    expect(flick(FLICK_THRESHOLD + 5, 100)).toBe(true);
    expect(flick(FLICK_THRESHOLD + 5, 100 + FLICK_COOLDOWN_MS / 2)).toBe(false);
    expect(flick(FLICK_THRESHOLD + 5, 100 + FLICK_COOLDOWN_MS + 1)).toBe(true);
  });
});

describe('pad position on the table', () => {
  it("maps each phone onto its player's half", () => {
    const bottom = padToTable(PLAYER.BOTTOM, { x: 0.5, y: 0 });
    expect(bottom).toEqual({ x: TABLE.width / 2, y: TABLE.height / 2 });
    const top = padToTable(PLAYER.TOP, { x: 1, y: 0 });
    expect(top).toEqual({ x: TABLE.width, y: 0 });
  });

  it('a lunge pushes the paddle toward the centre line', () => {
    const still = padToTable(PLAYER.BOTTOM, { x: 0.5, y: 0.8 });
    const lunge = padToTable(PLAYER.BOTTOM, { x: 0.5, y: 0.8 }, true);
    expect(lunge.y).toBeLessThan(still.y);
    const stillTop = padToTable(PLAYER.TOP, { x: 0.5, y: 0.2 });
    const lungeTop = padToTable(PLAYER.TOP, { x: 0.5, y: 0.2 }, true);
    expect(lungeTop.y).toBeGreaterThan(stillTop.y);
  });

  it('returns null when no finger or tilt is active', () => {
    expect(padToTable(PLAYER.BOTTOM, null)).toBe(null);
  });
});

describe('One Euro tilt filter', () => {
  /** Hand tremor: small random wobble. */
  function seeded(seed) {
    let v = seed >>> 0;
    return () => (v = (v * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  }

  function run(filter, signal, noise, seed = 1) {
    const rand = seeded(seed);
    const out = [];
    for (let i = 0; i < 300; i++) {
      const t = i * 16;
      out.push({ t, truth: signal(t), y: filter(signal(t) + (rand() - 0.5) * noise, t) });
    }
    return out.slice(60);
  }

  const wobble = (o) => {
    const ds = o.slice(1).map((p, i) => p.y - o[i].y);
    return Math.sqrt(ds.reduce((a, b) => a + b * b, 0) / ds.length);
  };
  const lagError = (o) => Math.max(...o.map((p) => Math.abs(p.y - p.truth)));

  it('holds steadier than simple smoothing when the phone is nearly still', () => {
    const still = () => 0.5;
    const euro = run(createOneEuro(), still, 0.02);
    let s = null;
    const simple = run((v) => (s = s === null ? v : s + (v - s) * 0.35), still, 0.02);
    expect(wobble(euro)).toBeLessThan(wobble(simple));
  });

  it('keeps up with a fast tilt better than simple smoothing', () => {
    const fast = (t) => 0.5 + 0.4 * Math.sin((t / 1000) * 2 * Math.PI * 1.5);
    const euro = run(createOneEuro(), fast, 0);
    let s = null;
    const simple = run((v) => (s = s === null ? v : s + (v - s) * 0.35), fast, 0);
    expect(lagError(euro)).toBeLessThan(lagError(simple));
  });
});
