/**
 * Drawing class-mode pages: the desk around them, each sheet with its shadow, and the
 * school paper printed on it (ruled lines, grid or dots, the margin, the header lines,
 * Cornell guides and the page number). Drawn in world space by the caller's transform,
 * with line widths divided by the zoom so they stay one crisp pixel.
 */

import { intersects } from '../geometry';
import { MM, PAGE_GRID_MM, ghostRect, pageGuides, pageIndexAt, pageRect, type PageSetup } from '../pageSetup';
import { TEXT_FONTS } from '../text';
import type { Bounds, Paper } from '../types';

export interface PagesPaint {
  zoom: number;
  /** Device pixels per world unit, for shadows (which ignore the transform). */
  scale: number;
  view: Bounds;
  paper: Paper;
  setup: PageSetup;
  count: number;
  /** 0 to 1 while switching between canvas and pages; 1 when settled. */
  amount: number;
  dark: boolean;
  /** Show the "Add page" place below the last page. */
  ghost: boolean;
  /** The note's title, for headers that fill themselves. */
  title?: string;
  /** Pages whose header line has been written on by hand: their own text stays out of the way. */
  headerInk?: Set<number>;
}

const SANS = TEXT_FONTS.sans.family;

export function drawPages(ctx: CanvasRenderingContext2D, o: PagesPaint): void {
  const { setup, view, zoom, amount, dark } = o;
  const px = 1 / zoom;
  const first = Math.max(0, pageIndexAt(setup, view.minX, view.minY));
  const last = Math.min(o.count - 1, pageIndexAt(setup, view.maxX, view.maxY));

  for (let i = first; i <= last; i++) {
    const r = pageRect(setup, i);
    if (!intersects(r, view)) continue;
    const w = r.maxX - r.minX;
    const h = r.maxY - r.minY;

    // The sheet, lifted off the desk by a soft shadow.
    ctx.save();
    ctx.globalAlpha = amount;
    ctx.shadowColor = dark ? 'rgba(0, 0, 0, 0.6)' : 'rgba(25, 30, 50, 0.16)';
    ctx.shadowBlur = Math.max(2, Math.min(40, 14 * o.scale));
    ctx.shadowOffsetY = Math.max(1, Math.min(8, 3 * o.scale));
    ctx.fillStyle = o.paper.color;
    ctx.fillRect(r.minX, r.minY, w, h);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(r.minX, r.minY, w, h);
    ctx.clip();
    ctx.translate(r.minX, r.minY);
    ctx.globalAlpha = amount;
    printPage(ctx, o, i, px);
    ctx.restore();
  }

  if (o.ghost && amount >= 1 && last === o.count - 1) {
    const g = ghostRect(setup, o.count);
    if (intersects(g, view)) drawGhost(ctx, g, dark, px, zoom);
  }
}

