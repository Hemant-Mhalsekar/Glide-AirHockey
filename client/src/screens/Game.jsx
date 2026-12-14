import { useEffect, useRef, useState } from 'react';
import { createEngine } from '../game/engine.js';
import { STATUS } from '@glide/shared/game.js';
import { DIFFICULTIES } from '@glide/shared/bot.js';
import SoundToggle from '../components/SoundToggle.jsx';

export default function Game({ mode = 'local', difficulty = 'medium', onMenu }) {
  const vsBot = mode === 'bot';
  const names = vsBot ? ['You', 'Computer'] : ['Player 1', 'Player 2'];
  const tags = vsBot ? ['YOU', `CPU · ${DIFFICULTIES[difficulty].label}`] : ['P1', 'P2'];
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const [score, setScore] = useState([0, 0]);
  const [status, setStatus] = useState(STATUS.COUNTDOWN);
  const [winner, setWinner] = useState(null);

  useEffect(() => {
    const engine = createEngine(
      canvasRef.current,
      {
        onScore: setScore,
        onStatus: setStatus,
        onOver: (w) => setWinner(w),
      },
      { mode, difficulty },
    );
    engineRef.current = engine;
    engine.start();

    function onKey(e) {
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') engine.togglePause();
    }
    function onHidden() {
      if (document.hidden) engine.pause();
    }
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHidden);
      engine.destroy();
    };
  }, [mode, difficulty]);

  const rematch = () => {
    setWinner(null);
    engineRef.current.restart();
  };

  return (
    <div className="game">
      <header className="hud">
        <div className="hud-score bottom" aria-label={`${names[0]} score`}>
          <span className="hud-name">{tags[0]}</span>
          {score[0]}
        </div>
        <div className="hud-actions">
          <button
            type="button"
            className="icon-button"
            aria-label="Pause"
            onClick={() => engineRef.current.pause()}
          >
            ❚❚
          </button>
          <SoundToggle />
        </div>
        <div className="hud-score top" aria-label={`${names[1]} score`}>
          {score[1]}
          <span className="hud-name">{tags[1]}</span>
        </div>
      </header>

      <canvas ref={canvasRef} className="table-canvas" />

      {status === STATUS.PAUSED && (
        <div className="overlay">
          <div className="panel">
            <h2>Paused</h2>
            <button
              type="button"
              className="button primary"
              onClick={() => engineRef.current.resume()}
            >
              Resume
            </button>
            <button type="button" className="button" onClick={rematch}>
              Restart
            </button>
            <button type="button" className="button ghost" onClick={onMenu}>
              Menu
            </button>
          </div>
        </div>
      )}

      {status === STATUS.OVER && winner !== null && (
        <div className="overlay">
          <div className="panel">
            <p className={`winner ${winner === 0 ? 'bottom' : 'top'}`}>
              {vsBot ? (winner === 0 ? 'You win!' : 'Computer wins') : `${names[winner]} wins!`}
            </p>
            <p className="final-score">
              {score[0]} – {score[1]}
            </p>
            <button type="button" className="button primary" onClick={rematch}>
              Rematch
            </button>
            <button type="button" className="button ghost" onClick={onMenu}>
              Menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
