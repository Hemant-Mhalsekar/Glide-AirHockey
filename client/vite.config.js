import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// In development the website forwards game-server traffic to the server on port 3001,
// so the browser only ever talks to one address. That keeps HTTPS mode working
// (no insecure ws:// from an https:// page) and means phones only need port 5173.
const gameServer = 'http://localhost:3001';
const proxy = {
  '/socket.io': { target: gameServer, ws: true },
  '/lan': gameServer,
};

export default defineConfig(({ mode }) => ({
  // `vite --mode https` (npm run dev:https): serve over HTTPS with a self-signed
  // certificate. Phones only give tilt sensors to https:// pages.
  plugins: [react(), ...(mode === 'https' ? [basicSsl()] : [])],
  // Pass SERVER_URL (the game server's address) through to the browser code,
  // as well as the usual VITE_ variables. It is a public URL, not a secret.
  envPrefix: ['VITE_', 'SERVER_URL'],
  server: {
    host: true, // lets phones on the same Wi-Fi open the dev server
    proxy,
  },
  preview: {
    host: true,
    proxy,
  },
}));
