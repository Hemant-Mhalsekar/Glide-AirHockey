import { useState } from 'react';
import Home from './screens/Home.jsx';
import ModeSelect from './screens/ModeSelect.jsx';
import Game from './screens/Game.jsx';

// A tiny screen router: React only handles menus; the match is a canvas.
export default function App() {
  const [screen, setScreen] = useState('home');
  const [setup, setSetup] = useState({ mode: 'local' });

  if (screen === 'mode') {
    return (
      <ModeSelect
        onBack={() => setScreen('home')}
        onPick={(choice) => {
          setSetup(choice);
          setScreen('game');
        }}
      />
    );
  }

  if (screen === 'game') {
    return (
      <Game mode={setup.mode} difficulty={setup.difficulty} onMenu={() => setScreen('home')} />
    );
  }

  return <Home onPlay={() => setScreen('mode')} />;
}
