import { describe, expect, it } from 'vitest';
import { hitElement, lassoHits, transformElement, type Similarity } from './elements';
import { boundsOf, boxCorners } from './geometry';
import { History, Scene } from './history';
import { frameFor, frameOnScreen, handleAt, snapAngle } from './select';
import { recognizeShape } from './shapes/recognize';
import { fitSticky, measureTextBox, STICKY_SIZE, wrapText, type Measure } from './text';
import type { ShapeElement, StickyElement, StrokeElement, TextElement } from './types';

const DEG = Math.PI / 180;

/** Flat stroke points along a closed or open path, with a little hand wobble. */
function trace(path: [number, number][], closed: boolean, wobble = 1.5): number[] {
  const out: number[] = [];
  const pts = closed ? [...path, path[0]] : path;
  let seed = 7;
  const noise = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return (seed / 233280 - 0.5) * 2 * wobble;
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const steps = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 4));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push(ax + (bx - ax) * t + noise(), ay + (by - ay) * t + noise(), 0.5);
    }
  }
  const [lx, ly] = pts[pts.length - 1];
  out.push(lx + noise(), ly + noise(), 0.5);
  return out;
}

function circlePath(cx: number, cy: number, rx: number, ry: number, tilt = 0): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    pts.push([cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]);
  }
  return pts;
}

describe('hold-to-snap recogniser', () => {
  it('straightens a wobbly line and keeps its ends', () => {
    const g = recognizeShape(
      trace(
        [
          [10, 10],
          [210, 60],
        ],
        false,
      ),
    )!;
    expect(g.kind).toBe('line');
    expect(g.w).toBeGreaterThan(195);
    expect(g.cx).toBeCloseTo(110, -1);
    expect(g.cy).toBeCloseTo(35, -1);
  });

  it('levels a line that is nearly horizontal', () => {
    const g = recognizeShape(
      trace(
        [
          [0, 100],
          [200, 104],
        ],
        false,
      ),
    )!;
    expect(g.kind).toBe('line');
    expect(g.rotation).toBe(0);
  });

  it('recognises a rectangle and squares it up', () => {
    const g = recognizeShape(
      trace(
        [
          [20, 20],
          [220, 26],
          [216, 126],
          [18, 120],
        ],
        true,
      ),
    )!;
    expect(g.kind).toBe('rect');
    expect(g.rotation).toBe(0);
    expect(g.w).toBeGreaterThan(185);
    expect(g.w).toBeLessThan(215);
    expect(g.h).toBeGreaterThan(90);
    expect(g.h).toBeLessThan(115);
  });

  it('keeps a deliberately tilted rectangle tilted', () => {
    const a = 30 * DEG;
    const corner = (x: number, y: number): [number, number] => [
      100 + x * Math.cos(a) - y * Math.sin(a),
      100 + x * Math.sin(a) + y * Math.cos(a),
    ];
    const g = recognizeShape(trace([corner(-90, -40), corner(90, -40), corner(90, 40), corner(-90, 40)], true))!;
    expect(g.kind).toBe('rect');
    expect(g.rotation / DEG).toBeCloseTo(30, 0);
  });

  it('recognises an ellipse', () => {
    const g = recognizeShape(trace(circlePath(150, 100, 110, 55), true))!;
    expect(g.kind).toBe('ellipse');
    expect(g.w).toBeGreaterThan(200);
    expect(g.h).toBeLessThan(125);
  });

  it('turns a roughly round loop into a true circle', () => {
    const g = recognizeShape(trace(circlePath(100, 100, 60, 54), true))!;
    expect(g.kind).toBe('ellipse');
    expect(g.w).toBe(g.h);
    expect(g.rotation).toBe(0);
  });

  it('recognises a triangle with its base at the bottom and its point at the top', () => {
    const g = recognizeShape(
      trace(
        [
          [20, 180],
          [220, 184],
          [120, 30],
        ],
        true,
      ),
    )!;
    expect(g.kind).toBe('triangle');
    expect(g.rotation).toBe(0);
    expect(g.apex).toBe(0.5);
    expect(g.w).toBeGreaterThan(185);
    expect(g.h).toBeGreaterThan(135);
    // Box centre sits between the base and the point.
    expect(g.cy).toBeGreaterThan(90);
    expect(g.cy).toBeLessThan(120);
  });

  it('keeps a lopsided triangle lopsided', () => {
    const g = recognizeShape(
      trace(
        [
          [20, 180],
          [220, 180],
          [60, 40],
        ],
        true,
      ),
    )!;
    expect(g.kind).toBe('triangle');
    expect(g.apex).toBeLessThan(0.35);
  });

  it('leaves handwriting and open curves alone', () => {
    const wave: [number, number][] = [];
    for (let i = 0; i <= 40; i++) wave.push([i * 6, 100 + Math.sin(i / 3) * 30]);
    expect(recognizeShape(trace(wave, false, 0))).toBeNull();
    expect(
      recognizeShape(
        trace(
          [
            [0, 0],
            [100, 0],
            [100, 100],
          ],
          false,
        ),
      ),
    ).toBeNull();
  });
});

