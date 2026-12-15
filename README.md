# Glide

Air hockey in your browser. Play a friend on one screen, take on the computer, use your phones as paddles, or play online.

**Play it: [glide-air-hockey.vercel.app](https://glide-air-hockey.vercel.app/)**

<p align="center">
  <img src="docs/gameplay.gif" alt="Glide gameplay: the computer plays itself, ending in a goal" width="320">
</p>

| Home                                      | Modes                                        | Phones as paddles                                                    |
| ----------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------- |
| ![Home screen](docs/screenshots/home.png) | ![Choose a mode](docs/screenshots/modes.png) | ![QR code lobby for phone paddles](docs/screenshots/phone-lobby.png) |

## How to play

First to 7 goals wins. Keep your paddle in your own half.

| Mode                    | How                                                                 |
| ----------------------- | ------------------------------------------------------------------- |
| Two players, one screen | Player 1 uses the mouse, Player 2 the arrow keys                    |
| Vs computer             | Easy, Medium or Hard                                                |
| Phones as paddles       | Scan the QR code; drag on your phone, or tilt it and flick to smash |
| Online with a friend    | Create a room and send the link                                     |

Pause with `Esc` or `P`. Power-ups (Big paddle, Freeze, Turbo) appear mid-table; switch them off in Settings.

## Run it locally

Needs Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:5173. This starts the website and the game server together. For phone paddles at home, your phone must be on the same Wi-Fi. Tilt controls need HTTPS: use `npm run dev:https`.

Other commands: `npm test`, `npm run lint`, `npm run build`.

## How it's built

- `shared/`: the game itself (physics, rules, computer player, power-ups), plain JavaScript
- `client/`: the website, React + Vite, with the table drawn on a canvas
- `server/`: Node + Socket.io, for phone paddles and online matches
- `tests/`: Vitest tests

Hosted on Vercel (website) and Render (game server). Set `SERVER_URL` on Vercel to the Render address, and `CLIENT_ORIGIN` on Render to the Vercel address. The free Render server sleeps when idle, so the first phone or online game after a break can take up to a minute to connect.
