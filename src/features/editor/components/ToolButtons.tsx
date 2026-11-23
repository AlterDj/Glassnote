import { motion } from 'motion/react';
import { type ReactNode } from 'react';
import { SPRING } from '@/components/ui/motion';
import { CaretIcon, HandDrawIcon, HandMoveIcon } from '@/components/ui/icons';
import { useSettings } from '@/features/settings';
import { penOnlyFor } from '@/engine/input/pen';

/** A touch screen that also has a fine pointer (a pen or a trackpad), such as a Surface. */
export const touchAndPen =
  typeof navigator !== 'undefined' &&
  navigator.maxTouchPoints > 0 &&
  typeof matchMedia === 'function' &&
  matchMedia('(any-pointer: fine)').matches;

/**
 * With a pen around: whether fingers move the page (pen mode) or draw too. Shown once a
 * pen has been seen, or on any touch screen that also has a pen or trackpad.
 */
export function HandButton() {
  const { fingers, stylusAuto, penSeen, set } = useSettings();
  if (!penSeen && !touchAndPen) return null;
  const pan = penOnlyFor(fingers, stylusAuto, penSeen);
  const label = pan ? 'Fingers move the page; tap so they draw too' : 'Fingers draw; tap so only the pen draws';
  return (
    <motion.button
      type="button"
      className="tool"
      aria-label={label}
      data-tip={label}
      aria-pressed={pan}
      whileTap={{ scale: 0.9 }}
      transition={SPRING}
      onClick={() => set({ fingers: pan ? 'draw' : 'pan' })}
    >
      <span className="tool__icon">{pan ? <HandMoveIcon /> : <HandDrawIcon />}</span>
    </motion.button>
  );
}

export function ToolButton({
  label,
  active,
  expanded,
  caret,
  shortcut,
  onPress,
  children,
}: {
  label: string;
  active: boolean;
  expanded?: boolean;
  /** It also opens a small menu of choices. */
  caret?: boolean;
  /** Its key, shown small in the corner where there is a keyboard. */
  shortcut?: string;
  onPress(): void;
  children: ReactNode;
}) {
  return (
    <motion.button
      type="button"
      className="tool"
      aria-label={label}
      aria-keyshortcuts={shortcut}
      data-tip={label}
      data-key={shortcut}
      aria-pressed={active}
      aria-expanded={expanded}
      whileTap={{ scale: 0.9 }}
      transition={SPRING}
      onClick={onPress}
    >
      {active && <motion.span className="tool__capsule" layoutId="tool-capsule" transition={SPRING} />}
      <span className="tool__icon">{children}</span>
      {shortcut && <span className="tool__key">{shortcut}</span>}
      {caret && (
        <span className="tool__caret">
          <CaretIcon />
        </span>
      )}
    </motion.button>
  );
}
