// Starts the game server.
// PORT: set by the host (Render, Railway); 3001 locally.
// CLIENT_ORIGIN: the website allowed to connect, e.g. https://glide.vercel.app
//   (comma-separate several). Leave unset in development to allow any origin.

import { createGameServer, lanAddresses } from './app.js';

const port = Number(process.env.PORT) || 3001;
const clientOrigin = process.env.CLIENT_ORIGIN || '*';

const { server } = createGameServer({ clientOrigin });

server.listen(port, () => {
  console.log(`Glide game server on http://localhost:${port}`);
  for (const ip of lanAddresses()) console.log(`  on your network: http://${ip}:${port}`);
  if (clientOrigin === '*')
    console.log('  CLIENT_ORIGIN not set: any website may connect (fine for development).');
});
