import { boundsOf, boxCorners, toLocal, unionBounds } from './geometry';
import { CORNERS, handlePoint, SIDES, type ResizeHandle } from './resize';
import type { Bounds, Box, SceneElement } from './types';
import type { Camera } from './viewport';

/** `start` and `end` are a single selected line's two ends. */
export type Handle = 'move' | 'rotate' | ResizeHandle | 'start' | 'end';

/** Space between the selected content and the frame drawn around it, in screen px. */
export const FRAME_PAD = 8;
/** How far the rotate handle floats above the frame, in screen px. */
export const ROTATE_OFFSET = 30;
/** Hit radius around each handle, in screen px: finger-sized, or smaller for a mouse. */
export const HANDLE_REACH = 22;
export const HANDLE_REACH_FINE = 10;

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

/** The upright box round some things, hugging ink rather than its generous bounds. */
export function tightBounds(elements: readonly SceneElement[]): Bounds | null {
  const f = frameFor(elements);
  if (!f) return null;
  const cs = boxCorners(f);
  return {
    minX: Math.min(...cs.map((c) => c[0])),
    minY: Math.min(...cs.map((c) => c[1])),
    maxX: Math.max(...cs.map((c) => c[0])),
    maxY: Math.max(...cs.map((c) => c[1])),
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
  const at = (h: ResizeHandle): [number, number] => {
    const p = handlePoint(box, h);
    return [p.x, p.y];
  };
  const handles = {} as Record<ResizeHandle, [number, number]>;
  for (const h of [...CORNERS, ...SIDES]) handles[h] = at(h);
  return { box, corners, rotate, topMid, handles };
}

/**
 * Which part of the selection frame is under a screen point, if any. `sides` adds the
 * handles in the middle of each side (for things that stretch); `reach` is how close
 * counts, smaller for a mouse than for a finger.
 */
export function handleAt(
  frame: Box,
  cam: Camera,
  sx: number,
  sy: number,
  opts: { sides?: boolean | 'ew'; reach?: number; rotate?: boolean; shortSides?: boolean } = {},
): Handle | null {
  const reach = opts.reach ?? HANDLE_REACH;
  const f = frameOnScreen(frame, cam);
  const near = ([x, y]: [number, number]) => Math.hypot(sx - x, sy - y) <= reach;
  if (opts.rotate !== false && near(f.rotate)) return 'rotate';
  for (const h of CORNERS) if (near(f.handles[h])) return h;
  // Side handles only where the frame is long enough for them not to crowd the corners.
  if (opts.sides) {
    for (const h of SIDES) {
      if (opts.sides === 'ew' && (h === 'n' || h === 's')) continue;
      const along = h === 'n' || h === 's' ? f.box.w : f.box.h;
      // Several things allow shorter sides: a row of one-line text boxes still gets its handles.
      if (along > reach * (opts.shortSides ? 2 : 3) && near(f.handles[h])) return h;
    }
  }
  const local = toLocal(f.box, sx, sy);
  if (Math.abs(local.x) <= f.box.w / 2 && Math.abs(local.y) <= f.box.h / 2) return 'move';
  return null;
}

/** The resize cursor for a handle on a frame turned by `rotation`. */
export function resizeCursor(h: ResizeHandle, rotation: number): string {
  const base: Record<ResizeHandle, number> = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };
  const deg = (((base[h] + (rotation * 180) / Math.PI) % 180) + 180) % 180;
  const names = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
  return names[Math.round(deg / 45) % 4];
}

/** Rotation snaps to the nearest 45° when it is within a few degrees of it. */
export function snapAngle(angle: number): number {
  const step = Math.PI / 4;
  const nearest = Math.round(angle / step) * step;
  return Math.abs(angle - nearest) < (4 * Math.PI) / 180 ? nearest : angle;
}

/** With Shift held: angles go in steps of 15°. */
export function stepAngle(angle: number): number {
  const step = Math.PI / 12;
  return Math.round(angle / step) * step;
}
