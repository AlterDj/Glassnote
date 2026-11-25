/**
 * The outline of every shape as SVG path data in the shape's own frame (centred on 0,0,
 * unrotated). The canvas draws it through Path2D and the SVG export writes it as is, so
 * both always agree.
 */

import { routeLocal } from './route';
import type { Arrowhead, Dash, ShapeElement } from './types';

const n = (v: number) => String(+v.toFixed(2));

export const isLineKind = (kind: ShapeElement['kind']) => kind === 'line' || kind === 'arrow';

/** How round the corners of a rounded box are: a share of its short side, within reason. */
export function cornerRadius(w: number, h: number): number {
  return Math.min(Math.min(w, h) * 0.18, 28);
}

/** A closed polygon with each corner rounded off by up to `r`. */
export function roundedPolygon(pts: [number, number][], r: number): string {
  if (r <= 0) return `M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`;
  let d = '';
  const count = pts.length;
  for (let i = 0; i < count; i++) {
    const [px, py] = pts[(i + count - 1) % count];
    const [cx, cy] = pts[i];
    const [nx, ny] = pts[(i + 1) % count];
    const inLen = Math.hypot(cx - px, cy - py) || 1;
    const outLen = Math.hypot(nx - cx, ny - cy) || 1;
    const k = Math.min(r, inLen * 0.4, outLen * 0.4);
    const ax = cx + ((px - cx) / inLen) * k;
    const ay = cy + ((py - cy) / inLen) * k;
    const bx = cx + ((nx - cx) / outLen) * k;
    const by = cy + ((ny - cy) / outLen) * k;
    d += `${i === 0 ? 'M' : 'L'}${n(ax)} ${n(ay)}Q${n(cx)} ${n(cy)} ${n(bx)} ${n(by)}`;
  }
  return `${d}Z`;
}

/** The outline of a closed shape: box, diamond, ellipse or triangle. */
export function outlineData(el: Pick<ShapeElement, 'kind' | 'w' | 'h' | 'apex' | 'round'>): string {
  const hw = el.w / 2;
  const hh = el.h / 2;
  const r = el.round ? cornerRadius(el.w, el.h) : 0;
  switch (el.kind) {
    case 'ellipse': {
      const rx = n(Math.max(hw, 0.01));
      const ry = n(Math.max(hh, 0.01));
      return `M${n(-hw)} 0A${rx} ${ry} 0 1 0 ${n(hw)} 0A${rx} ${ry} 0 1 0 ${n(-hw)} 0Z`;
    }
    case 'diamond':
      return roundedPolygon(
        [
          [0, -hh],
          [hw, 0],
          [0, hh],
          [-hw, 0],
        ],
        r * 0.7,
      );
    case 'triangle':
      return roundedPolygon(
        [
          [-hw, hh],
          [hw, hh],
          [-hw + (el.apex ?? 0.5) * el.w, -hh],
        ],
        r * 0.6,
      );
    default:
      return roundedPolygon(
        [
          [-hw, -hh],
          [hw, -hh],
          [hw, hh],
          [-hw, hh],
        ],
        r,
      );
  }
}

/** A line's ends: what is set, or an arrowhead at the end of an arrow. */
export function headsOf(el: Pick<ShapeElement, 'kind' | 'startHead' | 'endHead'>): [Arrowhead, Arrowhead] {
  return [el.startHead ?? 'none', el.endHead ?? (el.kind === 'arrow' ? 'arrow' : 'none')];
}

/** What drawing a line needs: its length, and for an elbow where it is and how it leaves its ends. */
type LineShape = Pick<ShapeElement, 'w'> &
  Partial<Pick<ShapeElement, 'cx' | 'cy' | 'h' | 'rotation' | 'route' | 'start' | 'end'>>;

const elbowOf = (el: LineShape) => routeLocal({ cx: 0, cy: 0, h: 0, rotation: 0, ...el });

/** How round an elbow's bends are, at most. */
const ELBOW_RADIUS = 12;

/** The line or arrow itself, in its own frame: straight, or right-angled with softly rounded bends. */
export function shaftData(el: LineShape): string {
  if (el.route !== 'elbow') return `M${n(-el.w / 2)} 0L${n(el.w / 2)} 0`;
  const p = elbowOf(el);
  let d = `M${n(p[0])} ${n(p[1])}`;
  for (let i = 2; i + 2 < p.length; i += 2) {
    // Round the bend at this point: in along the last run, a curve, out along the next.
    const [px, py, cx, cy, nx, ny] = [p[i - 2], p[i - 1], p[i], p[i + 1], p[i + 2], p[i + 3]];
    const a = Math.hypot(cx - px, cy - py);
    const b = Math.hypot(nx - cx, ny - cy);
    const r = Math.min(ELBOW_RADIUS, a / 2, b / 2);
    const ix = cx - ((cx - px) / (a || 1)) * r;
    const iy = cy - ((cy - py) / (a || 1)) * r;
    const ox = cx + ((nx - cx) / (b || 1)) * r;
    const oy = cy + ((ny - cy) / (b || 1)) * r;
    d += `L${n(ix)} ${n(iy)}Q${n(cx)} ${n(cy)} ${n(ox)} ${n(oy)}`;
  }
  return d + `L${n(p[p.length - 2])} ${n(p[p.length - 1])}`;
}

