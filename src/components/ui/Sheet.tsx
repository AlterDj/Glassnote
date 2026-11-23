import { motion } from 'motion/react';
import type { FormEvent, ReactNode } from 'react';
import { SPRING } from './motion';

/** Where a sheet sits: by the tools, at the top, or on the left with the menu. */
export type SheetAnchor = 'tools' | 'top' | 'left';

/** How every glass sheet comes and goes: grows from where it opens, shrinks away quickly. */
const SHEET_MOTION = {
  initial: { opacity: 0, scale: 0.92 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.95, transition: { duration: 0.13 } },
  transition: SPRING,
} as const;

const sheetClass = (anchor: SheetAnchor, className?: string) =>
  ['sheet', `sheet--${anchor}`, 'glass', className].filter(Boolean).join(' ');

interface SheetProps {
  anchor: SheetAnchor;
  /** What the sheet is, for screen readers. */
  label: string;
  /** Extra classes for this sheet's own layout. */
  className?: string;
  children: ReactNode;
}

/** A glass panel that grows out of the control that opened it. */
export function Sheet({ anchor, label, className, children }: SheetProps) {
  return (
    <motion.div className={sheetClass(anchor, className)} role="dialog" aria-label={label} {...SHEET_MOTION}>
      {children}
    </motion.div>
  );
}

/** A glass sheet that is a small form: Enter submits it. */
export function SheetForm({
  anchor,
  label,
  className,
  children,
  onSubmit,
}: SheetProps & { onSubmit(e: FormEvent): void }) {
  return (
    <motion.form
      className={sheetClass(anchor, className)}
      role="dialog"
      aria-label={label}
      {...SHEET_MOTION}
      onSubmit={onSubmit}
    >
      {children}
    </motion.form>
  );
}
