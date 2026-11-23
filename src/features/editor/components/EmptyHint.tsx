import { AnimatePresence, motion } from 'motion/react';
import { MOD as MOD_KEY } from '@/engine/input/shortcuts';

/** On an empty note: where to begin, said for the way this device is used. */
export function EmptyHint({ show, finePointer, roomy }: { show: boolean; finePointer: boolean; roomy: boolean }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="hint"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { delay: 0.25, duration: 0.5 } }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
        >
          <p className="hint__title">Start writing</p>
          <p className="hint__body">
            {finePointer
              ? `Scroll to move · ${MOD_KEY} + scroll to zoom · ? for shortcuts`
              : roomy
                ? 'Tools are along the top · their options sit on the left'
                : 'Two fingers move · tap a tool again for its options'}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
