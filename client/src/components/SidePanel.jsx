// A player's bench beside the table: goals so far, shot speed like an arena
// radar gun, hits, and any power-up running. Each panel sits next to that
// player's own half, so the bottom player's is low on the left and the top
// player's high on the right.

import { AnimatePresence, motion } from 'motion/react';
import { WIN_SCORE, MAX_PUCK_SPEED } from '@glide/shared/constants.js';
import { POWER_UPS } from '@glide/shared/powerups.js';

// Puck speed in km/h, as if the table were a full-size 8-foot table
// (the playing surface's 700 units are 2.44 m long).
const METRES_PER_UNIT = 2.44 / 700;
export const toKmh = (unitsPerSecond) => unitsPerSecond * METRES_PER_UNIT * 3.6;
const TOP_KMH = toKmh(MAX_PUCK_SPEED);

const EFFECT_NOTES = {
  big: 'Your paddle is bigger',
  freeze: 'Their paddle is slowed',
  turbo: 'Every hit is faster',
};

export default function SidePanel({
  side, // 'bottom' | 'top': which half of the table this panel sits by
  seatClass, // 'bottom' | 'top': the player's colour
  name,
  control,
  score,
  stats,
  effects,
  compact,
  style,
}) {
  const last = stats.last;
  return (
    <motion.aside
      className={`bench at-${side} ${seatClass} ${compact ? 'compact' : ''}`}
      style={style}
      aria-label={`${name}: ${score} goals, ${stats.hits} hits`}
      initial={{ opacity: 0, x: side === 'bottom' ? -16 : 16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut', delay: 0.15 }}
    >
      <header className="bench-head">
        <span className="bench-paddle" aria-hidden="true" />
        <span className="bench-who">
          <span className="bench-name">{name}</span>
          {control && <span className="bench-control">{control}</span>}
        </span>
      </header>

      {/* One slot per goal needed to win. */}
      <div className="tally" aria-hidden="true">
        {Array.from({ length: WIN_SCORE }, (_, i) => (
          <span key={i} className="tally-slot">
            {i < score && (
              <motion.span
                className="tally-puck"
                initial={{ scale: 0.2, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 520, damping: 16 }}
              />
            )}
          </span>
        ))}
      </div>

      <div className="radar">
        <span className="radar-label">Last shot</span>
        <span className="radar-reading">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={stats.shots}
              className="radar-value"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.16 }}
            >
              {last ? last.toFixed(1) : '–'}
            </motion.span>
          </AnimatePresence>
          <span className="radar-unit">km/h</span>
        </span>
        {!compact && (
          <span className="radar-meter" aria-hidden="true">
            <motion.span
              className="radar-fill"
              animate={{ scaleX: Math.min(1, last / TOP_KMH) }}
              transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            />
            {stats.best > 0 && (
              <span
                className="radar-best"
                style={{ left: `${Math.min(100, (stats.best / TOP_KMH) * 100)}%` }}
              />
            )}
          </span>
        )}
      </div>

      {!compact && (
        <dl className="bench-stats">
          <div>
            <dt>Fastest</dt>
            <dd>{stats.best ? `${stats.best.toFixed(1)} km/h` : '–'}</dd>
          </div>
          <div>
            <dt>Hits</dt>
            <dd>{stats.hits}</dd>
          </div>
        </dl>
      )}

      <AnimatePresence>
        {effects.map((e) => (
          <motion.div
            key={e.type}
            className="bench-effect"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
          >
            <span className="effect-name">
              {POWER_UPS[e.type]?.label ?? e.type}
              <span className="effect-time">{Math.ceil(e.timeLeft)} s</span>
            </span>
            {!compact && <span className="effect-note">{EFFECT_NOTES[e.type]}</span>}
            <span className="effect-bar" aria-hidden="true">
              <span
                style={{
                  transform: `scaleX(${Math.max(0, e.timeLeft / (POWER_UPS[e.type]?.duration ?? 8))})`,
                }}
              />
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </motion.aside>
  );
}
