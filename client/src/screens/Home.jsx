import { useState } from 'react';
import { unlock } from '../game/audio.js';
import { WIN_SCORE } from '@glide/shared/constants.js';
import SoundToggle from '../components/SoundToggle.jsx';

export default function Home({ onPlay, onSettings }) {
  const [showHelp, setShowHelp] = useState(false);

  return (
    <main className="menu">
      <SoundToggle className="corner" />
      <div className="logo" aria-hidden="true">
        <span className="logo-ring" />
      </div>
      <h1 className="title">GLIDE</h1>
      <p className="tagline">Neon air hockey in your browser</p>

      <div className="menu-buttons">
        <button
          type="button"
          className="button primary"
          onClick={() => {
            unlock(); // browsers allow sound only after a click
            onPlay();
          }}
        >
          Play
        </button>
        <button type="button" className="button" onClick={() => setShowHelp((s) => !s)}>
          {showHelp ? 'Hide how to play' : 'How to play'}
        </button>
        <button type="button" className="button ghost" onClick={onSettings}>
          Settings
        </button>
      </div>

      {showHelp && (
        <section className="help" aria-label="How to play">
          <p>
            First to <strong>{WIN_SCORE}</strong> goals wins. Keep your paddle in your own half.
          </p>
          <ul>
            <li>
              <span className="dot bottom" /> <strong>Player 1</strong> (bottom): mouse
            </li>
            <li>
              <span className="dot top" /> <strong>Player 2</strong> (top): arrow keys, or the
              computer in Vs computer mode
            </li>
            <li>On a phone or tablet: drag a finger in your own half</li>
            <li>
              Pause: <kbd>Esc</kbd> or <kbd>P</kbd>
            </li>
            <li>A slow puck stuck in one half for 5 seconds goes to the other player</li>
          </ul>
        </section>
      )}
    </main>
  );
}