const stroke = (points: number[], size = 2): StrokeElement => ({
  id: 's',
  type: 'stroke',
  pen: 'fineliner',
  color: '#000000',
  size,
  points,
});

const rect = (over: Partial<ShapeElement> = {}): ShapeElement => ({
  id: 'r',
  type: 'shape',
  kind: 'rect',
  cx: 100,
  cy: 100,
  w: 80,
  h: 40,
  rotation: 0,
  color: '#000000',
  size: 2,
  ...over,
});

describe('transforms', () => {
  const move: Similarity = { ox: 0, oy: 0, scale: 1, rotation: 0, dx: 10, dy: -5 };

  it('moves a stroke and leaves the original untouched', () => {
    const original = stroke([0, 0, 0.5, 10, 0, 0.7]);
    const moved = transformElement(original, move) as StrokeElement;
    expect(moved.points).toEqual([10, -5, 0.5, 20, -5, 0.7]);
    expect(original.points).toEqual([0, 0, 0.5, 10, 0, 0.7]);
    expect(moved.id).toBe(original.id);
  });

  it('scales about a pivot, including line width and font size', () => {
    const twice: Similarity = { ox: 100, oy: 100, scale: 2, rotation: 0, dx: 0, dy: 0 };
    const s = transformElement(stroke([110, 100, 0.5], 3), twice) as StrokeElement;
    expect(s.points.slice(0, 2)).toEqual([120, 100]);
    expect(s.size).toBe(6);

    const text: TextElement = {
      id: 't',
      type: 'text',
      cx: 100,
      cy: 100,
      w: 50,
      h: 20,
      rotation: 0,
      text: 'hi',
      color: 'ink',
      fontSize: 16,
    };
    const big = transformElement(text, twice) as TextElement;
    expect(big.fontSize).toBe(32);
    expect(big.w).toBe(100);
  });

  it('rotates a box about the selection centre', () => {
    const quarter: Similarity = { ox: 0, oy: 0, scale: 1, rotation: Math.PI / 2, dx: 0, dy: 0 };
    const r = transformElement(rect({ cx: 100, cy: 0 }), quarter) as ShapeElement;
    expect(r.cx).toBeCloseTo(0);
    expect(r.cy).toBeCloseTo(100);
    expect(r.rotation).toBeCloseTo(Math.PI / 2);
    expect(r.w).toBe(80);
  });
});

