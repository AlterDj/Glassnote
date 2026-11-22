import { useMemo } from 'react';
import { strokePathData } from '@/engine/ink/outline';
import { typesetWord } from '@/engine/letters/typeset';
import type { Handwriting } from '@/lib/storage/handwriting';

/** The line shown in the person's own letters. */
const PREVIEW_TEXT = 'Hallo Dhruv, wie geht es?';

/** A line in the person's own letters, so they can see the result as they go. */
export function HandwritingPreview({ table }: { table: Handwriting | null }) {
  const preview = useMemo(() => {
    const words = typesetWord(PREVIEW_TEXT, {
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
    // The table changes whenever a letter is kept; the typesetter reads it.
  }, [table]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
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
  );
}
