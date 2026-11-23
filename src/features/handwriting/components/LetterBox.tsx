import type { PointerEvent, RefObject } from 'react';
import type { LetterGuide } from '../hooks/useLetterPad';

interface LetterBoxProps {
  boxRef: RefObject<HTMLDivElement | null>;
  size: { w: number; h: number };
  guide: LetterGuide;
  /** The strokes written so far, as SVG paths. */
  paths: string[];
  handlers: {
    onPointerDown(e: PointerEvent): void;
    onPointerMove(e: PointerEvent): void;
    onPointerUp(): void;
    onPointerCancel(): void;
  };
}

/** The box a letter is written in, with school-book guide lines. */
export function LetterBox({ boxRef, size, guide, paths, handlers }: LetterBoxProps) {
  const line = (y: number, className: string) => <line className={className} x1="0" x2={size.w} y1={y} y2={y} />;
  return (
    <div ref={boxRef} className="hw-setup__box" {...handlers}>
      <svg width={size.w} height={size.h} aria-hidden="true">
        {line(guide.baseline - guide.xHeight * 2.2, 'hw-guide hw-guide--soft')}
        {line(guide.baseline - guide.xHeight, 'hw-guide hw-guide--dash')}
        {line(guide.baseline, 'hw-guide')}
        {line(guide.baseline + guide.xHeight * 0.9, 'hw-guide hw-guide--soft')}
        {paths.map((d, i) => (
          <path key={i} d={d} className="hw-ink" />
        ))}
      </svg>
    </div>
  );
}
