import { boundsOf, boxCorners, toLocal, unionBounds } from './geometry';
import type { Box, SceneElement } from './types';
import type { Camera } from './viewport';

export type Handle = 'move' | 'scale' | 'rotate';

/** Space between the selected content and the frame drawn around it, in screen px. */
export const FRAME_PAD = 8;
/** How far the rotate handle floats above the frame, in screen px. */
export const ROTATE_OFFSET = 30;
/** Finger-sized hit radius around each handle, in screen px. */
const HANDLE_REACH = 22;

/**
 * The box drawn around a selection. A single object keeps its own orientation, so a
 * rotated sticky note gets a rotated frame; anything else gets an upright box.
 */
export function frameFor(elements: readonly SceneElement[]): Box | null {
  if (elements.length === 0) return null;
  if (elements.length === 1 && elements[0].type !== 'stroke') {
    const el = elements[0];
    return { cx: el.cx, cy: el.cy, w: el.w, h: el.h, rotation: el.rotation };
  }
  // Strokes report generous bounds; tighten them so the frame hugs the ink.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    const b = boundsOf(el);
    const trim = el.type === 'stroke' ? el.size / 2 : 0;
    minX = Math.min(minX, b.minX + trim);
    minY = Math.min(minY, b.minY + trim);
    maxX = Math.max(maxX, b.maxX - trim);
    maxY = Math.max(maxY, b.maxY - trim);
  }
  if (!Number.isFinite(minX)) {
    const u = unionBounds(elements)!;
    return { cx: (u.minX + u.maxX) / 2, cy: (u.minY + u.maxY) / 2, w: 0, h: 0, rotation: 0 };
  }
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    w: maxX - minX,
    h: maxY - minY,
    rotation: 0,
  };
}

/** The frame as drawn: in screen px, padded, with its handle positions. */
export function frameOnScreen(frame: Box, cam: Camera) {
  const box: Box = {
    cx: (frame.cx - cam.x) * cam.zoom,
    cy: (frame.cy - cam.y) * cam.zoom,
    w: frame.w * cam.zoom + FRAME_PAD * 2,
    h: frame.h * cam.zoom + FRAME_PAD * 2,
    rotation: frame.rotation,
  };
  const corners = boxCorners(box);
  const cos = Math.cos(box.rotation);
  const sin = Math.sin(box.rotation);
  const up = box.h / 2 + ROTATE_OFFSET;
  const rotate: [number, number] = [box.cx + up * sin, box.cy - up * cos];
  const topMid: [number, number] = [box.cx + (box.h / 2) * sin, box.cy - (box.h / 2) * cos];
  return { box, corners, rotate, topMid };
}

/** Which part of the selection frame is under a screen point, if any. */
export function handleAt(frame: Box, cam: Camera, sx: number, sy: number): Handle | null {
  const f = frameOnScreen(frame, cam);
  if (Math.hypot(sx - f.rotate[0], sy - f.rotate[1]) <= HANDLE_REACH) return 'rotate';
  for (const [x, y] of f.corners) {
    if (Math.hypot(sx - x, sy - y) <= HANDLE_REACH) return 'scale';
  }
  const local = toLocal(f.box, sx, sy);
  if (Math.abs(local.x) <= f.box.w / 2 && Math.abs(local.y) <= f.box.h / 2) return 'move';
  return null;
}

/** Rotation snaps to the nearest 45° when it is within a few degrees of it. */
export function snapAngle(angle: number): number {
  const step = Math.PI / 4;
  const nearest = Math.round(angle / step) * step;
  return Math.abs(angle - nearest) < (4 * Math.PI) / 180 ? nearest : angle;
}
