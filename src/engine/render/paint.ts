import { PENS, resolveColor } from '../pens';
import {
  canvasMeasure,
  fontFor,
  layoutText,
  LINE_HEIGHT,
  stickyInk,
  stickyLayout,
  stickyScale,
  styleOf,
  type TextStyle,
} from '../text';
import {
  cornerRadius,
  dashPattern,
  headsData,
  isLineKind,
  outlineData,
  shaftData,
  SOFT_FILL,
  withAlpha,
} from '../shapeGeometry';
import { isDarkColor, type TextAlign } from '../types';
import { hasFlag, pieceStyle, type RichLine } from '../richText';
import { stackLines, TONE_FILL, type BlockLayout } from '../blocks';
import { drawnSize } from '../text';
import type {
  BoxElement,
  FrameElement,
  ImageElement,
  ShapeElement,
  StickyElement,
  StrokeElement,
  TableElement,
  TextElement,
} from '../types';
import { tableFillColor } from '../table/fill';
import { cellRect, cellStyle, layoutTable } from '../table/layout';

const GRAIN_TILE = 128;
const tiles = new Map<string, HTMLCanvasElement>();
const patterns = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasPattern>>();

/** A tile of the given colour with uneven opacity, like graphite catching on paper tooth. */
function grainTile(color: string): HTMLCanvasElement {
  let tile = tiles.get(color);
  if (tile) return tile;

  tile = document.createElement('canvas');
  tile.width = GRAIN_TILE;
  tile.height = GRAIN_TILE;
  const ctx = tile.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, GRAIN_TILE, GRAIN_TILE);

  const img = ctx.getImageData(0, 0, GRAIN_TILE, GRAIN_TILE);
  // Fixed seed: the same paper tooth every time, so pencil never shimmers between redraws.
  let seed = 0x2f6e2b1;
  for (let i = 3; i < img.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const r = seed / 0xffffffff;
    img.data[i] = r < 0.14 ? 70 : 150 + Math.round(r * 105);
  }
  ctx.putImageData(img, 0, 0);
  tiles.set(color, tile);
  return tile;
}

function grainPattern(ctx: CanvasRenderingContext2D, color: string): CanvasPattern | string {
  let byColor = patterns.get(ctx);
  if (!byColor) {
    byColor = new Map();
    patterns.set(ctx, byColor);
  }
  let pattern = byColor.get(color);
  if (!pattern) {
    const created = ctx.createPattern(grainTile(color), 'repeat');
    if (!created) return color;
    // Two texels per world unit keeps the grain fine at normal zoom.
    created.setTransform(new DOMMatrix().scale(0.5));
    byColor.set(color, created);
    pattern = created;
  }
  return pattern;
}

/**
 * Fill a stroke's outline the way its pen lays down ink. Used by the canvas and by previews.
 *
 * Highlighter is blended rather than painted over: on light paper it multiplies (ink
 * underneath stays dark), on dark paper it screens (white ink stays white). So it never
 * covers writing, and it still shows on top of images.
 */
