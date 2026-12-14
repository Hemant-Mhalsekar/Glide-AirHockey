import { useEffect, useRef, useState } from 'react';
import { createEngine } from '../game/engine.js';
import { STATUS } from '@glide/shared/game.js';
import { DIFFICULTIES } from '@glide/shared/bot.js';
import SoundToggle from '../components/SoundToggle.jsx';

const SEAT_CLASS = ['bottom', 'top'];

export default function Game({
  mode = 'local',
  difficulty = 'medium',
  padHost = null,
  onlineClient = null,
  onMenu,
  onLobby,
}) {
  const vsBot = mode === 'bot';
  const online = mode === 'online';
  const mySeat = online ? onlineClient.info.seat : 0;
  const [topIsCpu, setTopIsCpu] = useState(mode === 'pad' && !padHost?.seatTaken(1));

  // Names and HUD tags per seat. Online, "you" can be either seat.
  let names = ['Player 1', 'Player 2'];
  let tags = ['P1', topIsCpu ? 'P2 · CPU' : 'P2'];
  if (vsBot) {
    names = ['You', 'Computer'];
    tags = ['YOU', `CPU · ${DIFFICULTIES[difficulty].label}`];
  } else if (mode === 'demo') {
    names = ['Computer (Medium)', 'Computer (Hard)'];
    tags = ['CPU · Medium', 'CPU · Hard'];
  } else if (online) {
    names = mySeat === 0 ? ['You', 'Your friend'] : ['Your friend', 'You'];
    tags = mySeat === 0 ? ['YOU', 'FRIEND'] : ['FRIEND', 'YOU'];
  }
  // The HUD shows "you" on the left: online Player 2 sees the table turned round.
  const leftSeat = online ? mySeat : 0;
  const rightSeat = 1 - leftSeat;

  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const [score, setScore] = useState([0, 0]);
  const [status, setStatus] = useState(STATUS.COUNTDOWN);
  const [winner, setWinner] = useState(null);
  const [dropped, setDropped] = useState([]); // seats whose phone or player disconnected
  const [graceLeft, setGraceLeft] = useState(0);
  const [onlineInfo, setOnlineInfo] = useState(onlineClient?.info ?? null);
  const [leaving, setLeaving] = useState(false); // online "leave the match?" panel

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
        onStatus: (s) => {
          setStatus(s);
          if (s !== STATUS.OVER) setWinner(null);
        },
        onOver: (w) => setWinner(w),
        onEvent: toPhones,
        onDropped: (d, seconds) => {
          setDropped(d.map((x, i) => (x ? i : -1)).filter((i) => i !== -1));
          setGraceLeft(seconds);
        },
      },
      { mode, difficulty, padHost, onlineClient },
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

    // Online: follow the room; if the friend leaves, go back to the lobby.
    onlineClient?.listen((info) => {
      setOnlineInfo(info);
      if (info.lobby?.phase === 'lobby') onLobby?.();
    });

    function onKey(e) {
      if (e.key !== 'Escape' && e.key !== 'p' && e.key !== 'P') return;
      if (online) setLeaving((v) => !v);
      else engine.togglePause();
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
      onlineClient?.listen(null);
      engine.destroy();
    };
  }, [mode, difficulty, padHost, onlineClient, online, onLobby]);

  const rematch = () => {
    if (online) {
      onlineClient.rematch();
      return;
    }
    setWinner(null);
    engineRef.current.restart();
    padHost?.feedback({ kind: 'restart', score: [0, 0] });
  };

  const iVotedRematch = onlineInfo?.lobby?.players?.[mySeat]?.rematch;
  const friendVotedRematch = onlineInfo?.lobby?.players?.[1 - mySeat]?.rematch;
  const iAmOffline = online && onlineInfo?.connection !== 'online';
  const friendDropped = online && dropped.includes(1 - mySeat);

  function winnerText() {
    if (vsBot) return winner === 0 ? 'You win!' : 'Computer wins';
    if (online) return winner === mySeat ? 'You win!' : 'Your friend wins';
    return `${names[winner]} wins!`;
  }

  return (
    <div className="game">
      <header className="hud">
        <div
          className={`hud-score ${SEAT_CLASS[leftSeat]}`}
          aria-label={`${names[leftSeat]} score`}
        >
          <span className="hud-name">{tags[leftSeat]}</span>
          {score[leftSeat]}
        </div>
        <div className="hud-actions">
          <button
            type="button"
            className="icon-button"
            aria-label={online ? 'Leave match' : 'Pause'}
            onClick={() => (online ? setLeaving(true) : engineRef.current.pause())}
          >
            {online ? '✕' : '❚❚'}
          </button>
          <SoundToggle />
        </div>
        <div
          className={`hud-score right ${SEAT_CLASS[rightSeat]}`}
          aria-label={`${names[rightSeat]} score`}
        >
          {score[rightSeat]}
          <span className="hud-name">{tags[rightSeat]}</span>
        </div>
      </header>

      <canvas ref={canvasRef} className="table-canvas" />

      {/* Local and phone modes: the pause menu. */}
      {!online && status === STATUS.PAUSED && (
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

      {/* Online: connection trouble. */}
      {online && status !== STATUS.OVER && (iAmOffline || friendDropped) && (
        <div className="overlay">
          <div className="panel">
            <h2>{iAmOffline ? 'Reconnecting…' : 'Friend disconnected'}</h2>
            <p className="tagline small">
              {iAmOffline
                ? 'Check your internet connection. The match continues when you are back.'
                : `Waiting for your friend to come back. If they're not back in ${graceLeft} s, you win.`}
            </p>
            <button type="button" className="button ghost" onClick={onMenu}>
              Leave match
            </button>
          </div>
        </div>
      )}

      {/* Online: leave the match? (the game keeps running for both players) */}
      {online && leaving && status !== STATUS.OVER && (
        <div className="overlay">
          <div className="panel">
            <h2>Leave the match?</h2>
            <p className="tagline small">The game keeps running while this is open.</p>
            <button type="button" className="button primary" onClick={() => setLeaving(false)}>
              Keep playing
            </button>
            <button type="button" className="button ghost" onClick={onMenu}>
              Leave
            </button>
          </div>
        </div>
      )}

      {status === STATUS.OVER && winner !== null && (
        <div className="overlay">
          <div className="panel">
            <p className={`winner ${SEAT_CLASS[winner]}`}>{winnerText()}</p>
            <p className="final-score">
              {score[leftSeat]} – {score[rightSeat]}
            </p>
            {online && friendVotedRematch && !iVotedRematch && (
              <p className="tagline small">Your friend wants a rematch!</p>
            )}
            <button
              type="button"
              className="button primary"
              onClick={rematch}
              disabled={online && (iVotedRematch || friendDropped)}
            >
              {online && iVotedRematch ? 'Waiting for your friend…' : 'Rematch'}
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
