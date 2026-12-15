// Starts the game server.
// PORT: set by the host (Render, Railway); 3001 locally.
// CLIENT_ORIGIN: the website allowed to connect, e.g. https://glide.vercel.app
//   (comma-separate several). Leave unset in development to allow any origin.
// SIMULATED_LAG_MS: development only. Adds round-trip delay to online play so you can
//   feel what a slow connection is like on one machine, e.g. SIMULATED_LAG_MS=150.
// SIMULATED_JITTER_MS: development only. Delays phone-controller input by a random
//   0..N ms, like busy Wi-Fi, e.g. SIMULATED_JITTER_MS=40.

import { createGameServer, lanAddresses } from './app.js';

const port = Number(process.env.PORT) || 3001;
const clientOrigin = process.env.CLIENT_ORIGIN || '*';
const simulatedLagMs = Number(process.env.SIMULATED_LAG_MS) || 0;
const simulatedJitterMs = Number(process.env.SIMULATED_JITTER_MS) || 0;

const { server } = createGameServer({ clientOrigin, simulatedLagMs, simulatedJitterMs });

server.listen(port, () => {
  console.log(`Glide game server on http://localhost:${port}`);
  for (const ip of lanAddresses()) console.log(`  on your network: http://${ip}:${port}`);
  if (clientOrigin === '*')
    console.log('  CLIENT_ORIGIN not set: any website may connect (fine for development).');
  if (simulatedLagMs)
    console.log(`  Simulating ${simulatedLagMs} ms of round-trip lag for online play.`);
});
