import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import type { Engine } from '../../engine/engine';
import { MARK_KEYS, type MarkKey } from '../../engine/richText';
import { MOD } from '../../engine/input/shortcuts';
import { SPRING } from '@/components/ui/motion';

export const MARK_NAMES: Record<MarkKey, string> = { b: 'Bold', i: 'Italic', u: 'Underline', s: 'Strikethrough' };
export const MARK_KEYS_TEXT: Record<MarkKey, string> = {
  b: `${MOD} B`,
  i: `${MOD} I`,
  u: `${MOD} U`,
  s: `${MOD} Shift X`,
};

/** B, I, U or S drawn the way it makes text look. */
export function MarkIcon({ mark }: { mark: MarkKey }) {
  const style: React.CSSProperties = {
    fontWeight: mark === 'b' ? 800 : 600,
    fontStyle: mark === 'i' ? 'italic' : 'normal',
    textDecoration: mark === 'u' ? 'underline' : mark === 's' ? 'line-through' : 'none',
    fontFamily: mark === 'i' ? 'Georgia, serif' : 'inherit',
  };
  return (
    <span className="mark-icon" aria-hidden="true" style={style}>
      {mark.toUpperCase()}
    </span>
  );
}

/** The styles at the caret, kept up to date as it moves. */
export function useFormatState(engine: Engine, on: boolean): [Record<MarkKey, boolean>, () => void] {
  const [state, setState] = useState(() => engine.formatState());
  useEffect(() => {
    if (!on) return;
    const update = () => setState(engine.formatState());
    update();
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, [engine, on]);
  return [state, () => setState(engine.formatState())];
}

/**
 * While typing in a text box or note: bold, italic, underline and strikethrough for the
 * words selected (or for what comes next). It sits under the toolbar, above any keyboard,
 * and pressing it never takes the keyboard away.
 */
export function FormatBar({ engine }: { engine: Engine }) {
  const [state, refresh] = useFormatState(engine, true);
  return (
    <motion.div
      className="format-bar glass"
      role="toolbar"
      aria-label="Text style"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
      transition={SPRING}
    >
      {MARK_KEYS.map((k) => (
        <button
          key={k}
          type="button"
          className="icon-choice__item"
          aria-label={MARK_NAMES[k]}
          aria-pressed={state[k]}
          data-tip={MARK_NAMES[k]}
          data-key={MARK_KEYS_TEXT[k]}
          // Keep the caret and the keyboard where they are.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            engine.formatText(k);
            refresh();
          }}
        >
          <MarkIcon mark={k} />
        </button>
      ))}
    </motion.div>
  );
}
