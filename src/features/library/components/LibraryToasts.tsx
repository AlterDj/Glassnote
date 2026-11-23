import { AnimatePresence, motion } from 'motion/react';
import { SPRING } from '@/components/ui/motion';
import type { NoteMeta } from '@/lib/storage/db';

const TOAST_MOTION = {
  initial: { opacity: 0, y: 16, scale: 0.96 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: 8, transition: { duration: 0.15 } },
  transition: SPRING,
} as const;

/** Along the bottom: a deleted note with Undo, or else a short message. */
export function LibraryToasts({
  deleted,
  message,
  onUndo,
}: {
  deleted: NoteMeta | null;
  message: string;
  onUndo(): void;
}) {
  return (
    <>
      <AnimatePresence>
        {deleted && (
          <motion.div className="toast glass" role="status" {...TOAST_MOTION}>
            <span>Deleted “{deleted.title}”</span>
            <button type="button" onClick={onUndo}>
              Undo
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {message && !deleted && (
          <motion.div className="toast toast--plain glass" role="status" {...TOAST_MOTION}>
            <span>{message}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
