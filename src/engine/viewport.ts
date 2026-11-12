import type { Bounds } from './types';

/** x/y are the world coordinates shown at the screen's top-left corner. */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function screenToWorld(c: Camera, sx: number, sy: number) {
  return { x: c.x + sx / c.zoom, y: c.y + sy / c.zoom };
}

export function worldToScreen(c: Camera, wx: number, wy: number) {
  return { x: (wx - c.x) * c.zoom, y: (wy - c.y) * c.zoom };
}

/** Move the content by a screen-space delta (content follows the fingers). */
export function panBy(c: Camera, dx: number, dy: number): Camera {
  return { x: c.x - dx / c.zoom, y: c.y - dy / c.zoom, zoom: c.zoom };
}

/** Zoom by `factor`, keeping the world point under screen point (sx, sy) fixed. */
export function zoomAt(c: Camera, sx: number, sy: number, factor: number): Camera {
  const zoom = clamp(c.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  const w = screenToWorld(c, sx, sy);
  return { x: w.x - sx / zoom, y: w.y - sy / zoom, zoom };
}

export function visibleBounds(c: Camera, width: number, height: number): Bounds {
  return {
    minX: c.x,
    minY: c.y,
    maxX: c.x + width / c.zoom,
    maxY: c.y + height / c.zoom,
  };
}

/** Camera that centres `b` in the screen with `padding` px around it. */
export function fitBounds(
  b: Bounds,
  width: number,
  height: number,
  padding = 48,
  maxZoom = 2,
): Camera {
  const bw = Math.max(1, b.maxX - b.minX);
  const bh = Math.max(1, b.maxY - b.minY);
  const availW = Math.max(1, width - padding * 2);
  const availH = Math.max(1, height - padding * 2);
  const zoom = clamp(Math.min(availW / bw, availH / bh), MIN_ZOOM, maxZoom);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return { x: cx - width / 2 / zoom, y: cy - height / 2 / zoom, zoom };
}

/** Interpolate between cameras around the screen centre; zoom moves geometrically. */
export function lerpCamera(a: Camera, b: Camera, t: number, width: number, height: number): Camera {
  const zoom = a.zoom * Math.pow(b.zoom / a.zoom, t);
  const acx = a.x + width / 2 / a.zoom;
  const acy = a.y + height / 2 / a.zoom;
  const bcx = b.x + width / 2 / b.zoom;
  const bcy = b.y + height / 2 / b.zoom;
  const cx = acx + (bcx - acx) * t;
  const cy = acy + (bcy - acy) * t;
  return { x: cx - width / 2 / zoom, y: cy - height / 2 / zoom, zoom };
}
