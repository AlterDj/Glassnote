import { describe, expect, it } from 'vitest';
import { Arbiter } from './arbiter';
import { looksLikePen, penOnlyFor } from './pen';

describe('telling a pen from a finger', () => {
  it('trusts the browser when it says pen', () => {
    expect(looksLikePen({ pointerType: 'pen', pressure: 0 })).toBe(true);
  });

  it('knows a pen the browser reported as touch or mouse, by its tilt or pressure', () => {
    expect(looksLikePen({ pointerType: 'touch', pressure: 0.5, tiltX: 18, tiltY: 0 })).toBe(true);
    expect(looksLikePen({ pointerType: 'touch', pressure: 0.5, altitudeAngle: 1.1 })).toBe(true);
    expect(looksLikePen({ pointerType: 'mouse', pressure: 0.37 })).toBe(true);
  });

  it('never takes a finger or a plain mouse for a pen', () => {
    expect(looksLikePen({ pointerType: 'touch', pressure: 0.5, tiltX: 0, tiltY: 0, altitudeAngle: Math.PI / 2 })).toBe(
      false,
    );
    expect(looksLikePen({ pointerType: 'mouse', pressure: 0.5 })).toBe(false);
    expect(looksLikePen({ pointerType: 'mouse', pressure: 0 })).toBe(false);
  });

  it('lets the hand button decide over pen detection', () => {
    expect(penOnlyFor('auto', true, true)).toBe(true);
    expect(penOnlyFor('auto', true, false)).toBe(false);
    expect(penOnlyFor('auto', false, true)).toBe(false);
    expect(penOnlyFor('pan', false, false)).toBe(true);
    expect(penOnlyFor('draw', true, true)).toBe(false);
  });

  it('never inks with a finger once only the pen draws', () => {
    const log: string[] = [];
    const arbiter = new Arbiter({
      strokeStart: (p) => log.push(`stroke ${p.kind}`),
      strokeMove: () => undefined,
      strokeEnd: () => undefined,
      strokeCancel: () => undefined,
      gestureStart: () => log.push('pan'),
      gestureChange: () => undefined,
      gestureEnd: () => undefined,
      tap: () => undefined,
    });
    // A pen writes, then pen mode turns on at once (as the engine does on the pen's first touch).
    arbiter.down({ id: 1, x: 10, y: 10, t: 0, kind: 'pen', contact: 0, pressure: 0.4 });
    arbiter.config.penOnly = penOnlyFor('auto', true, true);
    arbiter.up({ id: 1, x: 20, y: 10, t: 50 });
    // A finger, a palm and a second finger afterwards: none of them ink.
    arbiter.down({ id: 2, x: 100, y: 100, t: 2000, kind: 'touch', contact: 20 });
    arbiter.move({ id: 2, x: 140, y: 100, t: 2030 });
    arbiter.up({ id: 2, x: 140, y: 100, t: 2060 });
    arbiter.down({ id: 3, x: 300, y: 300, t: 3000, kind: 'touch', contact: 60 });
    arbiter.up({ id: 3, x: 300, y: 300, t: 3020 });
    expect(log.filter((l) => l === 'stroke touch')).toEqual([]);
    expect(log).toContain('pan');
  });
});

describe('pen lift', () => {
  it('keeps writing while the pen presses, and lifts when it stops', async () => {
    const { penContact } = await import('./pen');
    expect(penContact(0.3, true, 0.05)).toBe(true);
    expect(penContact(0.04, true, 0.05)).toBe(false);
    expect(penContact(0, true, 0)).toBe(false);
  });

  it('needs a little more pressure to land again, so it does not flicker', async () => {
    const { penContact, LIFT_GAP } = await import('./pen');
    expect(penContact(0.06, false, 0.05)).toBe(false);
    expect(penContact(0.05 + LIFT_GAP, false, 0.05)).toBe(true);
    // The very first touch lands at the line itself.
    expect(penContact(0.05, false, 0.05, 0)).toBe(true);
  });

  it('leaves pens without pressure to the screen', async () => {
    const { penContact, penPressure } = await import('./pen');
    expect(penContact(undefined, false, 0.4)).toBe(true);
    expect(penPressure({ pointerType: 'touch', pressure: 0 })).toBeUndefined();
    expect(penPressure({ pointerType: 'pen', pressure: 0 })).toBe(0);
    expect(penPressure({ pointerType: 'mouse', pressure: 0.5 })).toBeUndefined();
  });
});
