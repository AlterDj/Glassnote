import { motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TextProblem } from '@/engine/engine';
import { SPRING } from '@/components/ui/motion';

interface SpellingMenuProps {
  /** The problem tapped, and where on the canvas (px from its top-left). */
  tapped: { problem: TextProblem; x: number; y: number };
  /** The canvas, to place the menu by. */
  host: HTMLElement;
  onFix(replacement: string): void;
  onIgnore(): void;
  onAddWord(): void;
  onClose(): void;
}

/**
 * The fixes for a spelling or grammar problem, by the words tapped: what is wrong, the
 * suggestions, and Ignore; a misspelling can also join My words.
 */
export function SpellingMenu({ tapped, host, onFix, onIgnore, onAddWord, onClose }: SpellingMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number }>({ left: -9999, top: -9999 });
  const { problem } = tapped;
  const words = problem.text.slice(problem.start, problem.end);

  // Below the words, kept on screen.
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const h = host.getBoundingClientRect();
    const x = h.left + tapped.x - 16;
    const y = h.top + tapped.y + 18;
    setPlace({
      left: Math.max(8, Math.min(x, innerWidth - r.width - 8)),
      top: y + r.height > innerHeight - 8 ? Math.max(8, y - r.height - 36) : y,
    });
  }, [host, tapped.x, tapped.y]);

  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key);
    };
  }, [onClose]);

  return (
    <motion.div
      ref={ref}
      className="context-menu spelling-menu glass"
      role="menu"
      aria-label={problem.kind === 'spelling' ? `Spelling: ${words}` : `Grammar: ${words}`}
      style={place}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.1 } }}
      transition={SPRING}
    >
      <p className={`spelling-menu__message spelling-menu__message--${problem.kind}`}>{problem.message}</p>
      {problem.suggestions.map((s) => (
        <button
          key={s}
          type="button"
          role="menuitem"
          className="context-menu__item spelling-menu__fix"
          onClick={() => onFix(s)}
        >
          {s === '' ? <span className="spelling-menu__remove">Remove “{words}”</span> : s}
        </button>
      ))}
      {problem.suggestions.length === 0 && <p className="spelling-menu__none">No suggestions</p>}
      <span className="context-menu__rule" />
      <button type="button" role="menuitem" className="context-menu__item" onClick={onIgnore}>
        Ignore
      </button>
      {problem.kind === 'spelling' && (
        <button type="button" role="menuitem" className="context-menu__item" onClick={onAddWord}>
          Add “{words}” to My words
        </button>
      )}
    </motion.div>
  );
}
