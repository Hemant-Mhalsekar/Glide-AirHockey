import { useEffect, useRef, useState } from 'react';
import { createEngine } from '../game/engine.js';
import { STATUS } from '@glide/shared/game.js';
import { DIFFICULTIES } from '@glide/shared/bot.js';
import SoundToggle from '../components/SoundToggle.jsx';

export default function Game({ mode = 'local', difficulty = 'medium', padHost = null, onMenu }) {
  const vsBot = mode === 'bot';
  const [topIsCpu, setTopIsCpu] = useState(mode === 'pad' && !padHost?.seatTaken(1));
  const names = vsBot ? ['You', 'Computer'] : ['Player 1', 'Player 2'];
  const tags = vsBot
    ? ['YOU', `CPU · ${DIFFICULTIES[difficulty].label}`]
    : ['P1', topIsCpu ? 'P2 · CPU' : 'P2'];
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const [score, setScore] = useState([0, 0]);
  const [status, setStatus] = useState(STATUS.COUNTDOWN);
  const [winner, setWinner] = useState(null);
  const [dropped, setDropped] = useState([]); // seats whose phone disconnected mid-game

  useEffect(() => {
    // Tell phones about hits, goals and the score, so they can buzz and show it.
    const toPhones = (e) => {
      if (!padHost) return;
      if (e.type === 'hit') {
        if (padHost.hasPhone(e.player)) {
          padHost.feedback({ seat: e.player, kind: 'hit', strength: e.strength });
        }
        return;
      }
      for (const seat of [0, 1]) {
        if (!padHost.hasPhone(seat)) continue;
        if (e.type === 'goal') {
          padHost.feedback({ seat, kind: 'goal', mine: e.scorer === seat, score: e.score });
        } else if (e.type === 'over') {
          padHost.feedback({ seat, kind: 'over', mine: e.winner === seat, score: e.score });
        }
      }
    };

    const engine = createEngine(
      canvasRef.current,
      {
        onScore: (s) => {
          setScore(s);
          padHost?.feedback({ kind: 'score', score: s });
        },
        onStatus: setStatus,
        onOver: (w) => setWinner(w),
        onEvent: toPhones,
      },
      { mode, difficulty, padHost },
    );
    engineRef.current = engine;
    engine.start();

    // Pause if a phone drops out mid-game; it can rejoin with the same link.
    padHost?.listen((info) => {
      const lost = info.seats
        .map((seat, i) => (seat.taken && !seat.connected ? i : -1))
        .filter((i) => i !== -1);
      setDropped(lost);
      setTopIsCpu(!info.seats[1]?.taken);
      if (lost.length) engine.pause();
    });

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
      padHost?.listen(null);
      engine.destroy();
    };
  }, [mode, difficulty, padHost]);

  const rematch = () => {
    setWinner(null);
    engineRef.current.restart();
    padHost?.feedback({ kind: 'restart', score: [0, 0] });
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
            {dropped.map((seat) => (
              <p key={seat} className="notice small" role="alert">
                Player {seat + 1}&apos;s phone disconnected. Open the same link on that phone to
                rejoin, then press Resume.
              </p>
            ))}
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
