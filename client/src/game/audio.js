// Small synthesized sounds with the Web Audio API, so no sound files are needed.
// Browsers block audio until the first click or tap, so call unlock() from a button.

import { getSettings, updateSettings } from '../settings.js';

let ctx = null;

export function isMuted() {
  return !getSettings().sound;
}

export function setMuted(value) {
  updateSettings({ sound: !value });
}

export function unlock() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function tone({ freq, endFreq = freq, duration, type = 'sine', volume = 0.2, delay = 0 }) {
  const { sound, volume: master } = getSettings();
  if (!sound || master <= 0 || !ctx || ctx.state !== 'running') return;
  volume *= master;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

/** strength: 0..1, how hard the hit was. */
export function playHit(strength = 0.5) {
  tone({
    freq: 520 + 380 * strength,
    endFreq: 260,
    duration: 0.07,
    type: 'triangle',
    volume: 0.08 + 0.22 * strength,
  });
}

export function playWall(strength = 0.5) {
  tone({ freq: 240, endFreq: 140, duration: 0.06, type: 'square', volume: 0.03 + 0.07 * strength });
}

export function playGoal() {
  tone({ freq: 392, duration: 0.14, type: 'sawtooth', volume: 0.12 });
  tone({ freq: 523, duration: 0.14, type: 'sawtooth', volume: 0.12, delay: 0.12 });
  tone({ freq: 659, duration: 0.28, type: 'sawtooth', volume: 0.12, delay: 0.24 });
}

export function playWin() {
  [523, 659, 784, 1047].forEach((f, i) =>
    tone({ freq: f, duration: 0.22, type: 'triangle', volume: 0.16, delay: i * 0.13 }),
  );
}

export function playTick() {
  tone({ freq: 880, duration: 0.05, type: 'sine', volume: 0.06 });
}

export function playPowerUp() {
  [660, 880, 1320].forEach((f, i) =>
    tone({ freq: f, duration: 0.09, type: 'triangle', volume: 0.12, delay: i * 0.06 }),
  );
}

export function playPowerUpAppear() {
  tone({ freq: 520, endFreq: 780, duration: 0.18, type: 'sine', volume: 0.06 });
}