/** The paper's printing on one page, from its top-left corner. */
function printPage(ctx: CanvasRenderingContext2D, o: PagesPaint, index: number, px: number): void {
  const g = pageGuides(o.setup);
  const tint = o.dark ? '255, 255, 255' : '50, 55, 70';
  const zoom = o.zoom;

  // Lines too close together on screen only make a grey haze: thin them out.
  const thin = (step: number, minPx: number) => {
    let k = 1;
    while (step * k * zoom < minPx) k *= 2;
    return step * k;
  };

  const pattern = o.paper.pattern;
  if (pattern === 'ruled') {
    const step = thin(g.step, 5);
    ctx.beginPath();
    for (let y = g.top; y <= g.bottom + 0.01; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(g.w, y);
    }
    ctx.lineWidth = px;
    ctx.strokeStyle = `rgba(${tint}, ${o.dark ? 0.16 : 0.2})`;
    ctx.stroke();
  } else if (pattern === 'grid') {
    const step = thin(PAGE_GRID_MM * MM, 5);
    ctx.beginPath();
    const x0 = (g.w % step) / 2;
    for (let y = g.top; y <= g.bottom + 0.01; y += step) {
      ctx.moveTo(x0, y);
      ctx.lineTo(g.w - x0, y);
    }
    for (let x = x0; x <= g.w - x0 + 0.01; x += step) {
      ctx.moveTo(x, g.top);
      ctx.lineTo(x, g.top + Math.floor((g.bottom - g.top) / step) * step);
    }
    ctx.lineWidth = px;
    ctx.strokeStyle = `rgba(${tint}, ${o.dark ? 0.13 : 0.14})`;
    ctx.stroke();
  } else if (pattern === 'dots') {
    const step = thin(PAGE_GRID_MM * MM, 7);
    const r = Math.max(0.7, Math.min(1.5, 1.1 * zoom)) * px;
    const x0 = (g.w % step) / 2;
    ctx.beginPath();
    for (let y = g.top; y <= g.bottom + 0.01; y += step) {
      for (let x = x0; x <= g.w - x0 + 0.01; x += step) {
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
    }
    ctx.fillStyle = `rgba(${tint}, ${o.dark ? 0.24 : 0.26})`;
    ctx.fill();
  }

  // The margin, in the red of a school exercise book.
  if (g.marginX !== null) {
    ctx.beginPath();
    ctx.moveTo(g.marginX, 0);
    ctx.lineTo(g.marginX, g.h);
    ctx.lineWidth = 1.2 * px;
    ctx.strokeStyle = o.dark ? 'rgba(255, 120, 120, 0.38)' : 'rgba(214, 72, 72, 0.5)';
    ctx.stroke();
  }

  const label = (text: string, x: number, y: number, size: number, align: CanvasTextAlign = 'left') => {
    // Text smaller than a few pixels on screen is left out.
    if (size * zoom < 5) return 0;
    ctx.font = `550 ${size}px ${SANS}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = `rgba(${tint}, ${o.dark ? 0.42 : 0.45})`;
    ctx.fillText(text, x, y);
    return ctx.measureText(text).width;
  };
  const rule = (x1: number, x2: number, y: number, alpha: number) => {
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.lineWidth = px;
    ctx.strokeStyle = `rgba(${tint}, ${alpha})`;
    ctx.stroke();
  };

  // Topic and date, written on two lines across the top.
  if (g.headerY !== null) {
    const size = 3.3 * MM;
    const left = 12 * MM;
    const dateX = g.w * 0.64;
    const topicW = label('Topic', left, g.headerY - 1.6 * MM, size);
    rule(left + topicW + 2 * MM, dateX - 6 * MM, g.headerY, o.dark ? 0.3 : 0.32);
    const dateW = label('Date', dateX, g.headerY - 1.6 * MM, size);
    rule(dateX + dateW + 2 * MM, g.w - 12 * MM, g.headerY, o.dark ? 0.3 : 0.32);
    // Filled in: the title and the day the page was started, unless written by hand.
    if (o.setup.autoHeader !== false && !o.headerInk?.has(index)) {
      const h = o.setup.headers?.[index];
      const topic = h?.topic ?? o.title ?? '';
      const date = h?.date ?? '';
      const lineY = g.headerY;
      const fill = (text: string, x1: number, x2: number) => {
        if (!text || 4.2 * MM * zoom < 5) return;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x1, lineY - 8 * MM, x2 - x1, 9 * MM);
        ctx.clip();
        ctx.font = `500 ${4.2 * MM}px ${SANS}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = `rgba(${tint}, ${o.dark ? 0.78 : 0.72})`;
        ctx.fillText(text, x1 + 1.5 * MM, lineY - 1.4 * MM);
        ctx.restore();
      };
      fill(topic, left + topicW + 2 * MM, dateX - 6 * MM);
      fill(date, dateX + dateW + 2 * MM, g.w - 12 * MM);
    }
  }

  // Cornell: cues on the left, notes on the right, a summary across the foot.
  if (g.cueX !== null && g.summaryY !== null) {
    const strong = o.dark ? 0.32 : 0.36;
    ctx.beginPath();
    ctx.moveTo(g.cueX, g.top - 4 * MM);
    ctx.lineTo(g.cueX, g.summaryY);
    ctx.lineWidth = 1.4 * px;
    ctx.strokeStyle = `rgba(${tint}, ${strong})`;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g.summaryY);
    ctx.lineTo(g.w, g.summaryY);
    ctx.stroke();
    const size = 3 * MM;
    label('Cues', 6 * MM, g.top - 1.5 * MM, size);
    label('Notes', g.cueX + 5 * MM, g.top - 1.5 * MM, size);
    label('Summary', 6 * MM, g.summaryY + 6 * MM, size);
  }

  if (g.numberY !== null) label(String(index + 1), g.w / 2, g.numberY, 3.2 * MM, 'center');
}

function drawGhost(ctx: CanvasRenderingContext2D, g: Bounds, dark: boolean, px: number, zoom: number): void {
  const tint = dark ? '255, 255, 255' : '50, 55, 70';
  const w = g.maxX - g.minX;
  const h = g.maxY - g.minY;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(g.minX, g.minY, w, h, 6 * MM);
  ctx.setLineDash([6 * px, 6 * px]);
  ctx.lineWidth = 1.5 * px;
  ctx.strokeStyle = `rgba(${tint}, 0.28)`;
  ctx.stroke();
  const size = 5 * MM;
  if (size * zoom >= 6) {
    ctx.font = `600 ${size}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = `rgba(${tint}, 0.5)`;
    ctx.fillText('+  Add page', g.minX + w / 2, g.minY + h / 2);
  }
  ctx.restore();
}

/** Blend two #rrggbb colours. */
export function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => {
    const x = (pa >> shift) & 255;
    const y = (pb >> shift) & 255;
    return Math.round(x + (y - x) * t);
  };
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}
