import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { strokePathData } from '@/engine/ink/outline';

/** A pause this long after the pen lifts means the letter is finished. */
const ACCEPT_MS = 1100;
/** The pen letters are written with in the box. */
export const LETTER_PEN = { pen: 'fineliner' as const, size: 3 };

/** Where the writing lines are in the box: a baseline low down, an x-height above it. */
export interface LetterGuide {
  baseline: number;
  xHeight: number;
}

/**
 * The box a letter is written in: its size and guide lines, the strokes so far, the pointer
 * handlers that draw them, and a pause after the pen lifts that hands the letter over.
 */
export function useLetterPad() {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 320, h: 220 });
  const [strokes, setStrokesState] = useState<number[][]>([]);
  // Kept in a ref too: strokes can finish faster than the screen updates.
  const strokesRef = useRef<number[][]>([]);
  const setStrokes = useCallback((next: number[][]) => {
    strokesRef.current = next;
    setStrokesState(next);
  }, []);
  const live = useRef<number[] | null>(null);
  const [, redraw] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The guide: a baseline low in the box and an x-height a quarter of its height.
  const guide = useMemo<LetterGuide>(() => {
    const xHeight = size.h * 0.24;
    return { baseline: size.h * 0.68, xHeight };
  }, [size.h]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  /** Stop waiting for the pause (the letter is being handled another way). */
  const stopWaiting = useCallback(() => clearTimeout(timer.current), []);

  /** An empty box, and no pending pause. */
  const clear = useCallback(() => {
    clearTimeout(timer.current);
    setStrokes([]);
  }, [setStrokes]);

  const local = (e: PointerEvent) => {
    const r = boxRef.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  /** Pointer handlers for the box; `onPause` gets the strokes once the pen rests. */
  const handlers = (onPause: (written: number[][]) => void) => ({
    onPointerDown: (e: PointerEvent) => {
      e.preventDefault();
      clearTimeout(timer.current);
      try {
        (e.target as Element).setPointerCapture(e.pointerId);
      } catch {
        // Not every pointer can be captured; the stroke still draws.
      }
      const [x, y] = local(e);
      live.current = [x, y, 0.5];
      redraw((n) => n + 1);
    },
    onPointerMove: (e: PointerEvent) => {
      const pts = live.current;
      if (!pts) return;
      const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
      const r = boxRef.current!.getBoundingClientRect();
      for (const ev of events.length ? events : [e.nativeEvent]) {
        const x = ev.clientX - r.left;
        const y = ev.clientY - r.top;
        const lx = pts[pts.length - 3];
        const ly = pts[pts.length - 2];
        if (Math.hypot(x - lx, y - ly) >= 0.8) pts.push(x, y, 0.5);
      }
      redraw((n) => n + 1);
    },
    onPointerUp: () => end(onPause),
    onPointerCancel: () => end(onPause),
  });

  const end = (onPause: (written: number[][]) => void) => {
    const pts = live.current;
    live.current = null;
    if (!pts) return;
    const written = [...strokesRef.current, pts];
    setStrokes(written);
    timer.current = setTimeout(() => onPause(written), ACCEPT_MS);
  };

  const paths = [...strokes, ...(live.current ? [live.current] : [])].map((points) =>
    strokePathData({ ...LETTER_PEN, points }, true),
  );

  return { boxRef, size, guide, strokes, strokesRef, paths, clear, stopWaiting, handlers };
}
