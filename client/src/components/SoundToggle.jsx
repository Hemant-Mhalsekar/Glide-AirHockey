import { useState } from 'react';
import { isMuted, setMuted, unlock } from '../game/audio.js';

export default function SoundToggle({ className = '' }) {
  const [muted, setMutedState] = useState(isMuted());
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
      title={muted ? 'Sound off' : 'Sound on'}
      onClick={() => {
        unlock();
        setMuted(!muted);
        setMutedState(!muted);
      }}
    >
      {muted ? '🔇' : '🔊'}
    </button>
  );
}
