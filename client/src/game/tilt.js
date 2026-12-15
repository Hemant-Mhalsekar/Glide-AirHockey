// Tilt controls for the phone pad: turns the phone's orientation sensor into a paddle
// position, and a quick flick (motion sensor) into a lunge.
//
// The maths at the top is pure (easy to test). createTiltController at the bottom
// wires it to the browser's sensor events.

export const TILT_RANGE_SIDE = 22; // degrees left/right from neutral to reach the table's edge
export const TILT_RANGE_FORWARD = 18; // degrees forward/back from neutral to reach the end
export const SMOOTHING = 0.35; // 0..1: how quickly the paddle follows the tilt (higher = snappier)
export const FLICK_THRESHOLD = 13; // m/s² of acceleration (gravity removed) that counts as a flick
export const FLICK_COOLDOWN_MS = 350;
export const NO_SENSOR_TIMEOUT_MS = 1500;

const GRAVITY = 9.81;

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

/**
 * Phone held upright in portrait, screen facing you.
 *   gamma: tilt left/right (right edge down = positive)
 *   beta:  tilt forward/back (top tipping away from you = smaller)
 * Returns the pad position 0..1 on each axis, where (0.5, 0.5) is the neutral pose.
 * "Up" on the pad (y = 0) is "up" on the big screen, like dragging a finger.
 */
export function tiltToPad({ beta, gamma }, neutral) {
  return {
    x: clamp01(0.5 + (gamma - neutral.gamma) / (2 * TILT_RANGE_SIDE)),
    y: clamp01(0.5 + (beta - neutral.beta) / (2 * TILT_RANGE_FORWARD)),
  };
}

/** Move a little of the way from the last position toward the new one (steadies shaky hands). */
export function smooth(prev, next, k = SMOOTHING) {
  if (!prev) return next;
  return { x: prev.x + (next.x - prev.x) * k, y: prev.y + (next.y - prev.y) * k };
}

/**
 * How hard the phone is being jolted, in m/s², from a devicemotion event.
 * Prefers acceleration without gravity; falls back to removing gravity's size.
 */
export function jolt(event) {
  const a = event.acceleration;
  if (a && a.x !== null && a.y !== null && a.z !== null) {
    return Math.hypot(a.x, a.y, a.z);
  }
  const g = event.accelerationIncludingGravity;
  if (g && g.x !== null) return Math.abs(Math.hypot(g.x, g.y, g.z) - GRAVITY);
  return 0;
}

/** A flick detector: true once per sharp jolt, then quiet for the cooldown. */
export function createFlickDetector(threshold = FLICK_THRESHOLD, cooldownMs = FLICK_COOLDOWN_MS) {
  let lastFlick = -Infinity;
  return (strength, now) => {
    if (strength < threshold || now - lastFlick < cooldownMs) return false;
    lastFlick = now;
    return true;
  };
}

/** True when the screen is turned sideways (tilt is set up for portrait). */
export function isLandscape() {
  const angle = window.screen?.orientation?.angle ?? window.orientation ?? 0;
  return Math.abs(angle) === 90 || angle === 270;
}

/**
 * Ask for sensor access. iPhone/iPad need a tap on a button first and show a prompt;
 * other phones just allow it (on HTTPS). Must be called from a click or tap.
 * Returns 'granted', 'denied' or 'unsupported'.
 */
export async function requestTiltPermission() {
  if (typeof window.DeviceOrientationEvent === 'undefined') return 'unsupported';
  if (!window.isSecureContext) return 'unsupported';
  try {
    const asks = [window.DeviceOrientationEvent, window.DeviceMotionEvent]
      .filter((E) => typeof E?.requestPermission === 'function')
      .map((E) => E.requestPermission());
    const results = await Promise.all(asks);
    return results.every((r) => r === 'granted') ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

/**
 * Listens to the sensors and reports pad positions.
 *   onMove({ x, y })   smoothed position, about as often as the sensor fires (~60/s)
 *   onFlick()          a sharp flick of the phone
 *   onNoSensor()       nothing arrived within 1.5 s (no sensor, or not allowed here)
 * The first reading becomes "neutral" (the middle of the table); recenter() resets it.
 */
export function createTiltController({ onMove, onFlick, onNoSensor }) {
  let neutral = null;
  let last = null;
  let latestRaw = null;
  const flick = createFlickDetector();

  const noSensorTimer = setTimeout(() => {
    if (!latestRaw) onNoSensor?.();
  }, NO_SENSOR_TIMEOUT_MS);

  function onOrientation(e) {
    if (e.beta === null || e.gamma === null) return;
    latestRaw = { beta: e.beta, gamma: e.gamma };
    if (!neutral) neutral = latestRaw;
    last = smooth(last, tiltToPad(latestRaw, neutral));
    onMove?.(last);
  }

  function onMotion(e) {
    if (flick(jolt(e), performance.now())) onFlick?.();
  }

  window.addEventListener('deviceorientation', onOrientation);
  window.addEventListener('devicemotion', onMotion);

  return {
    /** Make the way the phone is held right now the middle of the table. */
    recenter() {
      if (latestRaw) neutral = latestRaw;
      last = null;
    },
    stop() {
      clearTimeout(noSensorTimer);
      window.removeEventListener('deviceorientation', onOrientation);
      window.removeEventListener('devicemotion', onMotion);
    },
  };
}