export function paintStroke(
  ctx: CanvasRenderingContext2D,
  el: Pick<StrokeElement, 'pen' | 'color' | 'opacity'>,
  path: Path2D,
  paperDark: boolean,
  blend = true,
): void {
  const spec = PENS[el.pen];
  const color = resolveColor(el.color, paperDark);
  ctx.globalAlpha = spec.opacity * (el.opacity ?? 1);
  if (spec.tints && blend) ctx.globalCompositeOperation = paperDark ? 'screen' : 'multiply';
  ctx.fillStyle = spec.grain ? grainPattern(ctx, color) : color;
  ctx.fill(path);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

export interface PaintEnv {
  paperDark: boolean;
  /** The decoded picture for an image element, or null while it is still loading. */
  image(assetId: string): CanvasImageSource | null;
  /** The element being typed into; its text is shown by the editor, not the canvas. */
  editingId: string | null;
  /** In a table, the cell being typed into. */
  editingCell?: [number, number] | null;
  /** Class mode: how far the pages have appeared (0 to 1), and how many there are. */
  pagesAmount?: number;
  pageCount?: number;
  /** Show the "Add page" place below the last page (not in exports). */
  pageGhost?: boolean;
  /** The note's title, which page headers show as their topic. */
  noteTitle?: string;
  /** On screen (not in exports): frames show their edges and names. */
  frameChrome?: boolean;
}

/** Colours for a table on light or dark paper. */
export function tableColors(paperDark: boolean) {
  return paperDark
    ? {
        grid: 'rgba(255, 255, 255, 0.2)',
        edge: 'rgba(255, 255, 255, 0.3)',
        header: 'rgba(255, 255, 255, 0.07)',
        link: '#8db4ff',
      }
    : {
        grid: 'rgba(20, 22, 34, 0.18)',
        edge: 'rgba(20, 22, 34, 0.3)',
        header: 'rgba(20, 22, 34, 0.05)',
        link: '#2557d6',
      };
}

function paintTable(ctx: CanvasRenderingContext2D, el: TableElement, env: PaintEnv): void {
  const L = layoutTable(el, canvasMeasure);
  const colors = tableColors(env.paperDark);
  const ink = resolveColor(el.color, env.paperDark);
  const x0 = -el.w / 2;
  const y0 = -el.h / 2;
  const line = Math.max(0.6, el.fontSize * 0.05);
  const lineH = el.fontSize * LINE_HEIGHT;

  const fill = tableFillColor(el.fill, env.paperDark);
  if (fill) {
    // A soft shadow lifts the card off the paper. Shadows are in device pixels, so it is
    // sized from the current scale; it is set only while the fill is drawn.
    const m = ctx.getTransform();
    const k = Math.hypot(m.a, m.b);
    ctx.save();
    ctx.shadowColor = env.paperDark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(30, 36, 60, 0.12)';
    ctx.shadowBlur = el.fontSize * 0.9 * k;
    ctx.shadowOffsetY = el.fontSize * 0.18 * k;
    ctx.fillStyle = fill;
    ctx.fillRect(x0, y0, L.width, L.height);
    ctx.restore();
  }

  if (el.header && L.rowY.length > 1) {
    ctx.fillStyle = colors.header;
    ctx.fillRect(x0, y0, L.width, L.rowY[1]);
  }

  // The grid: every cell's own edges, so merged cells have no line through them.
  ctx.beginPath();
  ctx.rect(x0, y0, L.width, L.height);
  L.cells.forEach((row, r) =>
    row.forEach((cl, c) => {
      if (cl.covered) return;
      const b = cellRect(L, r, c);
      ctx.moveTo(x0 + b.x + b.w, y0 + b.y);
      ctx.lineTo(x0 + b.x + b.w, y0 + b.y + b.h);
      ctx.moveTo(x0 + b.x, y0 + b.y + b.h);
      ctx.lineTo(x0 + b.x + b.w, y0 + b.y + b.h);
    }),
  );
  ctx.lineWidth = line;
  ctx.strokeStyle = colors.grid;
  ctx.stroke();
  // A firmer outer edge, so the card stands off the paper.
  ctx.strokeStyle = colors.edge;
  ctx.strokeRect(x0, y0, L.width, L.height);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  L.cells.forEach((row, r) =>
    row.forEach((cl, c) => {
      if (cl.covered) return;
      const cell = el.rows[r][c];
      if (!cell?.text) return;
      const ed = env.editingCell;
      if (env.editingId === el.id && ed && ed[0] === r && ed[1] === c) return;
      const b = cellRect(L, r, c);
      const style = cellStyle(el, r, c);
      ctx.font = fontFor(el.fontSize, style);
      ctx.fillStyle = cell.href ? colors.link : ink;
      if (cl.rich) {
        paintRich(ctx, cl.rich, el.fontSize, x0 + b.x + L.pad, y0 + b.y + L.pad, style);
        return;
      }
      cl.lines.forEach((text, i) => {
        const tx = x0 + b.x + L.pad;
        const ty = y0 + b.y + L.pad + lineH * (i + 0.5);
        ctx.fillText(text, tx, ty);
        if (cell.href && text) {
          const w = ctx.measureText(text).width;
          ctx.fillRect(tx, ty + el.fontSize * 0.5, w, Math.max(0.5, el.fontSize * 0.06));
        }
      });
    }),
  );
}

/** A closed shape's fill colour as drawn, or null for none. */
export function shapeFill(el: ShapeElement, paperDark: boolean): string | null {
  if (!el.fill || isLineKind(el.kind)) return null;
  const color = resolveColor(el.fill, paperDark);
  return el.fillStyle === 'soft' ? withAlpha(color, SOFT_FILL) : color;
}

function paintShape(ctx: CanvasRenderingContext2D, el: ShapeElement, env: PaintEnv): void {
  const ink = resolveColor(el.color, env.paperDark);
  ctx.strokeStyle = ink;
  ctx.lineWidth = el.size;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (isLineKind(el.kind)) {
    ctx.setLineDash(dashPattern(el.dash, el.size));
    ctx.stroke(new Path2D(shaftData(el)));
    ctx.setLineDash([]);
    // Heads are always solid, whatever the line.
    for (const head of headsData(el)) {
      const p = new Path2D(head.d);
      if (head.fill) {
        ctx.fillStyle = ink;
        ctx.fill(p);
      }
      ctx.stroke(p);
    }
    return;
  }
  const path = new Path2D(outlineData(el));
  const fill = shapeFill(el, env.paperDark);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill(path);
  }
  ctx.setLineDash(dashPattern(el.dash, el.size));
  ctx.stroke(path);
  ctx.setLineDash([]);
}

