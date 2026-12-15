import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { unlock } from '../game/audio.js';
import { WIN_SCORE } from '@glide/shared/constants.js';
import SoundToggle from '../components/SoundToggle.jsx';
import { PuckMark, Screen } from '../components/ui.jsx';

// The puck slides in and lands on the "i" once per visit, not every time you
// come back to this screen.
let introPlayed = false;

// Ice friction: fast at first, then a long slow stop.
const SLIDE = [0.12, 0.75, 0.18, 1];

export default function Home({ onPlay, onSettings }) {
  const [showHelp, setShowHelp] = useState(false);
  const reduce = useReducedMotion();
  const [intro] = useState(() => {
    const play = !introPlayed && !reduce;
    introPlayed = true;
    return play;
  });

  // After the puck lands, the rest of the screen comes up.
  const after = (delay) =>
    intro
      ? {
          initial: { opacity: 0, y: 8 },
          animate: { opacity: 1, y: 0 },
          transition: { delay, duration: 0.35, ease: 'easeOut' },
        }
      : {};

  return (
    <Screen className="home">
      <SoundToggle className="corner" />

      <h1 className="wordmark" aria-label="Glide">
        <span aria-hidden="true">gl</span>
        <motion.span
          className="wm-i"
          aria-hidden="true"
          // The stem dips a little when the puck lands on it.
          initial={intro ? { scaleY: 1 } : false}
          animate={intro ? { scaleY: [1, 1, 0.9, 1] } : undefined}
          transition={{ duration: 1.25, times: [0, 0.78, 0.86, 1] }}
        >
          ı
          <motion.span
            className="wm-puck"
            initial={intro ? { x: '-55vw', y: '0.12em', rotate: -720 } : false}
            animate={{ x: 0, y: 0, rotate: 0 }}
            transition={{ duration: 1, ease: SLIDE }}
          >
            <PuckMark />
          </motion.span>
        </motion.span>
        <span aria-hidden="true">de</span>
      </h1>

      <div className="home-below">
        <motion.p className="lede" {...after(0.85)}>
          Air hockey for two. Share one screen, use your phones as paddles, or play a friend online.
        </motion.p>

        <motion.div className="home-actions" {...after(0.95)}>
          <button
            type="button"
            className="button primary big"
            onClick={() => {
              unlock(); // browsers allow sound only after a click
              onPlay();
            }}
          >
            Play
          </button>
          <div className="quiet-row">
            <button
              type="button"
              className="button ghost"
              aria-expanded={showHelp}
              onClick={() => setShowHelp((s) => !s)}
            >
              How to play
            </button>
            <button type="button" className="button ghost" onClick={onSettings}>
              Settings
            </button>
          </div>
        </motion.div>

        <AnimatePresence initial={false}>
          {showHelp && (
            <motion.section
              className="help board"
              aria-label="How to play"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
            >
              <div className="help-inner">
                <p>
                  First to <strong>{WIN_SCORE}</strong> goals wins. Keep your paddle in your own
                  half.
                </p>
                <dl>
                  <dt>
                    <span className="dot bottom" /> Player 1
                  </dt>
                  <dd>Bottom of the table. Mouse, or drag a finger.</dd>
                  <dt>
                    <span className="dot top" /> Player 2
                  </dt>
                  <dd>Top. Arrow keys, or the computer in Vs computer.</dd>
                  <dt>Pause</dt>
                  <dd>
                    <kbd>Esc</kbd> or <kbd>P</kbd>
                  </dd>
                  <dt>Stalling</dt>
                  <dd>A slow puck left in one half for 5 seconds goes to the other player.</dd>
                </dl>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>
    </Screen>
  );
}
