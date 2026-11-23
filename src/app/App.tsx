import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useEffectsMode } from '@/hooks/effects';
import { Editor } from '@/features/editor';
import { Library } from '@/features/library';
import { OPEN, SCREEN_SPRING } from './screenClip';
import { useAppPreferences } from './useAppPreferences';
import { useScreens } from './useScreens';

export function App() {
  const { view, link, setLink, origin, leaveRef, back, open, openLive } = useScreens();
  useAppPreferences();

  // The page background already matches the paper, so there is nothing to show while loading.
  // Light effects: no blur, and animations that only fade, for slower devices.
  const effects = useEffectsMode();

  return (
    <MotionConfig reducedMotion={effects === 'light' ? 'always' : 'user'}>
      <AnimatePresence initial={false}>
        {view.kind === 'library' && (
          <motion.div
            key="library"
            className="screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
          >
            <Library onOpen={open} link={link} onLink={() => setLink(null)} onOpenLive={openLive} />
          </motion.div>
        )}
        {view.kind === 'editor' && (
          <motion.div
            key={view.note.meta.id}
            className="screen screen--note"
            initial={{ clipPath: origin, opacity: 0 }}
            animate={{
              clipPath: OPEN,
              opacity: 1,
              // Once open, the note is not clipped at all, so the canvas draws at full speed.
              transitionEnd: { clipPath: 'none' },
            }}
            exit={{
              clipPath: [OPEN, origin],
              opacity: [1, 1, 0],
              transition: { clipPath: SCREEN_SPRING, opacity: { duration: 0.3, times: [0, 0.6, 1] } },
            }}
            transition={{ clipPath: SCREEN_SPRING, opacity: { duration: 0.12 } }}
          >
            <Editor
              note={view.note}
              unsaved={view.unsaved}
              temporary={view.temporary}
              onBack={view.unsaved && !view.temporary ? undefined : back}
              leaveRef={leaveRef}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
