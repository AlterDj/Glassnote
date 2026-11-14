import { beforeEach, describe, expect, it } from 'vitest';
import { Arbiter, type ArbiterHandlers, type GestureDelta, type PointerDown } from './arbiter';

function setup() {
  const log: string[] = [];
  const deltas: GestureDelta[] = [];
  const handlers: ArbiterHandlers = {
    strokeStart: (p) => log.push(`start:${p.id}`),
    strokeMove: (p) => log.push(`move:${p.id}`),
    strokeEnd: (p) => log.push(`end:${p.id}`),
    strokeCancel: () => log.push('cancel'),
    gestureStart: () => log.push('gstart'),
    gestureChange: (g) => {
      log.push('gchange');
      deltas.push(g);
    },
    gestureEnd: () => log.push('gend'),
    tap: (n) => log.push(`tap:${n}`),
  };
  return { arb: new Arbiter(handlers), log, deltas };
}

const down = (id: number, x: number, y: number, t: number, contact = 20): PointerDown => ({
  id,
  x,
  y,
  t,
  kind: 'touch',
  contact,
});
const at = (id: number, x: number, y: number, t: number) => ({ id, x, y, t });

describe('Arbiter', () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
  });

  it('draws with a single touch', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 100, 100, 0));
    arb.move(at(1, 120, 110, 16));
    arb.up(at(1, 140, 120, 32));
    expect(log).toEqual(['start:1', 'move:1', 'end:1']);
    expect(arb.mode).toBe('idle');
  });

  it('turns two touches that land together into pan/zoom and discards the ink', () => {
    const { arb, log, deltas } = ctx;
    arb.down(down(1, 100, 300, 0));
    arb.down(down(2, 200, 300, 40));
    expect(log).toEqual(['start:1', 'cancel']);
    expect(arb.mode).toBe('gesture');

    arb.move(at(2, 220, 300, 60)); // crosses the tap slop → gesture begins
    arb.move(at(2, 300, 300, 80)); // spread 60 → 100, centroid moves right by 40
    expect(log.slice(2)).toEqual(['gstart', 'gchange']);
    expect(deltas[0].scale).toBeCloseTo(100 / 60);
    expect(deltas[0].dx).toBeCloseTo(40);
    expect(deltas[0].dy).toBeCloseTo(0);

    arb.up(at(2, 300, 300, 100));
    arb.up(at(1, 100, 300, 120));
    expect(log.slice(4)).toEqual(['gend']);
    expect(arb.mode).toBe('idle');
  });

  it('ignores a palm that lands while a stroke is under way', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 100, 100, 0));
    arb.move(at(1, 160, 140, 200));
    arb.down(down(2, 300, 600, 400));
    arb.move(at(2, 310, 610, 420));
    arb.move(at(1, 200, 160, 430));
    arb.up(at(2, 310, 610, 500));
    arb.up(at(1, 220, 170, 520));
    expect(log).toEqual(['start:1', 'move:1', 'move:1', 'end:1']);
  });

  it('treats a touch that has been resting still as a hand once the pen lands', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 300, 700, 0)); // hand settles on the glass
    arb.move(at(1, 302, 701, 200));
    arb.down(down(2, 120, 300, 600)); // stylus lands
    arb.move(at(2, 160, 320, 620));
    arb.move(at(1, 304, 702, 630)); // hand shuffles: ignored
    arb.up(at(2, 200, 340, 700));
    expect(log).toEqual(['start:1', 'move:1', 'cancel', 'start:2', 'move:2', 'end:2']);

    // The hand is still down; the next pen stroke must still draw.
    arb.down(down(3, 130, 360, 900));
    arb.up(at(3, 180, 360, 1000));
    expect(log.slice(6)).toEqual(['start:3', 'end:3']);
  });

  it('ignores touches with a palm-sized contact patch', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 300, 700, 0, 140));
    arb.down(down(2, 100, 100, 20));
    arb.up(at(2, 150, 100, 200));
    arb.up(at(1, 300, 700, 300));
    expect(log).toEqual(['start:2', 'end:2']);
  });

  it('reports a two-finger tap', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 100, 300, 0));
    arb.down(down(2, 200, 300, 30));
    arb.move(at(1, 103, 302, 60)); // jitter inside the slop
    arb.up(at(1, 103, 302, 120));
    arb.up(at(2, 200, 300, 140));
    expect(log).toEqual(['start:1', 'cancel', 'tap:2']);
  });

  it('reports a three-finger tap', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 100, 300, 0));
    arb.down(down(2, 200, 300, 20));
    arb.down(down(3, 300, 300, 50));
    arb.up(at(2, 200, 300, 130));
    arb.up(at(1, 100, 300, 140));
    arb.up(at(3, 300, 300, 150));
    expect(log).toEqual(['start:1', 'cancel', 'tap:3']);
  });

  it('accepts a slower, wobblier three-finger tap', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 100, 300, 0));
    arb.down(down(2, 200, 300, 60));
    arb.down(down(3, 300, 300, 140));
    arb.move(at(1, 112, 308, 200)); // 14 px of roll: too much for two fingers, fine for three
    arb.up(at(1, 112, 308, 330));
    arb.up(at(2, 200, 300, 380));
    arb.up(at(3, 300, 300, 430));
    expect(log).toEqual(['start:1', 'cancel', 'tap:3']);
  });

  it('counts a third finger that lands after the first has already lifted', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 100, 300, 0));
    arb.down(down(2, 200, 300, 40));
    arb.up(at(1, 100, 300, 120));
    arb.down(down(3, 300, 300, 150));
    arb.up(at(2, 200, 300, 240));
    arb.up(at(3, 300, 300, 260));
    expect(log).toEqual(['start:1', 'cancel', 'tap:3']);
  });

  it('does not report a tap after the fingers moved or lingered', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 100, 300, 0));
    arb.down(down(2, 200, 300, 30));
    arb.up(at(1, 100, 300, 500));
    arb.up(at(2, 200, 300, 520));
    expect(log).toEqual(['start:1', 'cancel']);
  });

  it('resumes the gesture when a finger comes back after a pinch', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 100, 300, 0));
    arb.down(down(2, 200, 300, 30));
    arb.move(at(2, 240, 300, 60));
    arb.up(at(2, 240, 300, 100));
    expect(arb.mode).toBe('settle');
    arb.move(at(1, 150, 300, 120)); // one finger left: nothing happens
    arb.down(down(3, 260, 300, 200));
    arb.move(at(3, 300, 300, 220));
    arb.move(at(3, 320, 300, 240));
    expect(log).toEqual(['start:1', 'cancel', 'gstart', 'gend', 'gstart', 'gchange']);
  });

  it('drops a long motionless press instead of leaving a dot', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 100, 100, 0));
    arb.up(at(1, 101, 100, 800));
    expect(log).toEqual(['start:1', 'cancel']);
  });

  it('keeps a quick tap as a dot', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 100, 100, 0));
    arb.up(at(1, 100, 100, 90));
    expect(log).toEqual(['start:1', 'end:1']);
  });

  it('discards the stroke when the system cancels the touch', () => {
    const { arb, log } = ctx;
    arb.down(down(1, 100, 100, 0));
    arb.move(at(1, 200, 100, 300));
    arb.cancel(1, 320);
    expect(log).toEqual(['start:1', 'move:1', 'cancel']);
    expect(arb.mode).toBe('idle');
  });
});

