import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SPRING } from '@/components/ui/motion';
import { CARDS } from '@/features/tutorial/cards';
import { Illustration } from './illustrations';

/**
 * The tutorial: a card for each thing Glassnote can do, with a small animation of it.
 * Swipe, use the arrows or the keyboard; Skip or Done closes it.
 */
export function Tutorial({ onClose }: { onClose(): void }) {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const card = CARDS[index];
  const last = index === CARDS.length - 1;

  const go = useCallback(
    (step: number) => {
      const next = index + step;
      if (next < 0) return;
      if (next >= CARDS.length) return onClose();
      setDir(step);
      setIndex(next);
    },
    [index, onClose],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, onClose]);

  // A sideways swipe on the card turns it.
  const start = useRef<{ x: number; y: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    start.current = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) go(dx < 0 ? 1 : -1);
  };

  return (
    <motion.div
      className="tut glass"
      role="dialog"
      aria-label="Tutorial"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.13 } }}
      transition={SPRING}
    >
      <header className="tut__head">
        <span className="tut__count">
          {index + 1} of {CARDS.length}
        </span>
        <button type="button" className="soft-button" onClick={onClose}>
          {last ? 'Close' : 'Skip'}
        </button>
      </header>

      <div
        className="tut__stage"
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerCancel={() => (start.current = null)}
      >
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.section
            key={card.art}
            className="tut__card"
            aria-live="polite"
            initial={{ opacity: 0, x: 28 * dir }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -28 * dir, transition: { duration: 0.12 } }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <div className="tut__art">
              <Illustration art={card.art} />
            </div>
            <div className="tut__text">
              <h2>{card.title}</h2>
              <p>{card.text}</p>
            </div>
          </motion.section>
        </AnimatePresence>
      </div>

      <footer className="tut__foot">
        <button type="button" className="soft-button" disabled={index === 0} onClick={() => go(-1)}>
          Back
        </button>
        <div className="tut__dots" role="tablist" aria-label="Cards">
          {CARDS.map((c, i) => (
            <button
              key={c.art}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={c.title}
              className="tut__dot"
              onClick={() => {
                setDir(i > index ? 1 : -1);
                setIndex(i);
              }}
            />
          ))}
        </div>
        <button type="button" className="solid-button" onClick={() => go(1)}>
          {last ? 'Start writing' : 'Next'}
        </button>
      </footer>
    </motion.div>
  );
}
