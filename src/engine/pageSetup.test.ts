import { describe, expect, it } from 'vitest';
import { PAGE_GAP } from './pages';
import {
  activePages,
  defaultSetup,
  fitOnto,
  ghostRect,
  pageAt,
  pageCount,
  pageGuides,
  pageIndexAt,
  pageOf,
  pageRect,
  pageSize,
  ruleNear,
  setupAround,
} from './pageSetup';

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
    expect(pageIndexAt(A4, 10, r.minY + 10)).toBe(2);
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

describe('pages side by side (flip)', () => {
  const row = { ...A4, flow: 'flip' as const };
  it('lie in a row, and are found by where a point is across', () => {
    const { w } = pageSize(row);
    const r = pageRect(row, 2);
    expect(r.minY).toBe(0);
    expect(r.minX).toBeCloseTo(2 * (w + PAGE_GAP));
    expect(pageIndexAt(row, r.minX + 5, 10)).toBe(2);
    expect(pageAt(row, 3, r.minX + 5, 10)).toBe(2);
    expect(ghostRect(row, 3).minX).toBeGreaterThan(r.maxX);
    expect(pageCount(row, { minX: 0, minY: 0, maxX: r.minX + 5, maxY: 10 })).toBe(3);
  });
});

describe('keeping things on their page', () => {
  const r = pageRect(A4, 0);
  it('leaves what fits alone and slides back what sticks out', () => {
    expect(fitOnto({ minX: 100, minY: 100, maxX: 200, maxY: 200 }, r)).toMatchObject({ scale: 1, dx: 0, dy: 0 });
    const out = fitOnto({ minX: r.maxX - 50, minY: 100, maxX: r.maxX + 50, maxY: 200 }, r);
    expect(out.scale).toBe(1);
    expect(out.dx).toBeCloseTo(-50);
  });

  it('shrinks what is larger than the page, inside its edges', () => {
    const f = fitOnto({ minX: -100, minY: 0, maxX: 2000, maxY: 300 }, r);
    expect(f.scale).toBeLessThan(1);
    const left = f.ox + f.dx;
    expect(left).toBeGreaterThanOrEqual(r.minX);
    expect(left + 2100 * f.scale).toBeLessThanOrEqual(r.maxX);
  });

  it('belongs to the page that holds its centre', () => {
    const h = pageSize(A4).h;
    expect(pageOf(A4, 3, { minX: 0, minY: h + 40, maxX: 10, maxY: h + 60 })).toBe(1);
    expect(pageOf(A4, 2, { minX: 0, minY: h * 5, maxX: 10, maxY: h * 5 + 10 })).toBe(1);
  });
});

describe("a page's rules", () => {
  const ruled = { color: '#fff', pattern: 'ruled' as const };
  it('are found near a height, and only in the ruled area', () => {
    const g = pageGuides(A4);
    const first = g.top;
    expect(ruleNear(A4, ruled, 0, first + 2)).toBeCloseTo(first);
    expect(ruleNear(A4, ruled, 0, first + g.step * 3 - 3)).toBeCloseTo(first + g.step * 3);
    expect(ruleNear(A4, ruled, 0, 5)).toBeNull();
    expect(ruleNear(A4, { color: '#fff', pattern: 'dots' }, 0, first)).toBeNull();
    const second = pageRect(A4, 1).minY;
    expect(ruleNear(A4, ruled, 1, second + first + 1)).toBeCloseTo(second + first);
  });
});
