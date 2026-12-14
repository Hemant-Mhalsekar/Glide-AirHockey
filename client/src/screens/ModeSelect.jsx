const MODES = [
  { id: 'local', name: 'Local 2 players', desc: 'Two players, one screen', ready: true },
  { id: 'bot', name: 'Vs computer', desc: 'Easy, Medium, Hard', ready: false },
  { id: 'pad', name: 'Phone controllers', desc: 'Scan a QR code to play', ready: false },
  { id: 'online', name: 'Online with a friend', desc: 'Share a room code', ready: false },
];

export default function ModeSelect({ onPick, onBack }) {
  return (
    <main className="menu">
      <h2 className="subtitle">Choose a mode</h2>
      <div className="mode-grid">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            className="mode-card"
            disabled={!m.ready}
            onClick={() => onPick(m.id)}
          >
            <span className="mode-name">{m.name}</span>
            <span className="mode-desc">{m.ready ? m.desc : 'Coming soon'}</span>
          </button>
        ))}
      </div>
      <button type="button" className="button ghost" onClick={onBack}>
        Back
      </button>
    </main>
  );
}
