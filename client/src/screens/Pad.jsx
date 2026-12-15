// The phone side: a big touchpad that moves your paddle on the laptop or TV.
// Opened from the QR code at /pad/CODE.

import { useEffect, useRef, useState } from 'react';
import { EVENTS } from '@glide/shared/events.js';
import { connect } from '../net/socket.js';
import { createPadLink } from '../net/directLink.js';
import { getSettings, updateSettings } from '../settings.js';
import { createTiltController, requestTiltPermission, isLandscape } from '../game/tilt.js';
import { Rink, Screen } from '../components/ui.jsx';

// Send input as soon as it happens, but not more than about once per screen refresh.
const MIN_SEND_GAP_MS = 12;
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
  const [control, setControl] = useState(getSettings().padControl); // 'touch' | 'tilt'
  // 'off' | 'asking' | 'on' | 'denied' | 'unsupported' | 'no-sensor'
  const [tiltStatus, setTiltStatus] = useState('off');
  const [landscape, setLandscape] = useState(false);
  const socketRef = useRef(null);
  const areaRef = useRef(null);
  const marbleRef = useRef(null);
  const tiltRef = useRef(null);
  const touchingRef = useRef(false);
  const pending = useRef(undefined); // latest position not yet sent (undefined = nothing new)
  const lastSent = useRef(null);
  const pendingLunge = useRef(false); // a flick waiting to be sent
  const flushRef = useRef(() => {}); // sends pending input now (set up with the connection)
  const [link, setLink] = useState('server'); // 'connecting' | 'direct' | 'server'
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
        padLink.start(); // try a direct link to the laptop (falls back to the server)
        vibrate(30);
      });

    const padLink = createPadLink(socket, setLink);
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

    // Input: { x, y, t } positions, { up: true, t } when let go; t = when it happened
    // on this phone, so the laptop can replay the motion with even timing.
    let lastSendAt = -Infinity;
    function flush() {
      if (pending.current === undefined && !pendingLunge.current) return;
      let msg = pending.current === undefined ? lastSent.current : pending.current;
      if (pendingLunge.current && msg && !msg.up) {
        msg = { ...msg, t: performance.now(), lunge: true }; // a flick rides on the latest position
      }
      pendingLunge.current = false;
      if (pending.current !== undefined) lastSent.current = pending.current;
      pending.current = undefined;
      if (!msg) return;
      lastSendAt = performance.now();
      // Fastest path first: straight to the laptop; otherwise via the server.
      if (padLink.send(msg)) return;
      if (!socket.connected) return;
      if (msg.up || msg.lunge) socket.emit(EVENTS.PAD_INPUT, msg);
      else socket.volatile.emit(EVENTS.PAD_INPUT, msg); // a newer position replaces it anyway
    }
    flushRef.current = () => {
      if (performance.now() - lastSendAt >= MIN_SEND_GAP_MS) flush();
    };
    // Anything held back by the gap goes out on the next screen refresh.
    let raf = requestAnimationFrame(function loop() {
      flush();
      raf = requestAnimationFrame(loop);
    });

    return () => {
      cancelAnimationFrame(raf);
      flushRef.current = () => {};
      padLink.close();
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

  // ----- Tilt controls -----

  function stopTilt() {
    tiltRef.current?.stop();
    tiltRef.current = null;
  }

  useEffect(() => stopTilt, []);

  useEffect(() => {
    const check = () => setLandscape(isLandscape());
    check();
    window.addEventListener('orientationchange', check);
    window.addEventListener('resize', check);
    return () => {
      window.removeEventListener('orientationchange', check);
      window.removeEventListener('resize', check);
    };
  }, []);

  function chooseControl(next) {
    setControl(next);
    updateSettings({ padControl: next });
    if (next === 'touch') {
      stopTilt();
      setTiltStatus('off');
      pending.current = { up: true, t: performance.now() }; // let go of the paddle
      flushRef.current();
    }
  }

  // Must run straight from a tap: iPhones only show the permission prompt then.
  async function enableTilt() {
    keepAwake();
    setTiltStatus('asking');
    const permission = await requestTiltPermission();
    if (permission !== 'granted') {
      setTiltStatus(permission);
      return;
    }
    stopTilt();
    tiltRef.current = createTiltController({
      onMove: (pos) => {
        if (marbleRef.current) {
          // Keep the whole marble inside the pad, even at the edges.
          marbleRef.current.style.left = `calc(28px + (100% - 56px) * ${pos.x})`;
          marbleRef.current.style.top = `calc(28px + (100% - 56px) * ${pos.y})`;
        }
        if (touchingRef.current) return; // a finger on the pad wins
        pending.current = pos; // { x, y, t }
        flushRef.current();
      },
      onFlick: () => {
        pendingLunge.current = true;
        flushRef.current();
        vibrate(15);
      },
      onNoSensor: () => {
        stopTilt();
        setTiltStatus('no-sensor');
      },
    });
    setTiltStatus('on');
  }

  const rectRef = useRef(null); // the pad's position, measured once per touch

  /** Finger position on the pad (0..1) and when it happened. */
  function position(e) {
    const rect = rectRef.current ?? areaRef.current.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
      t: e.timeStamp || performance.now(),
    };
  }

  function onDown(e) {
    e.preventDefault();
    areaRef.current.setPointerCapture?.(e.pointerId);
    rectRef.current = areaRef.current.getBoundingClientRect();
    keepAwake();
    setTouching(true);
    touchingRef.current = true;
    pending.current = position(e);
    flushRef.current();
  }

  function onMove(e) {
    if (!touchingRef.current) return;
    e.preventDefault();
    pending.current = position(e);
    flushRef.current();
  }

  function onUp(e) {
    setTouching(false);
    touchingRef.current = false;
    rectRef.current = null;
    // In tilt mode the paddle keeps following the tilt; in touch mode it stops.
    if (control === 'touch' || tiltStatus !== 'on') {
      pending.current = { up: true, t: e?.timeStamp || performance.now() };
      flushRef.current();
    }
  }

  if (state === 'enter-code') {
    return (
      <>
        <Rink />
        <Screen>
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
        </Screen>
      </>
    );
  }

  if (state !== 'ready' || seat === null) {
    return (
      <>
        <Rink />
        <Screen>
          <h2 className="subtitle">{state === 'connecting' ? 'Connecting' : 'Not connected'}</h2>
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
        </Screen>
      </>
    );
  }

  const color = COLORS[seat];
  const mine = score[seat];
  const theirs = score[1 - seat];

  const tiltOn = control === 'tilt' && tiltStatus === 'on';
  const TILT_MESSAGES = {
    denied: 'Motion access was not allowed. Tap Enable tilt to try again, or use Touch.',
    unsupported:
      "This browser doesn't share motion sensors here. Tilt needs the site on https:// (the live site is). Use Touch for now.",
    'no-sensor': 'No motion readings came through. This phone may not have the sensor. Use Touch.',
  };

  return (
    <div className="pad" style={{ '--pad-color': color }}>
      <header className="pad-header">
        <span className="pad-player">Player {seat + 1}</span>
        <div className="segmented pad-mode" role="radiogroup" aria-label="Control">
          {['touch', 'tilt'].map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={control === m}
              className={control === m ? 'active' : ''}
              onClick={() => chooseControl(m)}
            >
              {m === 'touch' ? 'Touch' : 'Tilt'}
            </button>
          ))}
        </div>
        <span className="pad-score">
          {mine} – {theirs}
        </span>
      </header>
      <div
        ref={areaRef}
        className={`pad-area ${seat === 0 ? 'goal-bottom' : 'goal-top'} ${touching || tiltOn ? 'touching' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        role="application"
        aria-label={
          tiltOn ? 'Tilt your phone to move your paddle' : 'Touchpad: drag to move your paddle'
        }
      >
        {control === 'touch' && (
          <span className="pad-hint">{touching ? '' : 'Drag here to move your paddle'}</span>
        )}

        {control === 'tilt' && !tiltOn && (
          <div className="tilt-setup" onPointerDown={(e) => e.stopPropagation()}>
            <p className="pad-hint">
              Hold your phone comfortably, then tilt it to move. Flick it forward to smash.
            </p>
            {TILT_MESSAGES[tiltStatus] && (
              <p className="tilt-error" role="alert">
                {TILT_MESSAGES[tiltStatus]}
              </p>
            )}
            <button
              type="button"
              className="button primary"
              disabled={tiltStatus === 'asking'}
              onClick={enableTilt}
            >
              {tiltStatus === 'asking' ? 'Waiting…' : 'Enable tilt'}
            </button>
          </div>
        )}

        {tiltOn && (
          <>
            <span ref={marbleRef} className="tilt-marble" aria-hidden="true" />
            {landscape && <span className="pad-hint">Turn your phone upright for tilt</span>}
          </>
        )}

        {banner && <span className="pad-banner">{banner}</span>}
        <span className={`pad-link ${link}`} aria-live="polite">
          {link === 'direct' ? 'Direct link' : link === 'connecting' ? 'Linking…' : 'Via server'}
        </span>
      </div>
      {tiltOn && (
        <div className="tilt-bar">
          <button type="button" className="button" onClick={() => tiltRef.current?.recenter()}>
            Re-centre
          </button>
          <span className="setting-hint">Flick forward to smash</span>
        </div>
      )}
    </div>
  );
}
