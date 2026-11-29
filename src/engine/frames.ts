/**
 * Frames on canvas notes: named areas whose contents move with them, are cut at their
 * edges, and can be exported on their own. A thing belongs to the frame its middle is in
 * (the topmost, where frames overlap), so dropping something in or dragging it out needs
 * no bookkeeping. Frames stay upright.
 */

import { boundsOf } from './geometry';
import type { Bounds, FrameElement, SceneElement } from './types';

export const isFrame = (el: SceneElement): el is FrameElement => el.type === 'frame';

export function frameRect(f: FrameElement): Bounds {
  return { minX: f.cx - f.w / 2, minY: f.cy - f.h / 2, maxX: f.cx + f.w / 2, maxY: f.cy + f.h / 2 };
}

const inside = (b: Bounds, x: number, y: number) => x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;

/** The middle of a thing, as frames judge it. */
export function middleOf(el: SceneElement): { x: number; y: number } {
  if (el.type !== 'stroke') return { x: el.cx, y: el.cy };
  const b = boundsOf(el);
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

/** The frame a thing is in, if any: the topmost frame its middle lies within. */
export function frameOf(el: SceneElement, frames: readonly FrameElement[]): FrameElement | null {
  if (isFrame(el) || frames.length === 0) return null;
  const m = middleOf(el);
  for (let i = frames.length - 1; i >= 0; i--) if (inside(frameRect(frames[i]), m.x, m.y)) return frames[i];
  return null;
}

/**
 * Whether things are locked: by their own lock, or by the locked frame they sit in, so a
 * frame's lock holds what is in it. Built once for many questions about one scene.
 */
export function lockTest(els: readonly SceneElement[]): (el: SceneElement) => boolean {
  const frames = els.filter(isFrame);
  if (!frames.some((f) => f.locked)) return (el) => !!el.locked;
  return (el) => !!el.locked || !!frameOf(el, frames)?.locked;
}

/** What is in a frame. */
export function membersOf(frame: FrameElement, els: readonly SceneElement[]): SceneElement[] {
  const frames = els.filter(isFrame);
  return els.filter((el) => frameOf(el, frames)?.id === frame.id);
}

/** A name for a new frame: Frame 1, Frame 2… the next one not taken. */
export function nextFrameName(frames: readonly FrameElement[]): string {
  const taken = new Set(frames.map((f) => f.name));
  let n = frames.length + 1;
  while (taken.has(`Frame ${n}`)) n++;
  return `Frame ${n}`;
}

/** How tall a frame's name label is, and how far above the frame, in screen px. */
export const LABEL_H = 18;
export const LABEL_GAP = 4;

/** Where a frame's name sits (above its top-left corner), in world units at a zoom. */
export function labelRect(f: FrameElement, zoom: number): Bounds {
  const r = frameRect(f);
  const w = Math.min(r.maxX - r.minX, (f.name.length * 7 + 8) / zoom);
  return {
    minX: r.minX,
    minY: r.minY - (LABEL_H + LABEL_GAP) / zoom,
    maxX: r.minX + w,
    maxY: r.minY - LABEL_GAP / zoom,
  };
}

/**
 * Whether a point picks a frame: on its edge (within `tol`) or on its name. Its inside
 * is left to what is in it, so writing and picking things there work as usual.
 */
export function hitFrame(f: FrameElement, x: number, y: number, tol: number, zoom: number): boolean {
  if (inside(labelRect(f, zoom), x, y)) return true;
  const r = frameRect(f);
  const near = x >= r.minX - tol && x <= r.maxX + tol && y >= r.minY - tol && y <= r.maxY + tol;
  const deep = x > r.minX + tol && x < r.maxX - tol && y > r.minY + tol && y < r.maxY - tol;
  return near && !deep;
}
