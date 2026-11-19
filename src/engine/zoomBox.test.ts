import { describe, expect, it } from 'vitest';
import { defaultSetup, pageGuides, pageRect, writingLeft } from './pageSetup';
import { advance, boxToWorld, boxZoom, insideBox, nextLine, nudge, targetAt } from './zoomBox';

const A4 = { ...defaultSetup(), x: 0, y: 0 };
const ruled = { color: '#fff', pattern: 'ruled' as const };
const box = { left: 8, top: 500, width: 360, height: 200 };

describe('the zoom writing box', () => {
  const t = targetAt(A4, ruled, 0, box, 3, 0, 120);

  it('writes in a target on the page, inside the writing area, a rule two thirds down', () => {
    expect(t.x).toBeGreaterThanOrEqual(writingLeft(A4) - t.w * 0.05 - 0.01);
    expect(boxZoom(t, box)).toBeCloseTo(3);
    const g = pageGuides(A4);
    const ruleY = t.y + t.h * 0.66;
    const k = (ruleY - g.top) / g.step;
    expect(Math.abs(k - Math.round(k))).toBeLessThan(0.01);
  });

  it('turns a point in the box into the spot on the page', () => {
    const w = boxToWorld(t, box, box.left + 90, box.top + 30);
    expect(w.x).toBeCloseTo(t.x + 30);
    expect(w.y).toBeCloseTo(t.y + 10);
    expect(insideBox(box, 10, 510)).toBe(true);
    expect(insideBox(box, 10, 490)).toBe(false);
  });

  it('moves on along the line when writing nears its end, then to the next line', () => {
    expect(advance(A4, ruled, t, t.x + t.w * 0.5)).toBe(t);
    const on = advance(A4, ruled, t, t.x + t.w * 0.9);
    expect(on.x).toBeGreaterThan(t.x);
    expect(on.y).toBe(t.y);
    const right = pageRect(A4, 0).maxX;
    let end = t;
    for (let i = 0; i < 20; i++) end = nudge(A4, end, 1);
    expect(end.x + end.w).toBeLessThanOrEqual(right);
    const wrapped = advance(A4, ruled, end, end.x + end.w);
    expect(wrapped.x).toBeLessThan(end.x);
    expect(wrapped.y).toBeCloseTo(end.y + pageGuides(A4).step);
    expect(nextLine(A4, ruled, t).y).toBeCloseTo(t.y + pageGuides(A4).step);
  });
});
