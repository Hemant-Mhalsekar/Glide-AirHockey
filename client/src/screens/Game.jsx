import { useEffect, useRef, useState } from 'react';
import { createEngine } from '../game/engine.js';
import { STATUS } from '@glide/shared/game.js';
import { DIFFICULTIES } from '@glide/shared/bot.js';
import { AnimatePresence, motion } from 'motion/react';
import { WIN_SCORE } from '@glide/shared/constants.js';
import SoundToggle from '../components/SoundToggle.jsx';
import { Icon } from '../components/ui.jsx';
import SidePanel, { toKmh } from '../components/SidePanel.jsx';
import { THEMES } from '../game/themes.js';
import { useSettings } from '../settings.js';

const SEAT_CLASS = ['bottom', 'top'];

// The arena: the theme's background with a soft light on the table.
// Browsers without color-mix() just get the plain background.
const arenaStyle = (t) => ({
  backgroundColor: t.background,
  backgroundImage: `radial-gradient(ellipse 55% 70% at 50% 55%, color-mix(in srgb, ${t.rail} 16%, ${t.background}) 0%, ${t.background} 75%)`,
});

const freshStats = () => ({ hits: 0, shots: 0, last: 0, best: 0 });

// Space between the table and a side panel, and the room a panel needs.
const BENCH_GAP = 32;
const BENCH_FULL = 230;
const BENCH_COMPACT = 150;

// One side of the scoreboard. The number flips over when it changes, and the
// red goal lamp above it spins up when that side scores.
function ScoreSide({ seat, tag, label, value, align }) {
  const [lamp, setLamp] = useState(0);
  const prev = useRef(value);
  useEffect(() => {
    if (value > prev.current) setLamp((n) => n + 1);
    prev.current = value;
  }, [value]);

  return (
    <div className={`sb-side ${SEAT_CLASS[seat]} ${align}`} aria-label={`${label}: ${value}`}>
      <span className="sb-lamp" aria-hidden="true">
        {lamp > 0 && (
          <motion.span
            key={lamp}
            className="sb-lamp-on"
            initial={{ opacity: 1 }}
            animate={{ opacity: [1, 0.3, 1, 0.3, 1, 0.3, 1, 0] }}
            transition={{ duration: 1.8, ease: 'linear' }}
          />
        )}
      </span>
      <span className="sb-tag">{tag}</span>
      <span className="sb-digits">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={value}
            className="sb-digit"
            initial={{ y: '-80%', opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '80%', opacity: 0 }}
            transition={{ type: 'spring', stiffness: 480, damping: 32 }}
          >
            {value}
          </motion.span>
        </AnimatePresence>
      </span>
    </div>
  );
}

