import { useState } from 'react';
import { DIFFICULTIES, DIFFICULTY_IDS } from '@glide/shared/bot.js';

const MODES = [
  { id: 'local', name: 'Local 2 players', desc: 'Two players, one screen', ready: true },
  { id: 'bot', name: 'Vs computer', desc: 'Easy, Medium, Hard', ready: true },
  { id: 'pad', name: 'Phone controllers', desc: 'Scan a QR code to play', ready: true },
  { id: 'online', name: 'Online with a friend', desc: 'Share a link to play', ready: true },
];

const DIFFICULTY_NOTES = {
  easy: 'Slow and easy to trick',
  medium: 'Blocks straight shots; try bank shots',
  hard: 'Fast, reads bounces, hits hard',
};

const STORAGE_KEY = 'glide:difficulty';

function savedDifficulty() {
  try {
    const d = localStorage.getItem(STORAGE_KEY);
    return DIFFICULTY_IDS.includes(d) ? d : 'medium';
  } catch {
    return 'medium';
  }
}

export default function ModeSelect({ onPick, onBack }) {
  const [step, setStep] = useState('mode');
  const [difficulty, setDifficulty] = useState(savedDifficulty);

  if (step === 'difficulty') {
    const start = () => {
      try {
        localStorage.setItem(STORAGE_KEY, difficulty);
      } catch {
        // Storage unavailable: the choice still works for this game.
      }
      onPick({ mode: 'bot', difficulty });
    };
    return (
      <main className="menu">
        <h2 className="subtitle">Vs computer</h2>
        <div className="difficulty-list" role="radiogroup" aria-label="Difficulty">
          {DIFFICULTY_IDS.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={difficulty === id}
              className={`difficulty ${id} ${difficulty === id ? 'selected' : ''}`}
              onClick={() => setDifficulty(id)}
              onDoubleClick={start}
            >
              <span className="mode-name">{DIFFICULTIES[id].label}</span>
              <span className="mode-desc">{DIFFICULTY_NOTES[id]}</span>
            </button>
          ))}
        </div>
        <div className="menu-buttons">
          <button type="button" className="button primary" onClick={start}>
            Start
          </button>
          <button type="button" className="button ghost" onClick={() => setStep('mode')}>
            Back
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="menu">
      <h2 className="subtitle">Choose a mode</h2>
      <div className="mode-grid">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            className="mode-card"
            disabled={!m.ready}
            onClick={() => (m.id === 'bot' ? setStep('difficulty') : onPick({ mode: m.id }))}
          >
            <span className="mode-name">{m.name}</span>
            <span className="mode-desc">{m.ready ? m.desc : 'Coming soon'}</span>
          </button>
        ))}
      </div>
      <button type="button" className="button ghost" onClick={onBack}>
        Back
      </button>
    </main>
  );
}
