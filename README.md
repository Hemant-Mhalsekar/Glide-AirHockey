# Glide

Air hockey in your browser. Built with React, HTML Canvas and plain JavaScript physics.

The menus are a hockey rink seen from above; a match dims the lights and shows the table on its own, with the score on an arena scoreboard and a red goal lamp for each side. On wide screens each player gets a bench beside their half of the table: goals so far, shot speed in km/h (scaled to a full-size 8-foot table), fastest shot, hits and any power-up running.

<p align="center">
  <img src="docs/gameplay.gif" alt="Glide gameplay: the computer plays itself, ending in a goal" width="320">
</p>

| Home                                      | Modes                                        | Online room                                                       |
| ----------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------- |
| ![Home screen](docs/screenshots/home.png) | ![Choose a mode](docs/screenshots/modes.png) | ![Online room with share link](docs/screenshots/online-lobby.png) |

| Phone controllers                                                        | Settings (phone)                                             | In game                                           |
| ------------------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------- |
| ![QR code lobby for phone controllers](docs/screenshots/phone-lobby.png) | ![Settings screen on a phone](docs/screenshots/settings.png) | ![A match in progress](docs/screenshots/game.png) |

## Play modes

| Mode                                   | Status      |
| -------------------------------------- | ----------- |
| Local 2 players (one screen)           | ✅ Playable |
| Vs computer (Easy, Medium, Hard)       | ✅ Playable |
| Phones as controllers (scan a QR code) | ✅ Playable |
| Online with a friend (room code)       | ✅ Playable |

## Controls

| Player                  | Desktop      | Phone or tablet                                              |
| ----------------------- | ------------ | ------------------------------------------------------------ |
| Player 1 (bottom, cyan) | Mouse        | Drag in the bottom half                                      |
| Player 2 (top, pink)    | Arrow keys   | Drag in the top half                                         |
| You, in Vs computer     | Mouse        | Drag anywhere                                                |
| Phone controllers       | —            | Drag on your phone's pad, or tilt the phone (flick to smash) |
| Pause                   | `Esc` or `P` | Pause button                                                 |

First to 7 goals wins. A slow puck stuck in one half for 5 seconds goes to the other player.

**Power-ups** (on by default, switch off in Settings): every 6–10 seconds a pickup appears mid-table. Whoever hit the puck last collects it when the puck rolls over it.

| Pickup        | Effect                                            |
| ------------- | ------------------------------------------------- |
| 🟡 Big paddle | Your paddle is 45% bigger for 8 s                 |
| 🔵 Freeze     | Your opponent's paddle moves at 40% speed for 5 s |
| 🟠 Turbo      | Your hits send the puck 30% faster for 8 s        |

Online, the player who creates the room decides whether power-ups are on.

**Settings** (on the home screen): four table themes (Neon, Ice, Retro, Classic), sound on/off and volume, screen shake and goal flash (off by default if your device asks for reduced motion), puck trail, the computer's default difficulty, power-ups, and phone-controller vibration. They're saved in your browser.

**Browsers:** current Chrome, Edge, Firefox and Safari (desktop, iPhone and Android). Safari 16 or newer is needed. Phone vibration doesn't work on iPhone (Safari doesn't support it).

## Run it

Needs Node.js 22 or newer.

```bash
npm install
npm run dev
```