// Pause, game-over and connection panels drop onto the table.
function Overlay({ children }) {
  return (
    <motion.div
      className="overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
    >
      <motion.div
        className="panel board"
        role="dialog"
        aria-modal="true"
        initial={{ opacity: 0, y: 14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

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
  let tags = ['Player 1', topIsCpu ? 'Computer' : 'Player 2'];
  if (vsBot) {
    names = ['You', 'Computer'];
    tags = ['You', `${DIFFICULTIES[difficulty].label} computer`];
  } else if (mode === 'demo') {
    names = ['Computer (Medium)', 'Computer (Hard)'];
    tags = ['Medium computer', 'Hard computer'];
  } else if (online) {
    names = mySeat === 0 ? ['You', 'Your friend'] : ['Your friend', 'You'];
    tags = mySeat === 0 ? ['You', 'Friend'] : ['Friend', 'You'];
  }
  // The HUD shows "you" on the left: online Player 2 sees the table turned round.
  const leftSeat = online ? mySeat : 0;
  const rightSeat = 1 - leftSeat;

  const { theme } = useSettings();
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const [score, setScore] = useState([0, 0]);
  const [status, setStatus] = useState(STATUS.COUNTDOWN);
  const [winner, setWinner] = useState(null);
  const [dropped, setDropped] = useState([]); // seats whose phone or player disconnected
  const [graceLeft, setGraceLeft] = useState(0);
  const [onlineInfo, setOnlineInfo] = useState(onlineClient?.info ?? null);
  const [leaving, setLeaving] = useState(false); // online "leave the match?" panel
  const [table, setTable] = useState(null); // where the table sits on screen
  const [stats, setStats] = useState(() => [freshStats(), freshStats()]);
  const [effects, setEffects] = useState([]);
  const [, setTick] = useState(0); // re-reads phone links now and then

  useEffect(() => {
    // Tell phones about hits, goals and the score, so they can buzz and show it.
    // Shot speed and hit counts for the side panels.
    const countHit = (e) => {
      if (e.type !== 'hit') return;
      const kmh = toKmh(e.speed ?? 0);
      setStats((prev) =>
        prev.map((st, seat) =>
          seat === e.player
            ? { hits: st.hits + 1, shots: st.shots + 1, last: kmh, best: Math.max(st.best, kmh) }
            : st,
        ),
      );
    };
    let lastTotal = 0;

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
          // A restart or rematch: the score went back down, so start the stats again.
          const total = s[0] + s[1];
          if (total < lastTotal) setStats([freshStats(), freshStats()]);
          lastTotal = total;
          setScore(s);
          padHost?.feedback({ kind: 'score', score: s });
        },
        onStatus: (s) => {
          setStatus(s);
          if (s !== STATUS.OVER) setWinner(null);
        },
        onOver: (w) => setWinner(w),
        onEvent: (e) => {
          countHit(e);
          toPhones(e);
        },
        onView: setTable,
        onEffects: setEffects,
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

  // Phones can switch between the direct link and the server mid-match.
  useEffect(() => {
    if (!padHost) return undefined;
    const id = setInterval(() => setTick((n) => n + 1), 2000);
    return () => clearInterval(id);
  }, [padHost]);

  // How each player is playing, in a few words.
  function controlFor(seat) {
    if (mode === 'local') return seat === 0 ? 'Mouse or touch' : 'Arrow keys';
    if (vsBot) return seat === 0 ? 'Mouse or touch' : null;
    if (online) return seat === mySeat ? 'Mouse or touch' : 'Playing online';
    if (mode === 'pad') {
      if (padHost?.hasPhone(seat)) {
        return padHost.stats?.(seat)?.link === 'direct'
          ? 'Phone, direct link'
          : 'Phone, via server';
      }
      return seat === 0 ? 'Mouse' : null;
    }
    return null;
  }

  // The benches sit beside the table when there's room: full, compact, or not at all.
  const room = table ? table.left - BENCH_GAP * 2 : 0;
  const bench = room >= BENCH_FULL ? 'full' : room >= BENCH_COMPACT ? 'compact' : null;
  const benchWidth = bench === 'full' ? Math.min(264, room) : Math.min(210, room);
  const benchFor = (seat, side) => (
    <SidePanel
      key={side}
      side={side}
      seatClass={SEAT_CLASS[seat]}
      name={tags[seat]}
      control={controlFor(seat)}
      score={score[seat]}
      stats={stats[seat]}
      effects={effects.filter((e) => e.player === seat)}
      compact={bench === 'compact'}
      style={
        side === 'bottom'
          ? {
              width: benchWidth,
              left: table.left - BENCH_GAP - benchWidth,
              bottom: table.canvasHeight - (table.top + table.height),
            }
          : { width: benchWidth, left: table.left + table.width + BENCH_GAP, top: table.top }
      }
    />
  );

  function winnerText() {
    if (vsBot) return winner === 0 ? 'You win!' : 'Computer wins';
    if (online) return winner === mySeat ? 'You win!' : 'Your friend wins';
    return `${names[winner]} wins!`;
  }

  return (
    <motion.div
      className="game"
      style={arenaStyle(THEMES[theme] ?? THEMES.neon)}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35 }}
    >
      <header className="hud">
        <button
          type="button"
          className="icon-button dark"
          aria-label={online ? 'Leave match' : 'Pause'}
          title={online ? 'Leave match' : 'Pause (Esc)'}
          onClick={() => (online ? setLeaving(true) : engineRef.current.pause())}
        >
          <Icon name={online ? 'close' : 'pause'} size={20} />
        </button>

        <div className="scoreboard">
          <ScoreSide
            seat={leftSeat}
            tag={tags[leftSeat]}
            label={names[leftSeat]}
            value={score[leftSeat]}
            align="left"
          />
          <span className="sb-mid" title={`First to ${WIN_SCORE} wins`}>
            to {WIN_SCORE}
          </span>
          <ScoreSide
            seat={rightSeat}
            tag={tags[rightSeat]}
            label={names[rightSeat]}
            value={score[rightSeat]}
            align="right"
          />
        </div>

        <SoundToggle className="dark" />
      </header>

      <div className="table-area">
        <canvas ref={canvasRef} className="table-canvas" />
        {bench && table && (
          <>
            {/* The bottom player's bench by the bottom half, the top player's by the top. */}
            {benchFor(leftSeat, 'bottom')}
            {benchFor(rightSeat, 'top')}
          </>
        )}
      </div>

      {/* Local and phone modes: the pause menu. */}
      {!online && status === STATUS.PAUSED && (
        <Overlay>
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
        </Overlay>
      )}

      {/* Online: connection trouble. */}
      {online && status !== STATUS.OVER && (iAmOffline || friendDropped) && (
        <Overlay>
          <h2>{iAmOffline ? 'Reconnecting…' : 'Friend disconnected'}</h2>
          <p className="tagline small">
            {iAmOffline
              ? 'Check your internet connection. The match continues when you are back.'
              : `Waiting for your friend to come back. If they're not back in ${graceLeft} s, you win.`}
          </p>
          <button type="button" className="button ghost" onClick={onMenu}>
            Leave match
          </button>
        </Overlay>
      )}

      {/* Online: leave the match? (the game keeps running for both players) */}
      {online && leaving && status !== STATUS.OVER && (
        <Overlay>
          <h2>Leave the match?</h2>
          <p className="tagline small">The game keeps running while this is open.</p>
          <button type="button" className="button primary" onClick={() => setLeaving(false)}>
            Keep playing
          </button>
          <button type="button" className="button ghost" onClick={onMenu}>
            Leave
          </button>
        </Overlay>
      )}

      {status === STATUS.OVER && winner !== null && (
        <Overlay>
          <p className={`winner ${SEAT_CLASS[winner]}`}>{winnerText()}</p>
          <p
            className="final-score"
            aria-label={`Final score ${score[leftSeat]} to ${score[rightSeat]}`}
          >
            <span className={SEAT_CLASS[leftSeat]}>{score[leftSeat]}</span>
            <span className="final-dash">–</span>
            <span className={SEAT_CLASS[rightSeat]}>{score[rightSeat]}</span>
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
        </Overlay>
      )}
    </motion.div>
  );
}
