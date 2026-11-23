import { describe, expect, it } from 'vitest';
import { applyStyle, selectionStyle, stickyPreset, styleFrom } from './style';
import type { ShapeElement, StickyElement, StrokeElement, TextElement } from './types';

const rect: ShapeElement = {
  id: 'r',
  type: 'shape',
  kind: 'rect',
  cx: 0,
  cy: 0,
  w: 100,
  h: 60,
  rotation: 0,
  color: 'ink',
  size: 2,
};
const arrow: ShapeElement = { ...rect, id: 'a', kind: 'arrow', h: 0 };
const ink: StrokeElement = {
  id: 's',
  type: 'stroke',
  pen: 'fountain',
  color: 'ink',
  size: 3,
  points: [0, 0, 0.5, 10, 10, 0.5],
};
const note: StickyElement = {
  id: 'n',
  type: 'sticky',
  cx: 0,
  cy: 0,
  w: 168,
  h: 168,
  rotation: 0,
  text: 'hi',
  color: '#ffe27a',
};
const text: TextElement = {
  id: 't',
  type: 'text',
  cx: 0,
  cy: 0,
  w: 50,
  h: 20,
  rotation: 0,
  text: 'hi',
  color: 'ink',
  fontSize: 22,
};

describe('applying a style', () => {
  it('gives shapes their fill, dashes and corners, and lines their ends', () => {
    const r = applyStyle(rect, { fill: '#ffc9c9', dash: 'dashed', round: true }) as ShapeElement;
    expect([r.fill, r.dash, r.round]).toEqual(['#ffc9c9', 'dashed', true]);
    expect((applyStyle(r, { fill: null, dash: 'solid', round: false }) as ShapeElement).fill).toBeUndefined();
    const a = applyStyle(arrow, { fill: '#ffc9c9', startHead: 'dot' }) as ShapeElement;
    expect(a.fill).toBeUndefined();
    expect(a.startHead).toBe('dot');
  });

  it('leaves things alone that a style means nothing for', () => {
    expect(applyStyle(ink, { fill: '#ffc9c9', align: 'center' })).toBe(ink);
    expect(applyStyle(note, { color: '#d3332b' })).toBe(note);
  });

  it('restyles ink after it is drawn, but never into or out of a highlighter', () => {
    const s = applyStyle(ink, { pen: 'marker', size: 6 }) as StrokeElement;
    expect([s.pen, s.size]).toEqual(['marker', 6]);
    expect((applyStyle({ ...ink, pen: 'highlighter' }, { pen: 'marker' }) as StrokeElement).pen).toBe('highlighter');
  });

  it('sizes sticky notes from presets, keeping how large their writing is', () => {
    const wide = applyStyle({ ...note, w: 336, h: 336 }, { noteSize: 'wide' }) as StickyElement;
    expect(wide.scale).toBeCloseTo(2);
    expect([wide.w, wide.h]).toEqual([600, 336]);
    expect(stickyPreset(wide)).toBe('wide');
    expect((applyStyle(note, { fontSize: 18 }) as StickyElement).fontSize).toBe(18);
    expect((applyStyle({ ...note, fontSize: 18 }, { fontSize: null }) as StickyElement).fontSize).toBeUndefined();
  });

  it('fades anything, and forgets full strength', () => {
    expect(applyStyle(text, { opacity: 0.4 }).opacity).toBe(0.4);
    expect(applyStyle({ ...text, opacity: 0.4 }, { opacity: 1 }).opacity).toBeUndefined();
  });
});

describe('what a selection shares', () => {
  it('shows a value only when everything it applies to agrees', () => {
    const s = selectionStyle([rect, { ...rect, id: 'r2', fill: '#ffc9c9' }, ink]);
    expect(s.fill).toBeUndefined();
    expect(s.size).toBeUndefined();
    expect(s.color).toBe('ink');
    expect(selectionStyle([rect, { ...rect, id: 'r2' }]).fill).toBeNull();
    expect(selectionStyle([arrow]).endHead).toBe('arrow');
  });

  it('copies one thing’s look to paste on others', () => {
    const look = styleFrom({ ...rect, fill: '#ffc9c9', dash: 'dotted' });
    const pasted = applyStyle({ ...rect, id: 'x' }, look) as ShapeElement;
    expect([pasted.fill, pasted.dash]).toEqual(['#ffc9c9', 'dotted']);
  });
});
