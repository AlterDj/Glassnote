import { describe, expect, it } from 'vitest';
import { boundsOf } from './geometry';
import { layOntoPages } from './pageConvert';
import { defaultSetup, pageAt, pageGuides, pageRect, pageSize } from './pageSetup';
import type { SceneElement, StrokeElement } from './types';

const A4 = { ...defaultSetup(), x: 0, y: 0 };
const line = (id: string, x: number, y: number, len = 200): StrokeElement => ({
  id,
  type: 'stroke',
  pen: 'fineliner',
  color: 'ink',
  size: 2,
  points: [x, y, 0.5, x + len, y + 10, 0.5],
});

describe('copying a canvas as pages', () => {
  it('pours writing down the pages in order, each piece wholly on one page', () => {
    const h = pageGuides(A4).bottom - pageGuides(A4).top;
    const els: SceneElement[] = Array.from({ length: 30 }, (_, i) => line(`s${i}`, 0, i * h * 0.1));
    const { elements, pages } = layOntoPages(els, A4);
    expect(pages).toBeGreaterThanOrEqual(3);
    let lastPage = 0;
    let lastY = -Infinity;
    for (const el of elements) {
      const b = boundsOf(el);
      const top = pageAt(A4, pages, b.minX + 1, b.minY + 1);
      const bottom = pageAt(A4, pages, b.maxX - 1, b.maxY - 1);
      expect(top).not.toBeNull();
      expect(bottom).toBe(top);
      // Reading order is kept: later lines never come before earlier ones.
      if (top! === lastPage) expect(b.minY).toBeGreaterThan(lastY);
      else expect(top!).toBeGreaterThan(lastPage);
      lastPage = top!;
      lastY = b.minY;
    }
  });

  it('shrinks writing wider than a page to fit across', () => {
    const { elements } = layOntoPages([line('wide', -2000, 0, 5000)], A4);
    const b = boundsOf(elements[0]);
    expect(b.maxX - b.minX).toBeLessThanOrEqual(pageSize(A4).w);
    expect(b.minX).toBeGreaterThanOrEqual(pageRect(A4, 0).minX);
  });

  it('keeps handwriting with its table', () => {
    const table: SceneElement = {
      id: 't',
      type: 'table',
      cx: 100,
      cy: 3000,
      w: 200,
      h: 60,
      rotation: 0,
      rows: [[{ text: 'a' }]],
      colWidths: [200],
      header: false,
      fontSize: 15,
      color: 'ink',
    };
    const ink: StrokeElement = { ...line('i', 20, 2990, 40), anchor: { table: 't', row: 0, col: 0 } };
    const { elements } = layOntoPages([line('a', 0, 0), table, ink], A4);
    const t = boundsOf(elements[1]);
    const i = boundsOf(elements[2]);
    expect(i.minX).toBeGreaterThanOrEqual(t.minX - 1);
    expect(i.maxY).toBeLessThanOrEqual(t.maxY + 12);
  });
});
