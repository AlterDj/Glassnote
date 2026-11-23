export const SCREEN_SPRING = { type: 'spring', stiffness: 330, damping: 34 } as const;
export const OPEN = 'inset(0px 0px 0px 0px round 0px)';

/**
 * The part of the screen a note unfolds from and folds back into: its card in the library.
 * A clip, not a scale, so nothing inside the note is ever measured at the wrong size.
 */
export function clipFrom(rect: DOMRect | undefined): string {
  if (!rect) return 'inset(42% 30% 42% 30% round 28px)';
  const right = Math.max(0, window.innerWidth - rect.right);
  const bottom = Math.max(0, window.innerHeight - rect.bottom);
  const radius = Math.min(28, rect.height / 2);
  return `inset(${Math.max(0, rect.top)}px ${right}px ${bottom}px ${Math.max(0, rect.left)}px round ${radius}px)`;
}
