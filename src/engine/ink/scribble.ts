/**
 * Scribble out to erase: a quick back-and-forth scratch drawn over writing removes what it
 * covers. Telling a scratch-out from writing is the hard part, so every test must pass:
 *  - the stroke goes back and forth along one direction several times,
 *  - each swing crosses most of its width (loops and letters like m, w, z do not),
 *  - it is compact and drawn quickly,
 *  - and there is something underneath to erase; otherwise it stays as ink.
 */

import { boxCorners } from '../geometry';
import type { SceneElement } from '../types';

export const SCRIBBLE = {
  /** Back-and-forth turns needed. */
  minReversals: 5,
  /** Each swing must cross at least this share of the stroke's length along its main axis. */
  minSwing: 0.45,
  /** Path length against the stroke's main-axis length. */
  minRatio: 4,
  /** Largest scribble, in screen px. */
  maxExtentPx: 360,
  /** Slowest average speed, screen px per ms. */
  minSpeed: 0.5,
  /** Share of a stroke's points that must be under the scribble for it to be erased. */
  strokeCover: 0.35,
  /** Share of a box that must be under the scribble for it to be erased. */
  boxCover: 0.6,
};

interface Frame {
  cx: number;
  cy: number;
  /** Main direction (unit vector) and the one across it. */
  ux: number;
  uy: number;
  /** Half lengths along and across. */
  a: number;
  b: number;
}

/** The stroke's main direction and the box around it along that direction. */
function frameOf(points: number[]): Frame | null {
  const n = points.length / 3;
  if (n < 3) return null;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += points[i * 3];
    my += points[i * 3 + 1];
  }
  mx /= n;
  my /= n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = points[i * 3] - mx;
    const dy = points[i * 3 + 1] - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  let minA = Infinity;
  let maxA = -Infinity;
  let minB = Infinity;
  let maxB = -Infinity;
  for (let i = 0; i < n; i++) {
    const dx = points[i * 3] - mx;
    const dy = points[i * 3 + 1] - my;
    const a = dx * ux + dy * uy;
    const b = -dx * uy + dy * ux;
    minA = Math.min(minA, a);
    maxA = Math.max(maxA, a);
    minB = Math.min(minB, b);
    maxB = Math.max(maxB, b);
  }
  const ca = (minA + maxA) / 2;
  const cb = (minB + maxB) / 2;
  return {
    cx: mx + ca * ux - cb * uy,
    cy: my + ca * uy + cb * ux,
    ux,
    uy,
    a: (maxA - minA) / 2,
    b: (maxB - minB) / 2,
  };
}

/** Whether a stroke, drawn in `durationMs` at this zoom, is a scratch-out. */
export function isScribble(points: number[], zoom: number, durationMs: number): boolean {
  const f = frameOf(points);
  if (!f) return false;
  const length = f.a * 2;
  if (length * zoom < 12 || Math.max(f.a, f.b) * 2 * zoom > SCRIBBLE.maxExtentPx) return false;

  // Walk along the main axis, counting turns whose swing crosses most of the stroke.
  const n = points.length / 3;
  let path = 0;
  let reversals = 0;
  let dir = 0;
  let turnAt = 0;
  let extreme = 0;
  for (let i = 0; i < n; i++) {
    const x = points[i * 3];
    const y = points[i * 3 + 1];
    if (i > 0) path += Math.hypot(x - points[i * 3 - 3], y - points[i * 3 - 2]);
    const a = (x - f.cx) * f.ux + (y - f.cy) * f.uy;
    if (i === 0) {
      turnAt = extreme = a;
      continue;
    }
    if (dir >= 0 && a > extreme) {
      extreme = a;
      if (dir === 0 && a - turnAt > length * 0.1) dir = 1;
    } else if (dir <= 0 && a < extreme) {
      extreme = a;
      if (dir === 0 && turnAt - a > length * 0.1) dir = -1;
    } else if (dir !== 0 && Math.abs(a - extreme) > length * 0.1) {
      // Turned: count it if the swing that just ended was wide.
      if (Math.abs(extreme - turnAt) >= length * SCRIBBLE.minSwing) reversals++;
      turnAt = extreme;
      extreme = a;
      dir = -dir;
    }
  }
  if (Math.abs(extreme - turnAt) >= length * SCRIBBLE.minSwing) reversals++;
  // Swings counted, so turns are one fewer than swings.
  reversals = Math.max(0, reversals - 1);

  if (reversals < SCRIBBLE.minReversals) return false;
  if (path / length < SCRIBBLE.minRatio) return false;
  return durationMs <= 0 || (path * zoom) / durationMs >= SCRIBBLE.minSpeed;
}

function inside(f: Frame, pad: number, x: number, y: number): boolean {
  const dx = x - f.cx;
  const dy = y - f.cy;
  return Math.abs(dx * f.ux + dy * f.uy) <= f.a + pad && Math.abs(-dx * f.uy + dy * f.ux) <= f.b + pad;
}

/** What a scratch-out covers: strokes mostly under it, and boxes it mostly hides. */
export function scribbleTargets(points: number[], elements: readonly SceneElement[], pad: number): SceneElement[] {
  const f = frameOf(points);
  if (!f) return [];
  const out: SceneElement[] = [];
  for (const el of elements) {
    if (el.locked) continue;
    if (el.type === 'stroke') {
      const n = el.points.length / 3;
      if (n === 0) continue;
      let hits = 0;
      for (let i = 0; i < n; i++) if (inside(f, pad, el.points[i * 3], el.points[i * 3 + 1])) hits++;
      if (hits / n >= SCRIBBLE.strokeCover) out.push(el);
      continue;
    }
    // A box: sample it on a grid and see how much of it is under the scribble.
    const corners = boxCorners(el);
    let hits = 0;
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps; j++) {
        const u = i / steps;
        const v = j / steps;
        const x = corners[0][0] + (corners[1][0] - corners[0][0]) * u + (corners[3][0] - corners[0][0]) * v;
        const y = corners[0][1] + (corners[1][1] - corners[0][1]) * u + (corners[3][1] - corners[0][1]) * v;
        if (inside(f, pad, x, y)) hits++;
      }
    }
    if (hits / ((steps + 1) * (steps + 1)) >= SCRIBBLE.boxCover) out.push(el);
  }
  return out;
}
