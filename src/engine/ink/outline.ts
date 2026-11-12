import { getStroke } from 'perfect-freehand';
import { PENS } from '../pens';
import type { StrokeElement } from '../types';

type StrokeShape = Pick<StrokeElement, 'points' | 'size' | 'pen'>;

/** Turn a stroke's centre-line points into the outline polygon of the inked shape. */
export function strokeOutline(el: StrokeShape, complete: boolean) {
  const input: number[][] = [];
  const pts = el.points;
  for (let i = 0; i < pts.length; i += 3) input.push([pts[i], pts[i + 1], pts[i + 2]]);

  const spec = PENS[el.pen];
  return getStroke(input, {
    size: el.size,
    thinning: spec.thinning,
    smoothing: spec.smoothing,
    streamline: spec.streamline,
    simulatePressure: false,
    start: { cap: !spec.flatCaps },
    end: { cap: !spec.flatCaps },
    last: complete,
  });
}

const f = (n: number) => n.toFixed(2);

/** SVG path data for an outline polygon, smoothed with quadratic curves through midpoints. */
export function outlineToPath(outline: number[][]): string {
  const len = outline.length;
  if (len < 4) return '';

  let a = outline[0];
  let b = outline[1];
  const c = outline[2];
  let d = `M${f(a[0])},${f(a[1])} Q${f(b[0])},${f(b[1])} ${f((b[0] + c[0]) / 2)},${f((b[1] + c[1]) / 2)} T`;

  for (let i = 2; i < len - 1; i++) {
    a = outline[i];
    b = outline[i + 1];
    d += `${f((a[0] + b[0]) / 2)},${f((a[1] + b[1]) / 2)} `;
  }
  return d + 'Z';
}

export function strokePathData(el: StrokeShape, complete = true): string {
  return outlineToPath(strokeOutline(el, complete));
}
