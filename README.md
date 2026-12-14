# Glide

Neon air hockey in your browser. Built with React, HTML Canvas and plain JavaScript physics.

## Play modes

| Mode                                   | Status      |
| -------------------------------------- | ----------- |
| Local 2 players (one screen)           | ✅ Playable |
| Vs computer (Easy, Medium, Hard)       | Phase 2     |
| Phones as controllers (scan a QR code) | Phase 3a    |
| Online with a friend (room code)       | Phase 3     |

## Controls

| Player                  | Desktop      | Phone or tablet         |
| ----------------------- | ------------ | ----------------------- |
| Player 1 (bottom, cyan) | Mouse        | Drag in the bottom half |
| Player 2 (top, pink)    | Arrow keys   | Drag in the top half    |
| Pause                   | `Esc` or `P` | Pause button            |

First to 7 goals wins. A slow puck stuck in one half for 5 seconds goes to the other player.

## Run it

Needs Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173). To try it on a phone on the same Wi-Fi, open the "Network" address Vite prints.

| Command           | What it does                      |
| ----------------- | --------------------------------- |
| `npm run dev`     | Start the dev server              |
| `npm test`        | Run the physics and rules tests   |
| `npm run build`   | Build the site into `client/dist` |
| `npm run preview` | Serve the built site locally      |
| `npm run lint`    | Check code with ESLint            |
| `npm run format`  | Format code with Prettier         |

## Project structure

```
shared/            Pure game logic: no DOM, canvas or sockets (the server will reuse it)
  constants.js     Table size, radii, speeds, win score — tune the game here
  physics.js       Paddle movement, collisions, walls, goals
  game.js          Match rules: countdown, serve, scoring, stalling, pause, win
client/            React + Vite web app
  src/game/        engine.js (loop), render.js (canvas), input.js, audio.js
  src/screens/     Home, ModeSelect, Game
tests/             Vitest tests for shared/
```

How a frame works: `input.js` turns mouse, keys and touches into paddle targets → `game.js` and `physics.js` step the state at a fixed 120 Hz → `render.js` draws it. React only shows menus and the score.

## Deploy

`netlify.toml` is set up: connect the GitHub repo on Netlify and it builds with `npm run build` and publishes `client/dist`.
