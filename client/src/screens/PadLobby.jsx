// The big-screen lobby for phone controllers: shows a QR code and who has joined.

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { padLink } from '../net/socket.js';

const SEATS = [
  { name: 'Player 1', className: 'bottom', fallback: 'Mouse, until a phone joins' },
  { name: 'Player 2', className: 'top', fallback: 'Computer, until a phone joins' },
];

export default function PadLobby({ padHost, onStart, onBack }) {
  const [info, setInfo] = useState(padHost.info);
  const [link, setLink] = useState(null);
  const [qr, setQr] = useState(null);

  useEffect(() => {
    padHost.listen(setInfo);
  }, [padHost]);

  useEffect(() => {
    if (!info.code) return undefined;
    let cancelled = false;
    padLink(info.code).then(async (url) => {
      const svg = await QRCode.toString(url, {
        type: 'svg',
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#070b18', light: '#ffffff' },
      });
      if (!cancelled) {
        setLink(url);
        setQr(svg);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [info.code]);

  const phones = info.seats.filter((s) => s.taken).length;

  return (
    <main className="menu">
      <h2 className="subtitle">Phone controllers</h2>

      {info.status === 'error' && (
        <div className="notice" role="alert">
          <strong>Can&apos;t reach the game server.</strong>
          <span>
            Run <code>npm run dev</code> (it starts the website and the server together), then
            reload this page.
          </span>
        </div>
      )}

      {info.status !== 'error' && (
        <div className="lobby">
          <div className="qr-card">
            {qr ? (
              <div
                className="qr"
                role="img"
                aria-label={`QR code for ${link}`}
                dangerouslySetInnerHTML={{ __html: qr }}
              />
            ) : (
              <div className="qr qr-loading">Opening a room…</div>
            )}
            <p className="room-code" aria-label="Room code">
              {info.code ?? '·····'}
            </p>
            <p className="tagline small">
              Scan with your phone camera
              {link && (
                <>
                  , or open <strong className="link-text">{link}</strong>
                </>
              )}
            </p>
          </div>

          <ul className="seat-list">
            {SEATS.map((s, i) => {
              const seat = info.seats[i];
              const state = !seat?.taken ? 'waiting' : seat.connected ? 'joined' : 'dropped';
              return (
                <li key={s.name} className={`seat ${s.className} ${state}`}>
                  <span className={`dot ${s.className}`} />
                  <span className="seat-name">{s.name}</span>
                  <span className="seat-state">
                    {state === 'joined' && '📱 Phone connected'}
                    {state === 'dropped' && 'Phone disconnected — rescan to rejoin'}
                    {state === 'waiting' && s.fallback}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="menu-buttons">
        <button
          type="button"
          className="button primary"
          disabled={info.status !== 'ready'}
          onClick={onStart}
        >
          {phones === 0 ? 'Start without phones' : 'Start'}
        </button>
        <button type="button" className="button ghost" onClick={onBack}>
          Back
        </button>
      </div>
    </main>
  );
}