/** One end of a line: its path, and whether it is filled in as well as outlined. */
export interface HeadShape {
  d: string;
  fill: boolean;
}

function headAt(kind: Arrowhead, tip: number, dir: 1 | -1, length: number, size: number): HeadShape | null {
  const back = tip - dir * length;
  const spread = length * 0.55;
  switch (kind) {
    case 'arrow':
      return { d: `M${n(back)} ${n(-spread)}L${n(tip)} 0L${n(back)} ${n(spread)}`, fill: false };
    case 'triangle':
      return { d: `M${n(tip)} 0L${n(back)} ${n(-spread)}L${n(back)} ${n(spread)}Z`, fill: true };
    case 'dot': {
      const r = Math.max(size * 1.6, length * 0.28);
      const c = tip - dir * r;
      return {
        d: `M${n(c + r)} 0A${n(r)} ${n(r)} 0 1 0 ${n(c - r)} 0A${n(r)} ${n(r)} 0 1 0 ${n(c + r)} 0Z`,
        fill: true,
      };
    }
    case 'bar':
      return { d: `M${n(tip)} ${n(-spread)}L${n(tip)} ${n(spread)}`, fill: false };
    default:
      return null;
  }
}

/** The heads at both ends of a line or arrow. */
export function headsData(el: LineShape & Pick<ShapeElement, 'kind' | 'size' | 'startHead' | 'endHead'>): HeadShape[] {
  const [start, end] = headsOf(el);
  if (el.route === 'elbow') {
    // Each head points along its end's own run.
    const p = elbowOf(el);
    const m = p.length;
    const first = Math.hypot(p[0] - p[2], p[1] - p[3]);
    const last = Math.hypot(p[m - 2] - p[m - 4], p[m - 1] - p[m - 3]);
    const size = Math.max(10, el.size * 4.5);
    return [
      headAlong(start, p[0], p[1], p[0] - p[2], p[1] - p[3], Math.min(first * 0.9, size), el.size),
      headAlong(end, p[m - 2], p[m - 1], p[m - 2] - p[m - 4], p[m - 1] - p[m - 3], Math.min(last * 0.9, size), el.size),
    ].filter((h): h is HeadShape => h !== null);
  }
  const length = Math.min(el.w * 0.45, Math.max(10, el.size * 4.5));
  return [headAt(start, -el.w / 2, -1, length, el.size), headAt(end, el.w / 2, 1, length, el.size)].filter(
    (h): h is HeadShape => h !== null,
  );
}

/** A head at a tip, pointing along (dx, dy): the same shapes as `headAt`, turned that way. */
function headAlong(
  kind: Arrowhead,
  tx: number,
  ty: number,
  dx: number,
  dy: number,
  length: number,
  size: number,
): HeadShape | null {
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  // Across the line, and the point the head's back sits at.
  const px = -uy;
  const py = ux;
  const bx = tx - ux * length;
  const by = ty - uy * length;
  const spread = length * 0.55;
  const at = (x: number, y: number) => `${n(x)} ${n(y)}`;
  switch (kind) {
    case 'arrow':
      return {
        d: `M${at(bx - px * spread, by - py * spread)}L${at(tx, ty)}L${at(bx + px * spread, by + py * spread)}`,
        fill: false,
      };
    case 'triangle':
      return {
        d: `M${at(tx, ty)}L${at(bx - px * spread, by - py * spread)}L${at(bx + px * spread, by + py * spread)}Z`,
        fill: true,
      };
    case 'dot': {
      const r = Math.max(size * 1.6, length * 0.28);
      const cx = tx - ux * r;
      const cy = ty - uy * r;
      const a = at(cx + ux * r, cy + uy * r);
      const b = at(cx - ux * r, cy - uy * r);
      return { d: `M${a}A${n(r)} ${n(r)} 0 1 0 ${b}A${n(r)} ${n(r)} 0 1 0 ${a}Z`, fill: true };
    }
    case 'bar':
      return { d: `M${at(tx - px * spread, ty - py * spread)}L${at(tx + px * spread, ty + py * spread)}`, fill: false };
    default:
      return null;
  }
}

/** The dash pattern for an outline of this width, in the same units. */
export function dashPattern(dash: Dash | undefined, size: number): number[] {
  if (dash === 'dashed') return [size * 4, size * 2.6];
  // Round caps turn tiny dashes into dots.
  if (dash === 'dotted') return [0.001, size * 2.2];
  return [];
}

/** A colour with some of its strength taken away, for soft fills. */
export function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const v = parseInt(m[1], 16);
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${alpha})`;
}

/** How strong a soft fill is. */
export const SOFT_FILL = 0.32;