/**
 * Styled lines: each piece in its own weight and slant, with underlines and strike-
 * throughs as thin bars in the text's colour. Lines start where their alignment puts them.
 */
export function paintRich(
  ctx: CanvasRenderingContext2D,
  lines: RichLine[],
  fontSize: number,
  left: number,
  top: number,
  base: TextStyle,
  align: TextAlign = 'left',
  width = 0,
): void {
  paintBlocks(ctx, stackLines(lines, fontSize, width), fontSize, left, top, base, align, false);
}

/**
 * Text laid out with its paragraph formats: callout boxes first, then quote bars, list
 * markers and to-do boxes, then the lines. Everything is in the current fill colour (the
 * text's), except a callout's tint. `dark` says what the text sits on, for that tint.
 */
export function paintBlocks(
  ctx: CanvasRenderingContext2D,
  layout: BlockLayout,
  fontSize: number,
  left: number,
  top: number,
  base: TextStyle,
  align: TextAlign = 'left',
  dark: boolean,
): void {
  const ink = ctx.fillStyle;
  const lineHeight = fontSize * LINE_HEIGHT;
  const drawn = drawnSize(fontSize, base);
  const bar = Math.max(0.5, drawn * 0.065);
  ctx.textBaseline = 'middle';

  for (const c of layout.callouts) {
    ctx.fillStyle = TONE_FILL[c.tone][dark ? 'dark' : 'light'];
    ctx.beginPath();
    ctx.roundRect(left + c.x, top + c.y, c.w, c.h, c.r);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.font = fontFor(fontSize * 0.95, base);
    ctx.fillText(c.icon, left + c.iconX, top + c.iconY);
  }
  ctx.fillStyle = ink;
  for (const b of layout.bars) {
    ctx.beginPath();
    ctx.roundRect(left + b.x, top + b.y, b.w, b.h, b.w / 2);
    ctx.fill();
  }
  for (const m of layout.markers) {
    if (m.kind === 'todo') {
      const s = m.size;
      const x = left + m.x;
      const y = top + m.y - s / 2;
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1, fontSize * 0.075);
      ctx.beginPath();
      ctx.roundRect(x, y, s, s, s * 0.22);
      ctx.stroke();
      if (m.done) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(x + s * 0.24, y + s * 0.52);
        ctx.lineTo(x + s * 0.43, y + s * 0.7);
        ctx.lineTo(x + s * 0.77, y + s * 0.3);
        ctx.stroke();
      }
      continue;
    }
    ctx.font = fontFor(fontSize, base);
    ctx.textAlign = m.kind === 'bullet' ? 'center' : 'left';
    ctx.fillText(m.kind === 'bullet' ? m.glyph : m.text, left + m.x, top + m.y);
  }

  ctx.textAlign = 'left';
  for (const line of layout.lines) {
    const room = line.room;
    const offset = align === 'center' ? (room - line.w) / 2 : align === 'right' ? room - line.w : 0;
    const start = left + line.x + offset;
    const y = top + line.y + lineHeight / 2;
    if (line.faded) ctx.globalAlpha *= 0.5;
    for (const p of line.pieces) {
      ctx.font = fontFor(fontSize, pieceStyle(base, p.flags));
      ctx.fillText(p.text, start + p.x, y);
      if (hasFlag(p.flags, 'u')) ctx.fillRect(start + p.x, y + drawn * 0.42, p.w, bar);
      if (hasFlag(p.flags, 's')) ctx.fillRect(start + p.x, y + drawn * 0.02, p.w, bar);
    }
    if (line.faded) ctx.globalAlpha /= 0.5;
  }
}

