import { describe, expect, it } from 'vitest';
import { PAGE_GAP } from './pages';
import { activePages, defaultSetup, ghostRect, pageAt, pageCount, pageGuides, pageIndexAt, pageRect, pageSize, setupAround } from './pageSetup';

const A4 = { ...defaultSetup(), x: 0, y: 0 };

describe('class mode pages', () => {
  it('are true to size', () => {
    const a4 = pageSize(A4);
    expect(a4.w).toBeCloseTo(793.7, 1);
    expect(a4.h).toBeCloseTo(1122.5, 1);
    const a3 = pageSize({ size: 'A3', orientation: 'landscape' });
    expect(a3.w).toBeCloseTo(1587.4, 1);
    expect(a3.h).toBeCloseTo(1122.5, 1);
  });

  it('stack down in one column with a gap between', () => {
    const r = pageRect(A4, 2);
    const h = pageSize(A4).h;
    expect(r.minY).toBeCloseTo(2 * (h + PAGE_GAP));
    expect(pageIndexAt(A4, r.minY + 10)).toBe(2);
    expect(pageAt(A4, 3, 10, r.minY + 10)).toBe(2);
    expect(pageAt(A4, 3, -5, r.minY + 10)).toBeNull();
    expect(pageAt(A4, 2, 10, r.minY + 10)).toBeNull();
  });

  it('grow with the writing, never below the pages asked for', () => {
    const h = pageSize(A4).h;
    expect(pageCount(A4, null)).toBe(1);
    expect(pageCount({ ...A4, minPages: 3 }, { minX: 0, minY: 0, maxX: 10, maxY: 10 })).toBe(3);
    expect(pageCount(A4, { minX: 0, minY: 0, maxX: 10, maxY: h * 2.5 })).toBe(3);
    expect(ghostRect(A4, 2).minY).toBeGreaterThan(pageRect(A4, 1).maxY);
  });

  it('are laid out around writing that is already there', () => {
    const s = setupAround(A4, { minX: 100, minY: 200, maxX: 400, maxY: 3000 }, { x: 0, y: 0 });
    expect(s.x).toBeLessThan(100);
    expect(s.y).toBeLessThan(200);
    expect(s.minPages).toBe(3);
    expect(s.off).toBe(false);
  });

  it('print school paper guides where they belong', () => {
    const g = pageGuides(A4);
    expect(g.marginX).not.toBeNull();
    expect(g.headerY).not.toBeNull();
    expect(g.top).toBeLessThan(g.bottom);
    const cornell = pageGuides({ ...A4, template: 'cornell' });
    expect(cornell.marginX).toBeNull();
    expect(cornell.cueX).toBeCloseTo(g.w * 0.3);
    expect(cornell.summaryY).toBeGreaterThan(cornell.top);
  });

  it('can be switched off and kept', () => {
    expect(activePages({ color: '#fff', pattern: 'dots' })).toBeNull();
    expect(activePages({ color: '#fff', pattern: 'dots', pages: { ...A4, off: true } })).toBeNull();
    expect(activePages({ color: '#fff', pattern: 'dots', pages: A4 })).toBe(A4);
  });
});
