// The phone side: a big touchpad that moves your paddle on the laptop or TV.
// Opened from the QR code at /pad/CODE.

import { useEffect, useRef, useState } from 'react';
import { EVENTS } from '@glide/shared/events.js';
import { connect } from '../net/socket.js';
import { getSettings } from '../settings.js';

const SEND_EVERY_MS = 16; // about 60 updates a second
const COLORS = ['var(--bottom)', 'var(--top)'];

function tokenKey(code) {
  return `glide:pad:${code}`;
}

function readToken(code) {
  try {
    return localStorage.getItem(tokenKey(code));
  } catch {
    return null;
  }
}

function saveToken(code, token) {
  try {
    localStorage.setItem(tokenKey(code), token);
  } catch {
    // Without storage, a reconnect just takes a free seat.
  }
}

function vibrate(pattern) {
  if (!getSettings().vibration) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Not supported (e.g. iPhone): no buzz.
  }
}

const MESSAGES = {
  connecting: 'Connecting…',
  'not-found': 'No game with that code. Check the code on the big screen.',
  full: 'This game already has two phones.',
  closed: 'The game on the big screen was closed.',
  unreachable: "Can't reach the game server.",
};

export default function Pad({ code: initialCode }) {
  const [code, setCode] = useState((initialCode || '').toUpperCase());
  const [typed, setTyped] = useState('');
  const [state, setState] = useState(initialCode ? 'connecting' : 'enter-code');
  const [seat, setSeat] = useState(null);
  const [score, setScore] = useState([0, 0]);
  const [banner, setBanner] = useState(null);
  const [touching, setTouching] = useState(false);
  const socketRef = useRef(null);
  const areaRef = useRef(null);
  const pending = useRef(undefined); // latest position not yet sent (undefined = nothing new)
  const wakeLock = useRef(null);

  // Connect and take a seat.
  useEffect(() => {
    if (!code) return undefined;
    const socket = connect();
    socketRef.current = socket;

    const join = () =>
      socket.emit(EVENTS.PAD_JOIN, { code, token: readToken(code) }, (res) => {
        if (!res?.ok) {
          setState(res?.reason ?? 'not-found');
          return;
        }
        saveToken(code, res.token);
        setSeat(res.seat);
        setState('ready');
        vibrate(30);
      });

    socket.on('connect', join); // also re-joins (same seat) after a reconnect
    socket.on('connect_error', () => setState((s) => (s === 'ready' ? s : 'unreachable')));
    socket.on('disconnect', () => setState((s) => (s === 'closed' ? s : 'connecting')));
    socket.on(EVENTS.ROOM_CLOSED, () => setState('closed'));
    socket.on(EVENTS.PAD_FEEDBACK, (msg) => {
      if (msg.kind === 'hit') vibrate(Math.round(10 + 30 * (msg.strength ?? 0.5)));
      if (msg.kind === 'goal' || msg.kind === 'over' || msg.kind === 'score') {
        if (msg.score) setScore(msg.score);
      }
      if (msg.kind === 'goal') {
        vibrate([60, 40, 60]);
        setBanner(msg.mine ? 'GOAL!' : 'Conceded');
        setTimeout(() => setBanner(null), 1200);
      }
      if (msg.kind === 'over') {
        vibrate(msg.mine ? [80, 50, 80, 50, 160] : 300);
        setBanner(msg.mine ? 'You win!' : 'You lose');
      }
      if (msg.kind === 'restart') setBanner(null);
    });

    // Send at most one position per frame.
    const timer = setInterval(() => {
      if (pending.current === undefined || !socket.connected) return;
      socket.emit(EVENTS.PAD_INPUT, pending.current);
      pending.current = undefined;
    }, SEND_EVERY_MS);

    return () => {
      clearInterval(timer);
      socket.close();
      socketRef.current = null;
    };
  }, [code]);

  // Keep the screen awake while playing.
  async function keepAwake() {
    try {
      if (!wakeLock.current && navigator.wakeLock) {
        wakeLock.current = await navigator.wakeLock.request('screen');
        wakeLock.current.addEventListener('release', () => {
          wakeLock.current = null;
        });
      }
    } catch {
      // Not supported or refused: the screen may dim, but the pad still works.
    }
  }

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && state === 'ready') keepAwake();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [state]);

  function position(e) {
    const rect = areaRef.current.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  }

  function onDown(e) {
    e.preventDefault();
    areaRef.current.setPointerCapture?.(e.pointerId);
    keepAwake();
    setTouching(true);
    pending.current = position(e);
  }

  function onMove(e) {
    if (!touching) return;
    e.preventDefault();
    pending.current = position(e);
  }

  function onUp() {
    setTouching(false);
    pending.current = null;
  }

  if (state === 'enter-code') {
    return (
      <main className="menu">
        <h2 className="subtitle">Join a game</h2>
        <p className="tagline">Type the code shown on the big screen.</p>
        <form
          className="menu-buttons"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim()) {
              setCode(typed.trim().toUpperCase());
              setState('connecting');
            }
          }}
        >
          <input
            className="code-input"
            value={typed}
            onChange={(e) => setTyped(e.target.value.toUpperCase())}
            maxLength={5}
            autoCapitalize="characters"
            autoComplete="off"
            aria-label="Game code"
            placeholder="ABCDE"
          />
          <button type="submit" className="button primary">
            Join
          </button>
        </form>
      </main>
    );
  }

  if (state !== 'ready' || seat === null) {
    return (
      <main className="menu">
        <h2 className="subtitle">{state === 'connecting' ? 'Glide' : 'Not connected'}</h2>
        <p className="tagline">{MESSAGES[state] ?? MESSAGES.connecting}</p>
        {state !== 'connecting' && (
          <button
            type="button"
            className="button"
            onClick={() => {
              setTyped('');
              setCode('');
              setState('enter-code');
            }}
          >
            Enter a code
          </button>
        )}
      </main>
    );
  }

  const color = COLORS[seat];
  const mine = score[seat];
  const theirs = score[1 - seat];

  return (
    <div className="pad" style={{ '--pad-color': color }}>
      <header className="pad-header">
        <span className="pad-player">Player {seat + 1}</span>
        <span className="pad-score">
          {mine} – {theirs}
        </span>
      </header>
      <div
        ref={areaRef}
        className={`pad-area ${seat === 0 ? 'goal-bottom' : 'goal-top'} ${touching ? 'touching' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        role="application"
        aria-label="Touchpad: drag to move your paddle"
      >
        <span className="pad-hint">{touching ? '' : 'Drag here to move your paddle'}</span>
        {banner && <span className="pad-banner">{banner}</span>}
      </div>
    </div>
  );
}
