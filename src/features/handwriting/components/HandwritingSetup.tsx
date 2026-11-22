import { motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { strokePathData } from '@/engine/ink/outline';
import { typesetWord } from '@/engine/letters/typeset';
import {
  addSample,
  emptyHandwriting,
  HANDWRITING_GROUPS,
  MAX_SAMPLES,
  removeSamples,
  sampleToGlyph,
} from '@/lib/storage/handwriting';
import { Segmented } from '@/components/ui/Segmented';
import { SPRING } from '@/components/ui/motion';
import { useHandwriting } from '@/features/handwriting/state';

/** A pause this long after the pen lifts means the letter is finished. */
const ACCEPT_MS = 1100;
const PEN = { pen: 'fineliner' as const, size: 3 };

/**
 * The My handwriting sheet: write each letter once (or twice) in a box with guides, and
 * Write as letters can then draw words with your own letters. It moves on by itself
 * after each letter; letters can be skipped, redone, or left for later.
 */
export function HandwritingSetup({ onClose }: { onClose(): void }) {
  const { table, update } = useHandwriting();
  const current = table ?? emptyHandwriting();
  const [group, setGroup] = useState(0);
  const [index, setIndex] = useState(0);
  const chars = HANDWRITING_GROUPS[group].chars;
  const ch = [...chars][index] ?? [...chars][0];
  const samples = current.glyphs[ch]?.length ?? 0;
  const done = [...chars].filter((c) => current.glyphs[c]?.length).length;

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
  const guide = useMemo(() => {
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

  const next = useCallback(() => {
    clearTimeout(timer.current);
    setStrokes([]);
    if (index + 1 < [...chars].length) setIndex(index + 1);
    else if (group + 1 < HANDWRITING_GROUPS.length) {
      setGroup(group + 1);
      setIndex(0);
    }
  }, [chars, group, index, setStrokes]);

  /** Keep what is in the box as a drawing of the character; `stay` writes another. */
  const accept = useCallback(
    (stay: boolean, written = strokesRef.current) => {
      clearTimeout(timer.current);
      const glyph = written.length ? sampleToGlyph(written, guide) : null;
      if (glyph) update(addSample(current, ch, glyph));
      if (stay) setStrokes([]);
      else next();
    },
    [ch, current, guide, next, setStrokes, update],
  );

  const local = (e: React.PointerEvent) => {
    const r = boxRef.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const onDown = (e: React.PointerEvent) => {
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
  };
  const onMove = (e: React.PointerEvent) => {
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
  };
  const onUp = () => {
    const pts = live.current;
    live.current = null;
    if (!pts) return;
    const written = [...strokesRef.current, pts];
    setStrokes(written);
    timer.current = setTimeout(() => accept(false, written), ACCEPT_MS);
  };

  const paths = [...strokes, ...(live.current ? [live.current] : [])].map((points) =>
    strokePathData({ ...PEN, points }, true),
  );

  // A line in the person's own letters, so they can see the result as they go.
  const preview = useMemo(() => {
    const words = typesetWord('Hallo Dhruv, wie geht es?', {
      x: 6,
      baseline: 30,
      xHeight: 12,
      style: 'mine',
      pen: 'fineliner',
      color: 'ink',
      size: 1.6,
    });
    let right = 0;
    for (const s of words) for (let i = 0; i < s.points.length; i += 3) right = Math.max(right, s.points[i]);
    return { paths: words.map((s) => strokePathData(s, true)), width: Math.ceil(right + 6) };
    // The table changes whenever a letter is kept.
  }, [table]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <motion.div
      className="hw-setup glass"
      role="dialog"
      aria-label="My handwriting"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.13 } }}
      transition={SPRING}
    >
      <header className="hw-setup__head">
        <div>
          <p className="hw-setup__title">My handwriting</p>
          <p className="sheet__note">Write the letter in the box, the way you usually do. It moves on by itself.</p>
        </div>
        <button type="button" className="solid-button" onClick={onClose}>
          Done
        </button>
      </header>

      <Segmented
        label="Letters"
        value={String(group)}
        options={HANDWRITING_GROUPS.map((g, i) => ({ value: String(i), label: g.label }))}
        onChange={(v) => {
          clearTimeout(timer.current);
          setStrokes([]);
          setGroup(Number(v));
          setIndex(0);
        }}
      />

      <div className="hw-setup__body">
        <div className="hw-setup__prompt">
          <span className="hw-setup__char">{ch}</span>
          <span className="sheet__note">
            {index + 1} of {[...chars].length} · {done} written
            {samples ? ` · ${samples} drawing${samples > 1 ? 's' : ''} kept` : ''}
          </span>
        </div>

        <div
          ref={boxRef}
          className="hw-setup__box"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <svg width={size.w} height={size.h} aria-hidden="true">
            <line
              className="hw-guide hw-guide--soft"
              x1="0"
              x2={size.w}
              y1={guide.baseline - guide.xHeight * 2.2}
              y2={guide.baseline - guide.xHeight * 2.2}
            />
            <line
              className="hw-guide hw-guide--dash"
              x1="0"
              x2={size.w}
              y1={guide.baseline - guide.xHeight}
              y2={guide.baseline - guide.xHeight}
            />
            <line className="hw-guide" x1="0" x2={size.w} y1={guide.baseline} y2={guide.baseline} />
            <line
              className="hw-guide hw-guide--soft"
              x1="0"
              x2={size.w}
              y1={guide.baseline + guide.xHeight * 0.9}
              y2={guide.baseline + guide.xHeight * 0.9}
            />
            {paths.map((d, i) => (
              <path key={i} d={d} className="hw-ink" />
            ))}
          </svg>
        </div>
      </div>

      <div className="hw-setup__actions">
        <button
          type="button"
          className="soft-button"
          disabled={index === 0 && group === 0}
          onClick={() => {
            clearTimeout(timer.current);
            setStrokes([]);
            if (index > 0) setIndex(index - 1);
            else if (group > 0) {
              setGroup(group - 1);
              setIndex([...HANDWRITING_GROUPS[group - 1].chars].length - 1);
            }
          }}
        >
          Back
        </button>
        <button
          type="button"
          className="soft-button"
          onClick={() => {
            clearTimeout(timer.current);
            setStrokes([]);
            if (samples) update(removeSamples(current, ch));
          }}
        >
          Redo
        </button>
        <button
          type="button"
          className="soft-button"
          disabled={!strokes.length || samples >= MAX_SAMPLES}
          onClick={() => accept(true)}
        >
          Write another
        </button>
        <button type="button" className="soft-button" onClick={() => (strokes.length ? accept(false) : next())}>
          {strokes.length ? 'Next' : 'Skip'}
        </button>
      </div>

      <svg
        className="hw-setup__preview"
        viewBox={`0 0 ${preview.width} 44`}
        preserveAspectRatio="xMinYMid meet"
        aria-label="Preview in your handwriting"
      >
        {preview.paths.map((d, i) => (
          <path key={i} d={d} className="hw-ink" />
        ))}
      </svg>
    </motion.div>
  );
}
