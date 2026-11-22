/**
 * A rendering benchmark for development: a heavy note, then the time to paint it and the
 * work done per frame during a two-finger pan and pinch. Run from the console with
 *   (await import('/src/dev/bench.ts')).bench(window.__engine)
 * Never imported by the app itself.
 */

import type { Engine } from '../engine/engine';
import type { SceneElement, StrokeElement, TableElement, TextElement } from '../engine/types';

function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1103515245 + 12345) % 2147483648;
    return a / 2147483648;
  };
}

/** About 3,000 strokes, two tables and ten text boxes, packed into about two screens. */
export function heavyNote(width: number, height: number): SceneElement[] {
  const r = seeded(11);
  const els: SceneElement[] = [];
  for (let i = 0; i < 3000; i++) {
    const x = r() * width * 1.4;
    const y = r() * height * 1.6;
    const pts: number[] = [];
    for (let k = 0; k < 24; k++) pts.push(x + k * 1.6, y + Math.sin(k / 2 + i) * 5, 0.4 + r() * 0.3);
    const s: StrokeElement = {
      id: `s${i}`,
      type: 'stroke',
      pen: i % 7 ? 'fountain' : 'pencil',
      color: 'ink',
      size: 2.5,
      points: pts,
    };
    els.push(s);
  }
  for (let t = 0; t < 2; t++) {
    const rows = Array.from({ length: 20 }, (_, ri) =>
      Array.from({ length: 5 }, (_, c) => ({ text: ri === 0 ? `Head ${c}` : `Cell ${ri}.${c} with words` })),
    );
    const table: TableElement = {
      id: `t${t}`,
      type: 'table',
      cx: 200 + t * 420,
      cy: 400,
      w: 400,
      h: 500,
      rotation: 0,
      rows,
      colWidths: [80, 80, 80, 80, 80],
      header: true,
      fontSize: 13,
      color: 'ink',
    };
    els.push(table);
  }
  for (let i = 0; i < 10; i++) {
    const text: TextElement = {
      id: `x${i}`,
      type: 'text',
      cx: 100 + (i % 5) * 150,
      cy: 80 + Math.floor(i / 5) * 60,
      w: 120,
      h: 30,
      rotation: 0,
      text: 'A line of typed text',
      color: 'ink',
      fontSize: 18,
    };
    els.push(text);
  }
  return els;
}

const frame = () => new Promise<number>((r) => requestAnimationFrame(r));

export async function bench(engine: Engine) {
  const e = engine as unknown as Record<string, any>;
  const host: HTMLElement = e.host;
  const w = host.clientWidth;
  const h = host.clientHeight;
  engine.load(heavyNote(w, h), { x: 0, y: 0, zoom: 1 }, { color: '#1d1f23', pattern: 'dots' });
  for (let i = 0; i < 5; i++) await frame();

  // 1. One full paint of the scene.
  const env = { image: () => null, editingId: null, editingCell: null };
  const paints: number[] = [];
  for (let i = 0; i < 8; i++) {
    const t0 = performance.now();
    e.renderer.drawScene(e.camera, e.scene.elements, e.paper, env);
    paints.push(performance.now() - t0);
  }

  // 2. Work per frame while two fingers pan and pinch.
  const work: number[] = [];
  const original = e.frameNow;
  e.frameNow = () => {
    const t0 = performance.now();
    original();
    work.push(performance.now() - t0);
  };
  const canvas = host.querySelector('canvas')!;
  const fire = (type: string, id: number, x: number, y: number) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        pointerId: id,
        pointerType: 'touch',
        bubbles: true,
        width: 20,
        height: 20,
        clientX: x,
        clientY: y,
      }),
    );
  fire('pointerdown', 901, w * 0.4, h * 0.5);
  fire('pointerdown', 902, w * 0.6, h * 0.5);
  const gaps: number[] = [];
  let last = await frame();
  for (let k = 1; k <= 60; k++) {
    const spread = 1 + k * 0.004;
    fire('pointermove', 901, w * 0.5 - w * 0.1 * spread - k * 2, h * 0.5 + k);
    fire('pointermove', 902, w * 0.5 + w * 0.1 * spread - k * 2, h * 0.5 + k);
    const now = await frame();
    gaps.push(now - last);
    last = now;
  }
  fire('pointerup', 901, 0, 0);
  fire('pointerup', 902, 0, 0);
  for (let i = 0; i < 20; i++) await frame();
  e.frameNow = original;

  const avg = (v: number[]) => Math.round((v.reduce((a, b) => a + b, 0) / Math.max(1, v.length)) * 10) / 10;
  const max = (v: number[]) => Math.round(Math.max(0, ...v) * 10) / 10;
  return {
    elements: e.scene.elements.length,
    paintMs: { avg: avg(paints), max: max(paints) },
    panFrameWorkMs: {
      frames: work.length,
      avg: avg(work),
      max: max(work),
      total: Math.round(work.reduce((a, b) => a + b, 0)),
    },
    panFrameGapMs: { avg: avg(gaps), max: max(gaps) },
  };
}
