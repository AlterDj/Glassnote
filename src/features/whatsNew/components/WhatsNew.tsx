import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useId } from 'react';
import { CloseIcon } from '@/components/ui/icons';
import { SPRING } from '@/components/ui/motion';
import { useSettings } from '@/features/settings';
import { RELEASES, releaseDay, releaseYear } from '../changes';

/**
 * Every change people can notice, newest first, along a line of ink: one dot per day
 * something shipped, the newest one lit. Opening it counts as having seen it.
 */
export function WhatsNew({ onClose }: { onClose(): void }) {
  const titleId = useId();
  const still = useReducedMotion();

  useEffect(() => {
    useSettings.getState().set({ whatsNewSeen: RELEASES[0].date });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal">
      <motion.div
        className="modal__scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
      />
      <motion.div
        className="modal__panel glass whats-new"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        initial={{ opacity: 0, y: 40, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 24, transition: { duration: 0.15 } }}
        transition={SPRING}
      >
        <header className="whats-new__head">
          <h2 id={titleId}>
            What’s new
            {/* A quick underline, written in as the panel opens. */}
            <svg className="whats-new__scribble" viewBox="0 0 140 12" aria-hidden="true">
              <motion.path
                d="M3 8.5c18-4 38-5.5 60-4.2 22 1.3 44 2.6 74-1.6"
                initial={{ pathLength: still ? 1 : 0 }}
                animate={{ pathLength: 1 }}
                transition={{ delay: 0.2, duration: 0.55, ease: 'easeOut' }}
              />
            </svg>
          </h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>

        <ol className="whats-new__list">
          {RELEASES.map((r, i) => (
            <motion.li
              key={r.date}
              className="whats-new__release"
              data-latest={i === 0 || undefined}
              initial={still ? false : { opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.12 + Math.min(i, 6) * 0.05, duration: 0.3, ease: 'easeOut' }}
            >
              <span className="whats-new__dot" aria-hidden="true" />
              <h3>
                <time dateTime={r.date}>
                  {releaseDay(r.date)}
                  {(i === 0 || releaseYear(r.date) !== releaseYear(RELEASES[i - 1].date)) && (
                    <span className="whats-new__year"> {releaseYear(r.date)}</span>
                  )}
                </time>
                {i === 0 && <span className="whats-new__tag">Latest</span>}
              </h3>
              <ul>
                {r.changes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </motion.li>
          ))}
        </ol>

        <p className="whats-new__foot">…and it started here.</p>
      </motion.div>
    </div>
  );
}
