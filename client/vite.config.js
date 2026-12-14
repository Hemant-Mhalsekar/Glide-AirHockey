import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Pass SERVER_URL (the game server's address) through to the browser code,
  // as well as the usual VITE_ variables. It is a public URL, not a secret.
  envPrefix: ['VITE_', 'SERVER_URL'],
  server: {
    host: true, // lets phones on the same Wi-Fi open the dev server
  },
});
