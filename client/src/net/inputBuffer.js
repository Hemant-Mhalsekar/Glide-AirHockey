// Jitter buffer for phone-controller input.
//
// Over Wi-Fi, messages don't arrive evenly: a few are late, then several arrive at
// once. Using each one the moment it lands makes the paddle stop, then jump.
// Instead, each sample carries the phone's own timestamp, and we replay the motion
// a few milliseconds behind, blending between samples, so it comes out smooth.
// The delay adapts: tiny on good Wi-Fi, larger when the network is choppy.

const WINDOW_MS = 2000; // how much recent history to learn the network from
const MAX_SAMPLES = 120;
const MAX_GLIDE_MS = 40; // if the next sample is late, keep gliding along this long at most

/**
 * How much of the usual gap between samples to wait for. Waiting a whole gap means
 * the next sample is always there to blend toward (smoothest); waiting less cuts the
 * delay, and the short glide covers the rest. Chosen in Settings ("Phone controller feel").
 */
export const GAP_SHARE = { smooth: 1, balanced: 0.5, fast: 0.25 };

/**
 * minDelayMs / maxDelayMs: bounds for the replay delay.
 * gapShare: a number, or a function returning one (read live, so a settings change
 *   applies straight away). See GAP_SHARE.
 * Times are in milliseconds; `now` is the receiver's clock (performance.now()).
 */
export function createInputBuffer({
  minDelayMs = 8,
  maxDelayMs = 90,
  gapShare = GAP_SHARE.smooth,
} = {}) {
  const share = typeof gapShare === 'function' ? gapShare : () => gapShare;
  const samples = []; // { t (sender clock), pos: { x, y } | null }
  const transits = []; // { at (receiver clock), value: arrival - send time }
  let delay = minDelayMs;
  let targetDelay = minDelayMs;
  let lastSampleAt = -Infinity;
  let lastReadAt = null;

  let gap = 16; // typical time between the phone's samples (learned)

  function learn(now, value) {
    transits.push({ at: now, value });
    while (transits.length && now - transits[0].at > WINDOW_MS) transits.shift();
    // The quickest recent message tells us the clock offset (plus the minimum trip).
    const offset = Math.min(...transits.map((s) => s.value));
    // How much later than the quickest the slow ones are: that's the jitter to absorb.
    const extra = transits.map((s) => s.value - offset).sort((a, b) => a - b);
    const p95 = extra[Math.floor(extra.length * 0.95)] ?? 0;
    // To blend, the next sample must already be here: cover one sample gap + the jitter.
    const wanted = Math.min(maxDelayMs, Math.max(minDelayMs, gap * share() + p95 + 2));
    // Ignore small wobbles in the estimate: only react to a real change in the network.
    if (wanted > targetDelay + 2 || wanted < targetDelay - 8) targetDelay = wanted;
    return offset;
  }

  let offset = 0;

  return {
    /** A sample from the phone: t = phone's timestamp (ms), pos = { x, y } or null (let go). */
    push(t, pos, now) {
      const prev = samples[samples.length - 1];
      if (prev && t < prev.t) return; // stale, out of order
      if (prev && t - prev.t < 200) gap += (t - prev.t - gap) * 0.1;
      offset = learn(now, now - t);
      samples.push({ t, pos });
      if (samples.length > MAX_SAMPLES) samples.shift();
      lastSampleAt = now;
    },

    /** The position to use right now, smoothly blended; null if no finger/tilt is active. */
    sample(now) {
      if (!samples.length) return null;
      // Move toward the delay the network needs without visible jumps: the replay runs
      // a little slower while the delay grows (fast if we've run out of samples), a
      // little faster while it shrinks, and never backwards.
      const dt = lastReadAt === null ? 0 : Math.max(0, now - lastReadAt);
      lastReadAt = now;
      const starved = now - offset - delay > samples[samples.length - 1].t;
      if (targetDelay > delay) delay = Math.min(targetDelay, delay + dt * (starved ? 0.5 : 0.1));
      else delay = Math.max(targetDelay, delay - dt * 0.05);
      const at = now - offset - delay; // in the phone's clock

      let i = samples.length - 1;
      while (i > 0 && samples[i].t > at) i--;
      const a = samples[i];
      const b = samples[i + 1];
      if (at <= a.t) return a.pos; // before the first sample
      if (!b) {
        // The next sample is late: keep gliding at the last speed for a moment.
        const before = samples[i - 1];
        if (!a.pos || !before?.pos || a.t === before.t) return a.pos;
        const k = Math.min(at - a.t, MAX_GLIDE_MS) / (a.t - before.t);
        return {
          x: Math.min(1, Math.max(0, a.pos.x + (a.pos.x - before.pos.x) * k)),
          y: Math.min(1, Math.max(0, a.pos.y + (a.pos.y - before.pos.y) * k)),
        };
      }
      if (!a.pos || !b.pos) return a.pos; // finger went down or up: no blending across it
      const k = (at - a.t) / (b.t - a.t || 1);
      return { x: a.pos.x + (b.pos.x - a.pos.x) * k, y: a.pos.y + (b.pos.y - a.pos.y) * k };
    },

    /** Current replay delay in ms (for the debug overlay). */
    get delay() {
      return delay;
    },
    /** Time since the last sample arrived, in ms. */
    idleFor(now) {
      return now - lastSampleAt;
    },
    clear() {
      samples.length = 0;
      transits.length = 0;
      delay = targetDelay = minDelayMs;
      lastReadAt = null;
      gap = 16;
    },
  };
}
