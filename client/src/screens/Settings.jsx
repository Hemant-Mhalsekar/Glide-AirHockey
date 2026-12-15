import { DIFFICULTIES, DIFFICULTY_IDS } from '@glide/shared/bot.js';
import { WIN_SCORE } from '@glide/shared/constants.js';
import { playHit, unlock } from '../game/audio.js';
import { THEMES, THEME_IDS } from '../game/themes.js';
import { resetSettings, updateSettings, useSettings } from '../settings.js';
import { Screen } from '../components/ui.jsx';

function Toggle({ id, label, hint, checked, onChange }) {
  return (
    <div className="setting">
      <label htmlFor={id} className="setting-label">
        <span>{label}</span>
        {hint && <span className="setting-hint">{hint}</span>}
      </label>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </div>
  );
}

export default function Settings({ onBack }) {
  const s = useSettings();

  return (
    <Screen>
      <h2 className="subtitle">Settings</h2>

      <section className="settings-group board" aria-labelledby="sound-heading">
        <h3 id="sound-heading">Sound</h3>
        <Toggle
          id="sound"
          label="Sound effects"
          checked={s.sound}
          onChange={(sound) => {
            unlock();
            updateSettings({ sound });
            if (sound) playHit(0.6);
          }}
        />
        <div className="setting wide">
          <label htmlFor="volume" className="setting-label">
            <span>Volume</span>
            <span className="setting-hint">{Math.round(s.volume * 100)}%</span>
          </label>
          <input
            id="volume"
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={s.volume}
            disabled={!s.sound}
            onChange={(e) => {
              unlock();
              updateSettings({ volume: Number(e.target.value) });
            }}
            onPointerUp={() => playHit(0.6)}
            onKeyUp={() => playHit(0.6)}
          />
        </div>
      </section>

      <section className="settings-group board" aria-labelledby="look-heading">
        <h3 id="look-heading">Look</h3>
        <div className="theme-grid" role="radiogroup" aria-label="Table theme">
          {THEME_IDS.map((id) => {
            const t = THEMES[id];
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={s.theme === id}
                className={`theme-card ${s.theme === id ? 'active' : ''}`}
                onClick={() => updateSettings({ theme: id })}
              >
                <span
                  className="theme-preview"
                  aria-hidden="true"
                  style={{
                    '--t-table': t.table,
                    '--t-line': t.line,
                    '--t-rail': t.rail,
                    '--t-puck': t.puck,
                    '--t-p1': t.players[0],
                    '--t-p2': t.players[1],
                    '--t-glow': t.glow ? '0 0 8px' : '0 0 0',
                  }}
                >
                  <span className="tp-paddle tp-top" />
                  <span className="tp-puck" />
                  <span className="tp-paddle tp-bottom" />
                </span>
                <span className="theme-name">{t.label}</span>
                <span className="setting-hint">{t.description}</span>
              </button>
            );
          })}
        </div>
        <Toggle
          id="effects"
          label="Screen shake and goal flash"
          hint="Turn off if motion bothers you"
          checked={s.effects}
          onChange={(effects) => updateSettings({ effects })}
        />
        <Toggle
          id="trail"
          label="Puck trail"
          checked={s.trail}
          onChange={(trail) => updateSettings({ trail })}
        />
      </section>

      <section className="settings-group board" aria-labelledby="play-heading">
        <h3 id="play-heading">Play</h3>
        <div className="setting wide">
          <span className="setting-label" id="difficulty-label">
            <span>Computer difficulty</span>
            <span className="setting-hint">Pre-selected in Vs computer</span>
          </span>
          <div className="segmented" role="radiogroup" aria-labelledby="difficulty-label">
            {DIFFICULTY_IDS.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={s.difficulty === id}
                className={s.difficulty === id ? 'active' : ''}
                onClick={() => updateSettings({ difficulty: id })}
              >
                {DIFFICULTIES[id].label}
              </button>
            ))}
          </div>
        </div>
        <Toggle
          id="powerups"
          label="Power-ups"
          hint="Big paddle, Freeze and Turbo pickups. Online, the room creator's choice counts."
          checked={s.powerUps}
          onChange={(powerUps) => updateSettings({ powerUps })}
        />
        <div className="setting wide">
          <span className="setting-label" id="feel-label">
            <span>Phone controller feel</span>
            <span className="setting-hint">
              Smoothest evens out choppy Wi-Fi best; Fastest reacts soonest. Set on the big screen.
            </span>
          </span>
          <div className="segmented" role="radiogroup" aria-labelledby="feel-label">
            {[
              ['smooth', 'Smoothest'],
              ['balanced', 'Balanced'],
              ['fast', 'Fastest'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={s.padFeel === id}
                className={s.padFeel === id ? 'active' : ''}
                onClick={() => updateSettings({ padFeel: id })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <Toggle
          id="vibration"
          label="Vibrate phone controllers"
          hint="On hits and goals (not on iPhone)"
          checked={s.vibration}
          onChange={(vibration) => updateSettings({ vibration })}
        />
      </section>

      <section className="settings-group board" aria-labelledby="controls-heading">
        <h3 id="controls-heading">Controls</h3>
        <table className="controls-table">
          <thead>
            <tr>
              <th scope="col">Mode</th>
              <th scope="col">Computer</th>
              <th scope="col">Phone or tablet</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Local, Player 1</th>
              <td>Mouse</td>
              <td>Drag in the bottom half</td>
            </tr>
            <tr>
              <th scope="row">Local, Player 2</th>
              <td>Arrow keys</td>
              <td>Drag in the top half</td>
            </tr>
            <tr>
              <th scope="row">Vs computer, Online</th>
              <td>Mouse</td>
              <td>Drag anywhere</td>
            </tr>
            <tr>
              <th scope="row">Pause / leave</th>
              <td>
                <kbd>Esc</kbd> or <kbd>P</kbd>
              </td>
              <td>Button at the top</td>
            </tr>
          </tbody>
        </table>
        <p className="setting-hint">First to {WIN_SCORE} goals wins.</p>
      </section>

      <div className="menu-buttons">
        <button type="button" className="button primary" onClick={onBack}>
          Done
        </button>
        <button type="button" className="button ghost" onClick={resetSettings}>
          Reset to defaults
        </button>
      </div>
    </Screen>
  );
}