describe('hit testing and lasso', () => {
  it('hits a stroke along its length but not beside it', () => {
    const s = stroke([0, 0, 0.5, 100, 0, 0.5]);
    expect(hitElement(s, 50, 3, 4)).toBe(true);
    expect(hitElement(s, 50, 20, 4)).toBe(false);
  });

  it('respects rotation when hitting a box', () => {
    const tilted = rect({ rotation: Math.PI / 2 }); // now 40 wide, 80 tall
    expect(hitElement(tilted, 100, 135, 0)).toBe(true);
    expect(hitElement(tilted, 135, 100, 0)).toBe(false);
  });

  it('hits a line shape only near the line', () => {
    const line = rect({ kind: 'line', w: 100, h: 0, rotation: Math.PI / 4 });
    expect(hitElement(line, 120, 120, 3)).toBe(true);
    expect(hitElement(line, 120, 80, 3)).toBe(false);
  });

  it('lassoes a stroke only when most of it is inside the loop', () => {
    const loop = [0, -20, 60, -20, 60, 20, 0, 20];
    expect(lassoHits(stroke([5, 0, 0.5, 30, 0, 0.5, 55, 0, 0.5]), loop)).toBe(true);
    expect(lassoHits(stroke([5, 0, 0.5, 200, 0, 0.5, 400, 0, 0.5]), loop)).toBe(false);
  });

  it('lassoes a box by its centre', () => {
    const loop = [80, 80, 120, 80, 120, 120, 80, 120];
    expect(lassoHits(rect(), loop)).toBe(true);
    expect(lassoHits(rect({ cx: 300 }), loop)).toBe(false);
  });

  it('bounds a rotated box by its corners', () => {
    const b = boundsOf({ ...rect({ rotation: Math.PI / 2 }), type: 'image', assetId: 'a' } as never);
    expect(b.minX).toBeCloseTo(80);
    expect(b.maxX).toBeCloseTo(120);
    expect(b.minY).toBeCloseTo(60);
    expect(b.maxY).toBeCloseTo(140);
    expect(boxCorners(rect())[0]).toEqual([60, 80]);
  });
});

describe('selection frame', () => {
  const cam = { x: 0, y: 0, zoom: 1 };

  it('follows a single object, rotation included', () => {
    const f = frameFor([rect({ rotation: 0.4 })])!;
    expect(f.rotation).toBe(0.4);
    expect(f.w).toBe(80);
  });

  it('wraps several things in an upright box', () => {
    const f = frameFor([stroke([0, 0, 0.5, 50, 0, 0.5]), rect()])!;
    expect(f.rotation).toBe(0);
    expect(f.w).toBeGreaterThan(140);
  });

  it('finds the handle under a touch', () => {
    const f = frameFor([rect()])!;
    const screen = frameOnScreen(f, cam);
    expect(handleAt(f, cam, 100, 100)).toBe('move');
    expect(handleAt(f, cam, screen.corners[2][0], screen.corners[2][1])).toBe('se');
    expect(handleAt(f, cam, screen.rotate[0], screen.rotate[1])).toBe('rotate');
    expect(handleAt(f, cam, 300, 300)).toBeNull();
  });

  it('offers the middles of the sides only for things that stretch', () => {
    const f = frameFor([rect()])!;
    const screen = frameOnScreen(f, cam);
    const [ex, ey] = screen.handles.e;
    expect(handleAt(f, cam, ex, ey)).toBe('move');
    expect(handleAt(f, cam, ex, ey, { sides: true, reach: 10 })).toBe('e');
    // A mouse has to be closer to a handle than a finger does.
    expect(handleAt(f, cam, ex + 15, ey, { sides: true, reach: 10 })).toBeNull();
    // A side too short for a finger to tell its handle from the corners has none.
    expect(handleAt(f, cam, ex, ey, { sides: true })).toBe('move');
  });

  it('snaps rotation near 45° steps and nowhere else', () => {
    expect(snapAngle(92 * DEG)).toBeCloseTo(90 * DEG);
    expect(snapAngle(70 * DEG)).toBeCloseTo(70 * DEG);
  });
});

