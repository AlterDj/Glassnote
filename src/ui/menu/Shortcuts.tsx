import { motion } from 'motion/react';
import { useEffect } from 'react';
import { SHORTCUT_GROUPS } from '../../engine/input/shortcuts';
import { SPRING } from '@/components/ui/motion';
import { CloseIcon, TutorialIcon } from '@/components/ui/icons';

/** Every keyboard shortcut, in groups, with the tutorial a tap away. Opened with "?". */
export function Shortcuts({ onClose, onTutorial }: { onClose(): void; onTutorial(): void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <motion.div
      className="shortcuts-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        className="shortcuts glass"
        role="dialog"
        aria-label="Keyboard shortcuts"
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12 } }}
        transition={SPRING}
      >
        <header className="shortcuts__head">
          <h2>Keyboard shortcuts</h2>
          <button type="button" className="soft-button" onClick={onTutorial}>
            <TutorialIcon />
            Tutorial
          </button>
          <button type="button" className="icon-button" aria-label="Close" data-tip="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <div className="shortcuts__groups">
          {SHORTCUT_GROUPS.map((g) => (
            <section key={g.title} className="shortcuts__group">
              <h3>{g.title}</h3>
              <dl>
                {g.items.map(([what, keys]) => (
                  <div key={what} className="shortcuts__row">
                    <dt>{what}</dt>
                    <dd>
                      <kbd>{keys}</kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}
