// Online lobby: create a room or join one, share the link, press Ready.

import { useEffect, useRef, useState } from 'react';
import { getSettings } from '../settings.js';
import { Screen } from '../components/ui.jsx';

const ERRORS = {
  'not-found': 'No room with that code. Check it and try again.',
  full: 'That room already has two players.',
};

export default function OnlineLobby({ client, joinCode, onPlaying, onBack }) {
  const [info, setInfo] = useState(client.info);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const autoJoined = useRef(false);

  useEffect(() => {
    client.listen(setInfo);
  }, [client]);

  // Opened from a /join/CODE link: join once, as soon as we're connected.
  useEffect(() => {
    if (!joinCode || autoJoined.current || info.connection !== 'online') return;
    autoJoined.current = true;
    client.join(joinCode);
  }, [joinCode, info.connection, client]);

  // Both ready: the server starts the match.
  useEffect(() => {
    if (info.lobby?.phase === 'playing') onPlaying();
  }, [info.lobby?.phase, onPlaying]);

  const link = info.code ? `${window.location.origin}/join/${info.code}` : null;

  async function share() {
    if (!link) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Glide', text: 'Play air hockey with me!', url: link });
        return;
      }
    } catch {
      // Share sheet closed or not allowed: fall back to copying.
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: the link is on screen to copy by hand.
    }
  }

  if (info.connection === 'unreachable') {
    return (
      <Screen>
        <h2 className="subtitle">Online</h2>
        <div className="notice" role="alert">
          <strong>Can&apos;t reach the game server.</strong>
          <span>
            Run <code>npm run dev</code> (it starts the website and the server together), then
            reload. On the live site, the server may be waking up: wait a minute and reload.
          </span>
        </div>
        <button type="button" className="button ghost" onClick={onBack}>
          Back
        </button>
      </Screen>
    );
  }

  // Not in a room yet: create or join.
  if (!info.code) {
    const connecting = info.connection !== 'online';
    return (
      <Screen>
        <h2 className="subtitle">Play online</h2>
        <p className="tagline">Play a friend on another phone or computer.</p>
        <div className="menu-buttons">
          <button
            type="button"
            className="button primary"
            disabled={connecting || busy}
            onClick={() => {
              setBusy(true);
              client.create({ powerUps: getSettings().powerUps }).finally(() => setBusy(false));
            }}
          >
            {connecting ? 'Connecting…' : 'Create a room'}
          </button>
        </div>
        <form
          className="join-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!typed.trim()) return;
            setBusy(true);
            client.join(typed).finally(() => setBusy(false));
          }}
        >
          <label htmlFor="room-code" className="tagline small">
            Or join a friend&apos;s room
          </label>
          <div className="join-row">
            <input
              id="room-code"
              className="code-input"
              value={typed}
              onChange={(e) => setTyped(e.target.value.toUpperCase())}
              maxLength={5}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="CODE"
            />
            <button type="submit" className="button" disabled={connecting || busy || !typed}>
              Join
            </button>
          </div>
          {info.error && (
            <p className="form-error" role="alert">
              {ERRORS[info.error] ?? 'Could not join that room.'}
            </p>
          )}
        </form>
        <button type="button" className="button ghost" onClick={onBack}>
          Back
        </button>
      </Screen>
    );
  }

  // In a room: wait for the friend, then both press Ready.
  const players = info.lobby?.players ?? [];
  const me = players[info.seat];
  const friend = players[1 - info.seat];
  const friendState = !friend?.joined
    ? 'Waiting for your friend to join…'
    : !friend.connected
      ? 'Reconnecting…'
      : friend.ready
        ? 'Ready'
        : 'Joined, not ready yet';

  return (
    <Screen>
      <h2 className="subtitle">Room</h2>
      <div className="lobby">
        <div className="qr-card board">
          <p className="room-code" aria-label="Room code">
            {info.code}
          </p>
          <p className="tagline small">
            Send your friend this link: <strong className="link-text">{link}</strong>
          </p>
          <p className="tagline small">
            Power-ups: <strong>{info.lobby?.powerUps ? 'on' : 'off'}</strong>
            {info.seat === 0 ? ' (change in Settings before creating a room)' : ' (the host chose)'}
          </p>
          <button type="button" className="button" onClick={share}>
            {copied ? 'Link copied' : navigator.share ? 'Share link' : 'Copy link'}
          </button>
        </div>

        <ul className="seat-list board">
          <li className={`seat ${info.seat === 0 ? 'bottom' : 'top'} joined`}>
            <span
              className={`seat-paddle ${info.seat === 0 ? 'bottom' : 'top'}`}
              aria-hidden="true"
            />
            <span className="seat-name">You</span>
            <span className="seat-state">{me?.ready ? 'Ready' : 'Not ready'}</span>
          </li>
          <li
            className={`seat ${info.seat === 0 ? 'top' : 'bottom'} ${friend?.joined ? 'joined' : ''}`}
          >
            <span
              className={`seat-paddle ${info.seat === 0 ? 'top' : 'bottom'}`}
              aria-hidden="true"
            />
            <span className="seat-name">Friend</span>
            <span className="seat-state">{friendState}</span>
          </li>
        </ul>
      </div>

      <div className="menu-buttons">
        <button
          type="button"
          className="button primary"
          disabled={me?.ready || info.connection !== 'online'}
          onClick={() => client.ready()}
        >
          {me?.ready ? 'Waiting for friend…' : 'Ready'}
        </button>
        <button type="button" className="button ghost" onClick={onBack}>
          Leave room
        </button>
      </div>
    </Screen>
  );
}