describe('palm rejection setting', () => {
  const run = (palmContact: number, contact: number) => {
    let strokes = 0;
    const arbiter = new Arbiter({
      strokeStart: () => strokes++,
      strokeMove: () => undefined,
      strokeEnd: () => undefined,
      strokeCancel: () => undefined,
      gestureStart: () => undefined,
      gestureChange: () => undefined,
      gestureEnd: () => undefined,
      tap: () => undefined,
    });
    arbiter.config.palmContact = palmContact;
    arbiter.down({ id: 1, x: 10, y: 10, t: 0, kind: 'touch', contact });
    return strokes;
  };

  it('ignores a wide contact only at or above the chosen size', () => {
    expect(run(90, 70)).toBe(1);
    expect(run(90, 95)).toBe(0);
    // Strict catches the smaller patch that Normal lets through.
    expect(run(60, 70)).toBe(0);
    // Off: nothing is ever taken for a palm.
    expect(run(0, 300)).toBe(1);
  });
});

describe('with an active pen', () => {
  const make = () => {
    const log: string[] = [];
    const arbiter = new Arbiter(
      {
        strokeStart: (p) => log.push(`start ${p.kind}`),
        strokeMove: () => undefined,
        strokeEnd: () => log.push('end'),
        strokeCancel: (r) => log.push(`cancel ${r}`),
        gestureStart: () => log.push('pan'),
        gestureChange: (g) => log.push(`move ${Math.round(g.dx)},${Math.round(g.dy)} x${g.scale.toFixed(2)}`),
        gestureEnd: () => log.push('pan end'),
        tap: (n) => log.push(`tap ${n}`),
      },
      { penOnly: true },
    );
    return { arbiter, log };
  };
  const touch = (id: number, x: number, y: number, t: number) =>
    ({ id, x, y, t, kind: 'touch', contact: 20 }) as const;
  const pen = (id: number, x: number, y: number, t: number) =>
    ({ id, x, y, t, kind: 'pen', contact: 0, pressure: 0.5 }) as const;

  it('pans with one finger and never draws with it', () => {
    const { arbiter, log } = make();
    arbiter.down(touch(1, 100, 100, 0));
    arbiter.move({ id: 1, x: 130, y: 100, t: 16 });
    arbiter.move({ id: 1, x: 160, y: 120, t: 32 });
    arbiter.up({ id: 1, x: 160, y: 120, t: 48 });
    expect(log).toEqual(['pan', 'move 30,20 x1.00', 'pan end']);
  });

  it('draws with the pen while a finger rests on the screen', () => {
    const { arbiter, log } = make();
    arbiter.down(touch(1, 300, 300, 0));
    arbiter.down(pen(2, 50, 50, 400));
    arbiter.move({ id: 2, x: 90, y: 60, t: 420 });
    arbiter.up({ id: 2, x: 90, y: 60, t: 440 });
    expect(log).toEqual(['start pen', 'end']);
  });

  it('ignores a hand that lands while the pen writes or hovers', () => {
    const { arbiter, log } = make();
    arbiter.down(pen(2, 50, 50, 0));
    arbiter.down(touch(1, 300, 300, 10));
    arbiter.move({ id: 1, x: 340, y: 300, t: 30 });
    arbiter.up({ id: 2, x: 60, y: 50, t: 40 });
    arbiter.up({ id: 1, x: 340, y: 300, t: 50 });
    arbiter.penHover(100);
    arbiter.down(touch(3, 300, 300, 200));
    arbiter.move({ id: 3, x: 360, y: 300, t: 220 });
    expect(log).toEqual(['start pen', 'end']);
  });

  it('still undoes with a two-finger tap', () => {
    const { arbiter, log } = make();
    arbiter.down(touch(1, 100, 100, 0));
    arbiter.down(touch(2, 160, 100, 20));
    arbiter.up({ id: 1, x: 100, y: 100, t: 120 });
    arbiter.up({ id: 2, x: 160, y: 100, t: 130 });
    expect(log).toEqual(['tap 2']);
  });
});
