// Turns mouse, touch and keyboard into paddle targets for the physics.
// Player 1 (bottom): mouse, or a finger in the bottom half.
// Player 2 (top): arrow keys, or a finger in the top half.
// With { twoPlayer: false } (vs computer), every finger controls Player 1
// and the arrow keys are ignored; the bot drives the top paddle.

import { TABLE, PLAYER, KEYBOARD_PADDLE_SPEED } from '@glide/shared/constants.js';

const ARROWS = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

export function createInput(canvas, toLogical, { twoPlayer = true } = {}) {
  const targets = [null, null]; // latest pointer target per player
  const touches = new Map(); // pointerId -> player
  const keys = new Set();

  function onPointerDown(e) {
    if (e.pointerType === 'mouse') return;
    const p = toLogical(e.clientX, e.clientY);
    const player = !twoPlayer || p.y > TABLE.height / 2 ? PLAYER.BOTTOM : PLAYER.TOP;
    touches.set(e.pointerId, player);
    targets[player] = p;
    canvas.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  }

  function onPointerMove(e) {
    const p = toLogical(e.clientX, e.clientY);
    if (e.pointerType === 'mouse') {
      targets[PLAYER.BOTTOM] = p;
      return;
    }
    const player = touches.get(e.pointerId);
    if (player !== undefined) targets[player] = p;
    e.preventDefault();
  }

  function onPointerUp(e) {
    touches.delete(e.pointerId);
  }

  function onKeyDown(e) {
    if (twoPlayer && e.key in ARROWS) {
      keys.add(e.key);
      e.preventDefault();
    }
  }

  function onKeyUp(e) {
    keys.delete(e.key);
  }

  function onBlur() {
    keys.clear();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  /** Inputs for this physics step: [bottom, top], each { x, y, maxSpeed? } or null. */
  function read(state) {
    const inputs = [targets[PLAYER.BOTTOM], targets[PLAYER.TOP]];

    if (keys.size > 0) {
      let dx = 0;
      let dy = 0;
      for (const k of keys) {
        dx += ARROWS[k][0];
        dy += ARROWS[k][1];
      }
      const paddle = state.paddles[PLAYER.TOP];
      const len = Math.hypot(dx, dy) || 1;
      inputs[PLAYER.TOP] = {
        x: paddle.x + (dx / len) * 1000,
        y: paddle.y + (dy / len) * 1000,
        maxSpeed: KEYBOARD_PADDLE_SPEED,
      };
      targets[PLAYER.TOP] = null; // keys take over from any old touch target
    } else if (!targets[PLAYER.TOP]) {
      inputs[PLAYER.TOP] = null; // no keys held: paddle stays still
    }
    return inputs;
  }

  function destroy() {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  }

  return { read, destroy };
}
