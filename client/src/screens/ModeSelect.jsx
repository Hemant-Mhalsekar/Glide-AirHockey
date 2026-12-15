import { useState } from 'react';
import { LayoutGroup, motion } from 'motion/react';
import { DIFFICULTIES, DIFFICULTY_IDS } from '@glide/shared/bot.js';
import { getSettings, updateSettings } from '../settings.js';
import { Icon, PuckMark, Screen } from '../components/ui.jsx';

const MODES = [
  { id: 'local', name: 'Two players, one screen', desc: 'Mouse against arrow keys' },
  { id: 'bot', name: 'Vs computer', desc: 'Pick easy, medium or hard' },
  { id: 'pad', name: 'Phones as paddles', desc: 'Scan a code; this screen shows the table' },
  { id: 'online', name: 'Online with a friend', desc: 'Send a link to play from anywhere' },
];

const DIFFICULTY_NOTES = {
  easy: 'Slow, and easy to trick',
  medium: 'Blocks straight shots. Try banking off the side',
  hard: 'Fast, reads bounces, hits hard',
};

function savedDifficulty() {
  const d = getSettings().difficulty;
  return DIFFICULTY_IDS.includes(d) ? d : 'medium';
}

// A puck sits next to the row you're pointing at, and slides between rows.
function Marker({ show }) {
  if (!show) return <span className="row-marker" aria-hidden="true" />;
  return (
    <span className="row-marker" aria-hidden="true">
      <motion.span
        layoutId="row-puck"
        className="row-puck"
        transition={{ type: 'spring', stiffness: 520, damping: 38 }}
      >
        <PuckMark />
      </motion.span>
    </span>
  );
}

export default function ModeSelect({ onPick, onBack }) {
  const [step, setStep] = useState('mode');
  const [difficulty, setDifficulty] = useState(savedDifficulty);
  const [hover, setHover] = useState(null);

  if (step === 'difficulty') {
    const start = () => {
      updateSettings({ difficulty });
      onPick({ mode: 'bot', difficulty });
    };
    return (
      <Screen key="difficulty">
        <h2 className="subtitle">How good is the computer?</h2>
        <LayoutGroup id="difficulty">
          <div className="board row-list" role="radiogroup" aria-label="Difficulty">
            {DIFFICULTY_IDS.map((id, i) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={difficulty === id}
                className={`row difficulty ${id} ${difficulty === id ? 'selected' : ''}`}
                onClick={() => setDifficulty(id)}
                onDoubleClick={start}
              >
                <Marker show={difficulty === id} />
                <span className="pips" aria-hidden="true">
                  {[0, 1, 2].map((p) => (
                    <span key={p} className={p <= i ? 'on' : ''} />
                  ))}
                </span>
                <span className="row-text">
                  <span className="mode-name">{DIFFICULTIES[id].label}</span>
                  <span className="mode-desc">{DIFFICULTY_NOTES[id]}</span>
                </span>
              </button>
            ))}
          </div>
        </LayoutGroup>
        <div className="menu-buttons">
          <button type="button" className="button primary" onClick={start}>
            Start match
          </button>
          <button type="button" className="button ghost" onClick={() => setStep('mode')}>
            Back
          </button>
        </div>
      </Screen>
    );
  }

  return (
    <Screen key="mode">
      <h2 className="subtitle">Choose a mode</h2>
      <LayoutGroup id="modes">
        <div className="board row-list" onMouseLeave={() => setHover(null)}>
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className="row"
              onMouseEnter={() => setHover(m.id)}
              onFocus={() => setHover(m.id)}
              onBlur={() => setHover((h) => (h === m.id ? null : h))}
              onClick={() => (m.id === 'bot' ? setStep('difficulty') : onPick({ mode: m.id }))}
            >
              <Marker show={hover === m.id} />
              <span className="row-icon">
                <Icon name={m.id === 'pad' ? 'phone' : m.id} />
              </span>
              <span className="row-text">
                <span className="mode-name">{m.name}</span>
                <span className="mode-desc">{m.desc}</span>
              </span>
            </button>
          ))}
        </div>
      </LayoutGroup>
      <button type="button" className="button ghost" onClick={onBack}>
        Back
      </button>
    </Screen>
  );
}
