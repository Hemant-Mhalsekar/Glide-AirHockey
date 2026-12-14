// All game values live here, in logical units.
// The table is 400 x 700 units; the canvas scales it to fit any screen.
// Speeds are in units per second. Tune these by feel.

export const TABLE = { width: 400, height: 700 };

export const GOAL_WIDTH = 140;
export const PUCK_RADIUS = 15;
export const PADDLE_RADIUS = 28;

export const PHYSICS_HZ = 120; // physics steps per second
export const STEP = 1 / PHYSICS_HZ;

export const MAX_PUCK_SPEED = 1500; // units per second
export const PUCK_FRICTION = 0.55; // share of speed kept after 1 second of gliding
export const WALL_BOUNCE = 0.9; // share of speed kept after hitting a wall
export const PADDLE_BOUNCE = 0.9; // how bouncy paddle hits are
export const PADDLE_MAX_SPEED = 2200; // fastest a mouse/touch paddle can move
export const KEYBOARD_PADDLE_SPEED = 650; // arrow-key paddle speed

export const WIN_SCORE = 7;
export const COUNTDOWN_SECONDS = 3;
export const GOAL_PAUSE_SECONDS = 1.2;
export const STALL_SECONDS = 5; // slow puck stuck in one half this long goes to the other player
export const STALL_SPEED = 40;

export const PLAYER = { BOTTOM: 0, TOP: 1 };
