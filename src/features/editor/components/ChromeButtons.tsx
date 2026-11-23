import { motion } from 'motion/react';
import type { Engine } from '@/engine/engine';
import { MenuIcon, MinusIcon, PlusIcon, RedoIcon, UndoIcon } from '@/components/ui/icons';
import { SPRING } from '@/components/ui/motion';

/** Undo and Redo, side by side. */
export function HistoryButtons({ engine, canUndo, canRedo }: { engine: Engine; canUndo: boolean; canRedo: boolean }) {
  return (
    <>
      <motion.button
        type="button"
        className="icon-button"
        aria-label="Undo"
        data-tip="Undo"
        disabled={!canUndo}
        whileTap={canUndo ? { scale: 0.86 } : undefined}
        transition={SPRING}
        onClick={() => engine.undo()}
      >
        <UndoIcon />
      </motion.button>
      <motion.button
        type="button"
        className="icon-button"
        aria-label="Redo"
        data-tip="Redo"
        disabled={!canRedo}
        whileTap={canRedo ? { scale: 0.86 } : undefined}
        transition={SPRING}
        onClick={() => engine.redo()}
      >
        <RedoIcon />
      </motion.button>
    </>
  );
}

export function MenuButton({ open, onPress }: { open: boolean; onPress(): void }) {
  return (
    <motion.button
      type="button"
      className="icon-button"
      aria-label="Menu"
      data-tip="Menu"
      aria-expanded={open}
      whileTap={{ scale: 0.86 }}
      transition={SPRING}
      onClick={onPress}
    >
      <MenuIcon />
    </motion.button>
  );
}

/** Zoom out, the zoom (tap to fit), zoom in. */
export function ZoomPill({
  engine,
  zoomText,
  fitLabel,
  onPage,
}: {
  engine: Engine;
  zoomText: string;
  fitLabel: string;
  onPage: boolean;
}) {
  return (
    <div className="glass pill zoom-pill">
      <button
        type="button"
        className="icon-button"
        aria-label="Zoom out"
        data-tip="Zoom out"
        onClick={() => engine.zoomBy(1 / 1.25)}
      >
        <MinusIcon />
      </button>
      <button
        type="button"
        className="zoom-pill__value"
        aria-label={fitLabel}
        data-tip={onPage ? 'Fit the page' : 'Fit everything'}
        onClick={() => engine.fitContent()}
      >
        {zoomText}
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Zoom in"
        data-tip="Zoom in"
        onClick={() => engine.zoomBy(1.25)}
      >
        <PlusIcon />
      </button>
    </div>
  );
}
