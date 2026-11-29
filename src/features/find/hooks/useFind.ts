import { useEffect, useRef, useState } from 'react';

/**
 * Whether find is open, and Ctrl/⌘+F to open it. With the find field already in use, the
 * key is let through, so pressing it again brings up the browser's own find.
 */
export function useFind() {
  const [open, setOpen] = useState(false);
  /** Bumped to put the caret back in the field when the bar is already open. */
  const [focusTick, setFocusTick] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'f') return;
      if (inputRef.current && document.activeElement === inputRef.current) return;
      e.preventDefault();
      setOpen(true);
      setFocusTick((n) => n + 1);
    };
    // Captured first, so typing in a text box doesn't keep it from the find bar.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return {
    open,
    focusTick,
    inputRef,
    show: () => {
      setOpen(true);
      setFocusTick((n) => n + 1);
    },
    close: () => setOpen(false),
  };
}

/** How far the on-screen keyboard reaches up from the bottom of the window, in px. */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const measure = () => setInset(Math.max(0, Math.round(window.innerHeight - (vv.offsetTop + vv.height))));
    measure();
    vv.addEventListener('resize', measure);
    vv.addEventListener('scroll', measure);
    return () => {
      vv.removeEventListener('resize', measure);
      vv.removeEventListener('scroll', measure);
    };
  }, []);
  return inset;
}