function paintText(ctx: CanvasRenderingContext2D, el: TextElement, env: PaintEnv): void {
  if (env.editingId === el.id) return;
  ctx.fillStyle = resolveColor(el.color, env.paperDark);
  const { layout } = layoutText(el, canvasMeasure);
  // Plain lines align within the box as stored, exactly as they always have.
  if (!layout.markers.length && !layout.bars.length && !layout.callouts.length)
    for (const l of layout.lines) l.room = el.w;
  paintBlocks(ctx, layout, el.fontSize, -el.w / 2, -el.h / 2, styleOf(el), el.align, env.paperDark);
}

function paintSticky(ctx: CanvasRenderingContext2D, el: StickyElement, env: PaintEnv): void {
  const k = stickyScale(el);
  // A soft shadow below the note lifts it off the page.
  ctx.shadowColor = 'rgba(20, 22, 34, 0.22)';
  ctx.shadowBlur = 10 * k;
  ctx.shadowOffsetY = 3 * k;
  ctx.fillStyle = el.color;
  ctx.beginPath();
  ctx.roundRect(-el.w / 2, -el.h / 2, el.w, el.h, 3 * k);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  if (env.editingId === el.id || !el.text) return;
  const style = styleOf(el);
  const fit = stickyLayout(el, canvasMeasure);
  const textH = fit.layout.h;
  const top = el.valign === 'middle' ? Math.max(-textH / 2, -el.h / 2 + fit.pad) : -el.h / 2 + fit.pad;
  ctx.save();
  // A set size may write more than the note holds: what does not fit is cut at its edge.
  ctx.beginPath();
  ctx.rect(-el.w / 2, -el.h / 2, el.w, el.h);
  ctx.clip();
  ctx.fillStyle = stickyInk(el.color);
  paintBlocks(ctx, fit.layout, fit.fontSize, -el.w / 2 + fit.pad, top, style, el.align, isDarkColor(el.color));
  ctx.restore();
}

function paintImage(ctx: CanvasRenderingContext2D, el: ImageElement, env: PaintEnv): void {
  const picture = env.image(el.assetId);
  if (el.round) {
    ctx.beginPath();
    ctx.roundRect(-el.w / 2, -el.h / 2, el.w, el.h, cornerRadius(el.w, el.h));
    ctx.clip();
  }
  if (el.flipX || el.flipY) ctx.scale(el.flipX ? -1 : 1, el.flipY ? -1 : 1);
  if (picture) {
    ctx.drawImage(picture, -el.w / 2, -el.h / 2, el.w, el.h);
  } else {
    ctx.fillStyle = env.paperDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(20, 22, 34, 0.06)';
    ctx.fillRect(-el.w / 2, -el.h / 2, el.w, el.h);
  }
}

/** Paint a shape, text box, sticky note or image. The context is in world space. */
export function paintBox(ctx: CanvasRenderingContext2D, el: BoxElement, env: PaintEnv): void {
  ctx.save();
  ctx.translate(el.cx, el.cy);
  if (el.rotation) ctx.rotate(el.rotation);
  if (el.opacity !== undefined && el.opacity < 1) ctx.globalAlpha = Math.max(0, el.opacity);
  switch (el.type) {
    case 'shape':
      paintShape(ctx, el, env);
      break;
    case 'text':
      paintText(ctx, el, env);
      break;
    case 'sticky':
      paintSticky(ctx, el, env);
      break;
    case 'image':
      paintImage(ctx, el, env);
      break;
    case 'table':
      paintTable(ctx, el, env);
      break;
    case 'frame':
      if (env.frameChrome) paintFrameEdge(ctx, el, env);
      break;
  }
  ctx.restore();
}

/** A frame's edge: a thin rounded line, the same width on screen at any zoom. */
function paintFrameEdge(ctx: CanvasRenderingContext2D, el: FrameElement, env: PaintEnv): void {
  const m = ctx.getTransform();
  const px = Math.hypot(m.a, m.b) / (globalThis.devicePixelRatio || 1);
  ctx.beginPath();
  ctx.roundRect(-el.w / 2, -el.h / 2, el.w, el.h, 6 / px);
  ctx.lineWidth = 1.25 / px;
  ctx.strokeStyle = env.paperDark ? 'rgba(244, 244, 246, 0.42)' : 'rgba(27, 27, 31, 0.32)';
  ctx.stroke();
}
