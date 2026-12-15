import { describe, it, expect } from 'vitest';
import { createInputBuffer } from '../client/src/net/inputBuffer.js';

/** Repeatable random numbers so tests don't flake. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

/** A finger moving smoothly: x goes 0 -> 1 over three seconds. */
const path = (t) => ({ x: Math.min(1, t / 3000), y: 0.5 });

/**
 * Send samples every 16 ms with random network delay (in order, like Wi-Fi),
 * read the buffer every frame, and return how uneven the motion is.
 */
function simulate(jitterMs, seed = 1) {
  const rand = seeded(seed);
  const buf = createInputBuffer();
  const clockOffset = 123456; // phone and laptop clocks differ
  const arrivals = [];
  let lastArrival = 0;
  for (let t = 0; t <= 4000; t += 16) {
    lastArrival = Math.max(lastArrival, t + 5 + rand() * jitterMs);
    arrivals.push({ at: lastArrival, t: t + clockOffset });
  }
  const steps = [];
  let prev = null;
  let k = 0;
  for (let now = 0; now <= 3000; now += 1000 / 60) {
    while (k < arrivals.length && arrivals[k].at <= now) {
      buf.push(arrivals[k].t, path(arrivals[k].t - clockOffset), arrivals[k].at);
      k++;
    }
    const p = buf.sample(now);
    if (p && prev) steps.push(p.x - prev.x);
    if (p) prev = p;
  }
  const moving = steps.slice(60); // after the first second, once it has learned the network
  const mean = moving.reduce((a, b) => a + b, 0) / moving.length;
  const unevenness = Math.sqrt(moving.reduce((a, b) => a + (b - mean) ** 2, 0) / moving.length);
  const stalls = moving.filter((s) => s < mean * 0.2).length;
  return { unevenness: unevenness / mean, stalls, delay: buf.delay };
}

/** The same, without a buffer: use the newest sample as soon as it arrives. */
function simulateRaw(jitterMs, seed = 1) {
  const rand = seeded(seed);
  const arrivals = [];
  let lastArrival = 0;
  for (let t = 0; t <= 4000; t += 16) {
    lastArrival = Math.max(lastArrival, t + 5 + rand() * jitterMs);
    arrivals.push({ at: lastArrival, t });
  }
  const steps = [];
  let prev = null;
  let latest = null;
  let k = 0;
  for (let now = 0; now <= 3000; now += 1000 / 60) {
    while (k < arrivals.length && arrivals[k].at <= now) latest = path(arrivals[k++].t);
    if (latest && prev) steps.push(latest.x - prev.x);
    if (latest) prev = latest;
  }
  const moving = steps.slice(60);
  const mean = moving.reduce((a, b) => a + b, 0) / moving.length;
  return { stalls: moving.filter((s) => s < mean * 0.2).length };
}

describe('input jitter buffer', () => {
  it('turns choppy Wi-Fi arrivals into smooth motion', () => {
    for (const seed of [1, 2, 3]) {
      const raw = simulateRaw(40, seed);
      const smooth = simulate(40, seed);
      expect(raw.stalls).toBeGreaterThan(15); // without it: the paddle keeps stopping
      expect(smooth.stalls).toBeLessThanOrEqual(1);
      expect(smooth.unevenness).toBeLessThan(0.15);
    }
  });

  it('keeps the delay small on a steady network and grows it on a choppy one', () => {
    const steady = simulate(2);
    const choppy = simulate(40);
    expect(steady.delay).toBeLessThan(25); // one sample gap (16 ms) + a little
    expect(choppy.delay).toBeGreaterThan(steady.delay);
    expect(choppy.delay).toBeLessThanOrEqual(90);
  });

  it('works whatever the difference between the two clocks', () => {
    const buf = createInputBuffer();
    buf.push(5_000_000, { x: 0.2, y: 0.2 }, 10);
    buf.push(5_000_016, { x: 0.4, y: 0.4 }, 26);
    buf.push(5_000_032, { x: 0.6, y: 0.6 }, 42);
    // Read between the 2nd and 3rd arrivals' replay times: a blend, not a jump.
    const p = buf.sample(44);
    expect(p.x).toBeGreaterThan(0.2);
    expect(p.x).toBeLessThan(0.6);
  });

  it('keeps gliding briefly if a sample is late, then holds', () => {
    const buf = createInputBuffer({ minDelayMs: 0, maxDelayMs: 0 });
    buf.push(0, { x: 0.2, y: 0.5 }, 0);
    buf.push(16, { x: 0.3, y: 0.5 }, 16);
    const soon = buf.sample(30).x;
    const later = buf.sample(500).x;
    expect(soon).toBeGreaterThan(0.3); // still moving the way it was going
    expect(later).toBeLessThanOrEqual(0.3 + 0.1 * (40 / 16) + 1e-9); // but not forever
  });

  it('lets go when the finger lifts, without blending into nothing', () => {
    const buf = createInputBuffer({ minDelayMs: 0 });
    buf.push(0, { x: 0.5, y: 0.5 }, 0);
    buf.push(16, null, 16);
    expect(buf.sample(100)).toBe(null);
  });

  it('ignores a sample that arrives out of order', () => {
    const buf = createInputBuffer({ minDelayMs: 0 });
    buf.push(100, { x: 0.9, y: 0.9 }, 100);
    buf.push(50, { x: 0.1, y: 0.1 }, 101);
    expect(buf.sample(200)).toEqual({ x: 0.9, y: 0.9 });
  });
});
