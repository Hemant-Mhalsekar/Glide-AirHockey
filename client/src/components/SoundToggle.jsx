import { unlock } from '../game/audio.js';
import { updateSettings, useSettings } from '../settings.js';

export default function SoundToggle({ className = '' }) {
  const { sound } = useSettings();
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      aria-label={sound ? 'Turn sound off' : 'Turn sound on'}
      aria-pressed={!sound}
      title={sound ? 'Sound on' : 'Sound off'}
      onClick={() => {
        unlock();
        updateSettings({ sound: !sound });
      }}
    >
      {sound ? '🔊' : '🔇'}
    </button>
  );
}
