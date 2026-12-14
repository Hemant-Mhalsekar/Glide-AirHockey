import { useCallback, useEffect, useRef, useState } from 'react';
import Home from './screens/Home.jsx';
import ModeSelect from './screens/ModeSelect.jsx';
import Game from './screens/Game.jsx';
import Pad from './screens/Pad.jsx';
import PadLobby from './screens/PadLobby.jsx';
import OnlineLobby from './screens/OnlineLobby.jsx';
import Settings from './screens/Settings.jsx';
import { createPadHost } from './net/padHost.js';
import { createOnlineClient } from './net/onlineClient.js';

// Phones open /pad/CODE (from the QR code) and only ever see the touchpad.
const padMatch = window.location.pathname.match(/^\/pad\/?([A-Za-z0-9]*)/);
// A friend's invite link: /join/CODE opens the online lobby and joins that room.
const joinMatch = window.location.pathname.match(/^\/join\/([A-Za-z0-9]+)/);
// /?demo: computer vs computer, used to record the README screenshots and GIF.
const demo = new URLSearchParams(window.location.search).has('demo');

// A tiny screen router: React only handles menus; the match is a canvas.
export default function App() {
  if (padMatch) return <Pad code={padMatch[1]} />;
  return <BigScreen />;
}

function BigScreen() {
  const [screen, setScreen] = useState(joinMatch ? 'online' : demo ? 'game' : 'home');
  const [setup, setSetup] = useState(
    joinMatch
      ? { mode: 'online' }
      : demo
        ? { mode: 'demo', difficulty: 'hard' }
        : { mode: 'local' },
  );
  const [padHost, setPadHost] = useState(null);
  const [onlineClient, setOnlineClient] = useState(() => (joinMatch ? createOnlineClient() : null));
  const [joinCode, setJoinCode] = useState(joinMatch?.[1] ?? null);
  const padHostRef = useRef(null);
  const onlineRef = useRef(onlineClient);

  // Close any connections when the page goes away.
  useEffect(
    () => () => {
      padHostRef.current?.close();
      onlineRef.current?.close();
    },
    [],
  );

  const goHome = useCallback(() => {
    padHostRef.current?.close();
    padHostRef.current = null;
    onlineRef.current?.close();
    onlineRef.current = null;
    setPadHost(null);
    setOnlineClient(null);
    setJoinCode(null);
    if (window.location.pathname !== '/') window.history.replaceState(null, '', '/');
    setScreen('home');
  }, []);

  const toOnlineGame = useCallback(() => setScreen('game'), []);
  const toOnlineLobby = useCallback(() => setScreen('online'), []);

  if (screen === 'mode') {
    return (
      <ModeSelect
        onBack={() => setScreen('home')}
        onPick={(choice) => {
          setSetup(choice);
          if (choice.mode === 'pad') {
            const host = createPadHost();
            padHostRef.current = host;
            setPadHost(host);
            setScreen('lobby');
          } else if (choice.mode === 'online') {
            const client = createOnlineClient();
            onlineRef.current = client;
            setOnlineClient(client);
            setScreen('online');
          } else {
            setScreen('game');
          }
        }}
      />
    );
  }

  if (screen === 'lobby' && padHost) {
    return <PadLobby padHost={padHost} onStart={() => setScreen('game')} onBack={goHome} />;
  }

  if (screen === 'online' && onlineClient) {
    return (
      <OnlineLobby
        client={onlineClient}
        joinCode={joinCode}
        onPlaying={toOnlineGame}
        onBack={goHome}
      />
    );
  }

  if (screen === 'game') {
    return (
      <Game
        mode={setup.mode}
        difficulty={setup.difficulty}
        padHost={padHost}
        onlineClient={onlineClient}
        onMenu={goHome}
        onLobby={toOnlineLobby}
      />
    );
  }

  if (screen === 'settings') return <Settings onBack={() => setScreen('home')} />;

  return <Home onPlay={() => setScreen('mode')} onSettings={() => setScreen('settings')} />;
}