describe('text layout', () => {
  // Every character is half the font size wide.
  const measure: Measure = (text, size) => text.length * size * 0.5;

  it('wraps on spaces and keeps blank lines', () => {
    expect(wrapText('one two three\n\nfour', 40, 10, measure)).toEqual(['one two', 'three', '', 'four']);
  });

  it('breaks a word that is too long for the line', () => {
    expect(wrapText('abcdefghij', 20, 10, measure)).toEqual(['abcd', 'efgh', 'ij']);
  });

  it('shrinks sticky-note text until it fits', () => {
    const short = fitSticky('Buy milk', STICKY_SIZE, STICKY_SIZE, measure);
    const long = fitSticky('word '.repeat(60).trim(), STICKY_SIZE, STICKY_SIZE, measure);
    expect(short.fontSize).toBe(22);
    expect(long.fontSize).toBeLessThan(short.fontSize);
    const inner = STICKY_SIZE - long.pad * 2;
    expect(long.lines.length * long.fontSize * 1.3).toBeLessThanOrEqual(inner);
  });

  it('scales sticky-note type with the note', () => {
    const big = fitSticky('Buy milk', STICKY_SIZE * 2, STICKY_SIZE * 2, measure);
    expect(big.fontSize).toBe(44);
    expect(big.pad).toBe(28);
  });

  it('text set to fit grows as the note is stretched, and still fits', () => {
    const k = 1;
    const plain = fitSticky('Buy milk', STICKY_SIZE, STICKY_SIZE, measure, undefined, { scale: k });
    const wide = fitSticky('Buy milk', STICKY_SIZE * 3, STICKY_SIZE, measure, undefined, { scale: k });
    const stretched = fitSticky('Buy milk', STICKY_SIZE * 3, STICKY_SIZE * 2, measure, undefined, { scale: k });
    expect(plain.fontSize).toBe(22);
    expect(wide.fontSize).toBe(22);
    expect(stretched.fontSize).toBe(44);
    const long = 'word '.repeat(60).trim();
    const full = fitSticky(long, STICKY_SIZE * 3, STICKY_SIZE * 2, measure, undefined, { scale: k });
    const small = fitSticky(long, STICKY_SIZE, STICKY_SIZE, measure, undefined, { scale: k });
    expect(full.fontSize).toBeGreaterThan(small.fontSize);
    expect(full.layout.h).toBeLessThanOrEqual(STICKY_SIZE * 2 - full.pad * 2);
  });

  it('a set text size stays that size in a stretched note', () => {
    const set = fitSticky('Buy milk', STICKY_SIZE * 3, STICKY_SIZE * 2, measure, undefined, { scale: 1, fontSize: 18 });
    expect(set.fontSize).toBe(18);
  });

  it('sizes a text box to its longest line', () => {
    const box = measureTextBox('hello\nhi', 20, measure);
    expect(box.w).toBe(50);
    expect(box.h).toBeCloseTo(52);
  });
});

describe('history of changes to an element', () => {
  const sticky = (text: string): StickyElement => ({
    id: 'n',
    type: 'sticky',
    cx: 0,
    cy: 0,
    w: 168,
    h: 168,
    rotation: 0,
    text,
    color: '#ffe27a',
  });

  it('undoes and redoes an edit in place', () => {
    const scene = new Scene();
    const history = new History();
    const before = sticky('draft');
    scene.add(stroke([0, 0, 0.5]));
    scene.add(before);
    const after = sticky('final');
    history.commit([scene.replace(before, after)!]);

    expect(scene.elements[1]).toBe(after);
    history.undo(scene);
    expect(scene.elements[1]).toBe(before);
    history.redo(scene);
    expect(scene.elements[1]).toBe(after);
    expect(scene.elements).toHaveLength(2);
  });

  it('restores stacking order after bring-to-front is undone', () => {
    const scene = new Scene();
    const history = new History();
    const a = { ...stroke([0, 0, 0.5]), id: 'a' };
    const b = { ...stroke([0, 0, 0.5]), id: 'b' };
    const c = { ...stroke([0, 0, 0.5]), id: 'c' };
    for (const el of [a, b, c]) scene.add(el);

    history.commit([scene.remove(a)!, scene.add(a)]);
    expect(scene.elements.map((e) => e.id)).toEqual(['b', 'c', 'a']);
    history.undo(scene);
    expect(scene.elements.map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });
});