This starts the website (http://localhost:5173) and the game server (port 3001) together. The server is only needed for phone controllers; the other modes work without it.

### Online with a friend

1. Play → **Online with a friend** → **Create a room**.
2. Send your friend the link (Share / Copy link), or tell them the 5-letter code.
3. Your friend opens the link (or Play → Online → types the code). Both press **Ready**.

The server runs the match; each browser draws your own paddle straight away and the puck about 0.1 s in the past, so lag doesn't make things jump. If someone's connection drops, the match pauses for up to 15 seconds for them to come back.

To try it on one computer, open the site in two browser windows (one can be a private window). To feel a slow connection, start the server with simulated lag:

```bash
SIMULATED_LAG_MS=150 npm run dev
```

### Phone controllers

1. Run `npm run dev` on your laptop. Your phone must be on the **same Wi-Fi**.
2. On the laptop, open the site, then Play → **Phone controllers**.
3. Scan the QR code with each phone (or open the link shown under it). Phone 1 is Player 1 (cyan), phone 2 is Player 2 (pink).
4. Press **Start**. With only one phone, the computer plays Player 2.

Each phone chooses how to control its paddle (top of the phone screen):

- **Touch:** drag a finger on the pad.
- **Tilt:** tap **Enable tilt**, hold the phone comfortably and tilt it: left/right slides the paddle, tipping the top away moves it up the table. **Flick** the phone forward to lunge and smash the puck. **Re-centre** makes the way you're holding it the middle again. iPhones ask for permission to use motion sensors the first time.

Tilt needs the site on `https://` (phones only share motion sensors with secure pages). The live site is HTTPS, so it just works there. To try tilt on your Wi-Fi at home, use HTTPS mode:

```bash
npm run dev:https
```

It uses a self-signed certificate, so the laptop and each phone show a "not private" warning once: choose **Advanced → Proceed** (Chrome) or **Show Details → visit this website** (Safari).

**Smooth controls.** Phones connect straight to the big screen over your Wi-Fi when they can (WebRTC, shown as "Direct link" on the phone), and fall back to the game server if not. The big screen replays each phone's movement a few milliseconds behind, blending between samples, so choppy Wi-Fi doesn't make the paddle stutter. **Settings → Phone controller feel** trades smoothness for speed (Smoothest / Balanced / Fastest).

If phones can't connect, check that your laptop's firewall allows Node.js on port 5173. (In development the website forwards game traffic to the server, so phones only need that one port.)

| Command              | What it does                                             |
| -------------------- | -------------------------------------------------------- |
| `npm run dev`        | Start the website and the game server                    |
| `npm run dev:https`  | The same over HTTPS (needed for tilt controls on phones) |
| `npm run dev:client` | Start only the website                                   |
| `npm run dev:server` | Start only the game server                               |
| `npm test`           | Run the physics, bot, power-up, server and online tests  |
| `npm run build`      | Build the site into `client/dist`                        |
| `npm start`          | Run the game server (production)                         |
| `npm run lint`       | Check code with ESLint                                   |
| `npm run format`     | Format code with Prettier                                |

### Checking smoothness

- Add `?debug` to the big screen's address: it shows frames per second, the slowest recent frame, and for each phone whether it's connected directly and how much smoothing delay is in use.
- Add `?relay` to a phone's address to force the server route (to compare it with the direct link).
- Start the server with `SIMULATED_JITTER_MS=40 npm run dev` to make phone input arrive unevenly through the server, like busy Wi-Fi.

### Demo mode

Open `/?demo` to watch the computer play itself (Medium vs Hard). It's how the GIF above was recorded.

## Project structure

```
shared/            Pure game logic: no DOM, canvas or sockets (the server will reuse it)
  constants.js     Table size, radii, speeds, win score — tune the game here
  physics.js       Paddle movement, collisions, walls, goals
  game.js          Match rules: countdown, serve, scoring, stalling, pause, win
  bot.js           Computer player and the Easy / Medium / Hard settings
  powerups.js      Power-up rules: spawning, collecting, Big paddle / Freeze / Turbo
  events.js        Socket event names and online timing, used by the browser and the server
client/            React + Vite web app
  src/game/        engine.js (loop), render.js (canvas), themes.js, input.js, audio.js,
                   tilt.js (phone tilt + flick), padMapping.js (phone input → table)
  src/net/         Socket connection, phone-controller host, online client (interpolation),
                   inputBuffer.js (smooths phone input timing), directLink.js (phone ↔ screen WebRTC)
  src/screens/     Home, ModeSelect, Game, Settings, PadLobby (QR code),
                   Pad (the phone's touchpad), OnlineLobby (create / join a room)
  src/components/  ui.jsx (the rink behind the menus, the puck, icons, screen slide),
                   SidePanel (a player's bench beside the table), SoundToggle
  src/styles/      global.css: colours, type and layout for every screen
  src/settings.js  Player settings saved in the browser
server/            Node + Express + Socket.io
  rooms.js         Phone-controller rooms (input relay only)
  online.js        Online rooms: runs the shared physics at 120 Hz, sends snapshots at 30 Hz
tests/             Vitest tests for shared/ and server/
docs/              README screenshots and gameplay GIF
```

Look and feel: [Motion](https://motion.dev) animates the menus (screen slides, the puck marker, the scoreboard and goal lamp), and respects the system's reduce-motion setting. Type is Big Shoulders Display and Barlow, bundled with the app through Fontsource, so nothing loads from Google Fonts.

How a frame works: `input.js` turns mouse, keys and touches into paddle targets → `game.js` and `physics.js` step the state at a fixed 120 Hz → `render.js` draws it. React only shows menus and the score.

## Deploy

The website goes on **Vercel** and the game server on **Render** (Vercel can't keep the long-lived WebSocket connections the server needs).

**1. Game server on Render**

- On [render.com](https://render.com), choose **New → Blueprint** and pick this repo. `render.yaml` sets everything up (free plan, Singapore region).
- In the service's **Environment** tab, set `CLIENT_ORIGIN` to your Vercel URL, e.g. `https://glide.vercel.app`.
- Note the server's URL, e.g. `https://glide-server.onrender.com`. Opening it should say "Glide game server is running."

**2. Website on Vercel**

- On [vercel.com](https://vercel.com), choose **Add New → Project** and import this repo. `vercel.json` handles the build.
- Under **Settings → Environment Variables**, add `SERVER_URL` = your Render URL, then redeploy.

The free Render plan sleeps after about 15 minutes idle, so the first phone game after a break can take up to a minute to connect.
