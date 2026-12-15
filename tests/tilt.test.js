import { describe, it, expect } from 'vitest';
import {
  tiltToPad,
  smooth,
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
