// Player settings, saved in this browser. One small store that any screen can read
// (getSettings) or watch (useSettings), so the game, audio and menus agree.

import { useSyncExternalStore } from 'react';

const KEY = 'glide:settings';

function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export const DEFAULTS = {
  sound: true,
  volume: 0.8, // 0..1
  effects: true, // screen shake and goal flash
  trail: true, // the puck's glowing trail
  difficulty: 'medium', // the computer's level, pre-selected in Vs computer
  vibration: true, // phone controller buzz on hits and goals
  theme: 'neon', // table look: neon | ice | retro | classic
  powerUps: true, // Big paddle / Freeze / Turbo pickups (online: the room creator's choice)
  padControl: 'touch', // phone controller: 'touch' (drag a finger) or 'tilt' (tilt the phone)
  padFeel: 'balanced', // phone controller smoothing vs delay: 'smooth' | 'balanced' | 'fast'
};

function load() {
  const base = { ...DEFAULTS, effects: !prefersReducedMotion() };
  // Carry over choices saved by older versions of the game.
  if (read('glide:muted') === '1') base.sound = false;
  const oldDifficulty = read('glide:difficulty');
  if (oldDifficulty) base.difficulty = oldDifficulty;
  try {
    return { ...base, ...JSON.parse(read(KEY) || '{}') };
  } catch {
    return base;
  }
}

let settings = load();
const listeners = new Set();

export function getSettings() {
  return settings;
}

export function updateSettings(patch) {
  settings = { ...settings, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable (private mode): settings last for this visit only.
  }
  for (const fn of listeners) fn();
}

export function resetSettings() {
  updateSettings({ ...DEFAULTS, effects: !prefersReducedMotion() });
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** React hook: the current settings, re-rendering when they change. */
export function useSettings() {
  return useSyncExternalStore(subscribe, getSettings);
}
