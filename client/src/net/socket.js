import { io } from 'socket.io-client';

/**
 * Where the game server is.
 * Production: set SERVER_URL (e.g. https://glide-server.onrender.com) in Vercel.
 * Development: the page's own address; Vite forwards game traffic to the server on
 * port 3001 (see vite.config.js), which also works over HTTPS and from phones.
 */
export function serverUrl() {
  const fromEnv = import.meta.env.SERVER_URL || import.meta.env.VITE_SERVER_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  return window.location.origin;
}

export function connect() {
  return io(serverUrl(), {
    transports: ['websocket', 'polling'],
    reconnectionDelayMax: 3000,
  });
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * The link a phone should open to join. On localhost a phone can't reach "localhost",
 * so ask the server for the laptop's Wi-Fi address and use that instead.
 */
export async function padLink(code) {
  const { protocol, hostname, port, origin } = window.location;
  if (!LOCAL_HOSTS.includes(hostname)) return `${origin}/pad/${code}`;
  try {
    const res = await fetch(`${serverUrl()}/lan`);
    const { addresses } = await res.json();
    if (addresses?.length)
      return `${protocol}//${addresses[0]}${port ? `:${port}` : ''}/pad/${code}`;
  } catch {
    // Fall through to the local link.
  }
  return `${origin}/pad/${code}`;
}
