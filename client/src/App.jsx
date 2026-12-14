import { useEffect, useRef, useState } from 'react';
import Home from './screens/Home.jsx';
import ModeSelect from './screens/ModeSelect.jsx';
import Game from './screens/Game.jsx';
import Pad from './screens/Pad.jsx';
import PadLobby from './screens/PadLobby.jsx';
import { createPadHost } from './net/padHost.js';

// Phones open /pad/CODE (from the QR code) and only ever see the touchpad.
const padMatch = window.location.pathname.match(/^\/pad\/?([A-Za-z0-9]*)/);

// A tiny screen router: React only handles menus; the match is a canvas.
export default function App() {
  if (padMatch) return <Pad code={padMatch[1]} />;
  return <BigScreen />;
}

function BigScreen() {
  const [screen, setScreen] = useState('home');
  const [setup, setSetup] = useState({ mode: 'local' });
  const [padHost, setPadHost] = useState(null);
  const padHostRef = useRef(null);

  // Close the phone room when leaving phone mode (or the page).
  useEffect(() => () => padHostRef.current?.close(), []);

  const goHome = () => {
    padHostRef.current?.close();
    padHostRef.current = null;
    setPadHost(null);
    setScreen('home');
  };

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

  if (screen === 'game') {
    return (
      <Game mode={setup.mode} difficulty={setup.difficulty} padHost={padHost} onMenu={goHome} />
    );
  }

  return <Home onPlay={() => setScreen('mode')} />;
}
