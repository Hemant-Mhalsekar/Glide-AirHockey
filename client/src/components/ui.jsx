// Shared pieces of the menus: the rink painted under every menu, the puck,
// small line icons, and the slide between screens.

import { motion } from 'motion/react';

// The ice: boards round the edge, the red centre line, two blue lines and the
// centre faceoff circle. Purely decoration, so hidden from screen readers.
export function Rink() {
  return (
    <div className="rink" aria-hidden="true">
      <span className="rink-line blue near" />
      <span className="rink-line red" />
      <span className="rink-line blue far" />
      <span className="rink-circle" />
      <span className="rink-dot" />
    </div>
  );
}

// A puck seen from above: black rubber with a worn ring round the edge.
export function PuckMark({ className = '' }) {
  return (
    <svg className={`puck-mark ${className}`} viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="48" fill="#16181c" />
      <circle cx="50" cy="50" r="39" fill="none" stroke="#2c3038" strokeWidth="3" />
      <path
        d="M22 34 A34 34 0 0 1 46 17"
        fill="none"
        stroke="#4a505b"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}

// One slide for every menu screen change: a short glide in from the side,
// the way a puck comes across the ice. Reduced motion turns it into a fade.
export function Screen({ className = '', children, ...rest }) {
  return (
    <motion.main
      className={`menu ${className}`}
      initial={{ opacity: 0, x: 28 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -28 }}
      transition={{ duration: 0.2, ease: [0.2, 0.7, 0.2, 1] }}
      {...rest}
    >
      {children}
    </motion.main>
  );
}

const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

// Line icons drawn for Glide, all on a 24px grid with the same stroke.
export function Icon({ name, size = 24 }) {
  const paths = {
    // Two paddles facing each other across a line: two players, one screen.
    local: (
      <>
        <path d="M3 12h18" />
        <circle cx="12" cy="5.5" r="3" />
        <circle cx="12" cy="18.5" r="3" />
      </>
    ),
    // A paddle against a small chip: the computer.
    bot: (
      <>
        <rect x="13" y="3" width="8" height="8" rx="1.5" />
        <path d="M15.5 1.5v1.5M18.5 1.5v1.5M15.5 11v1.5M18.5 11v1.5" />
        <circle cx="7" cy="16" r="4.5" />
        <circle cx="7" cy="16" r="1.5" />
      </>
    ),
    phone: (
      <>
        <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
        <circle cx="12" cy="14" r="3" />
        <path d="M10.5 5.5h3" />
      </>
    ),
    // Two rinks joined by a link: online.
    online: (
      <>
        <path d="M9.5 14.5l5-5" />
        <path d="M11 6.5l1.8-1.8a4 4 0 0 1 5.6 5.6L16.6 12" />
        <path d="M13 17.5l-1.8 1.8a4 4 0 0 1-5.6-5.6L7.4 12" />
      </>
    ),
    pause: (
      <>
        <path d="M9 6v12M15 6v12" />
      </>
    ),
    close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
    soundOn: (
      <>
        <path d="M4 9.5h3l4.5-4v13L7 14.5H4z" />
        <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
      </>
    ),
    soundOff: (
      <>
        <path d="M4 9.5h3l4.5-4v13L7 14.5H4z" />
        <path d="M16 9.5l5 5M21 9.5l-5 5" />
      </>
    ),
    back: <path d="M14.5 5.5L8 12l6.5 6.5" />,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...STROKE}>
      {paths[name]}
    </svg>
  );
}
