import { strokePathData } from '../engine/ink/outline';
import { PENS, resolveColor } from '../engine/pens';
import {
  drawnSize,
  fitSticky,
  LINE_HEIGHT,
  STICKY_SIZE,
  styleOf,
  TEXT_FONTS,
  type Measure,
  type TextStyle,
} from '../engine/text';
import {
  isDarkColor,
  type Bounds,
  type BoxElement,
  type Paper,
  type SceneElement,
  type ShapeElement,
} from '../engine/types';
import { tableColors } from '../engine/render/paint';
import { tableFillColor } from '../engine/table/fill';
import { cellRect, cellStyle, layoutTable } from '../engine/table/layout';

export interface SvgSource {
  elements: readonly SceneElement[];
  paper: Paper;
  withPaper: boolean;
  /** The stored picture for an image element as a data: address, if there is one. */
  imageHref(assetId: string): string | null;
  measure: Measure;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const n = (v: number) => String(+v.toFixed(2));

function shapeData(el: ShapeElement): string {
  const hw = el.w / 2;
  const hh = el.h / 2;
  switch (el.kind) {
    case 'rect':
      return `M${n(-hw)} ${n(-hh)}H${n(hw)}V${n(hh)}H${n(-hw)}Z`;
    case 'ellipse': {
      const rx = n(Math.max(hw, 0.01));
      const ry = n(Math.max(hh, 0.01));
      return `M${n(-hw)} 0A${rx} ${ry} 0 1 0 ${n(hw)} 0A${rx} ${ry} 0 1 0 ${n(-hw)} 0Z`;
    }
    case 'triangle':
      return `M${n(-hw)} ${n(hh)}L${n(hw)} ${n(hh)}L${n(-hw + (el.apex ?? 0.5) * el.w)} ${n(-hh)}Z`;
    case 'line':
      return `M${n(-hw)} 0L${n(hw)} 0`;
    case 'arrow': {
      const head = Math.min(el.w * 0.45, Math.max(10, el.size * 4.5));
      const spread = head * 0.55;
      return (
        `M${n(-hw)} 0L${n(hw)} 0` +
        `M${n(hw - head)} ${n(-spread)}L${n(hw)} 0L${n(hw - head)} ${n(spread)}`
      );
    }
  }
}

function textLines(
  lines: string[],
  fontSize: number,
  left: number,
  top: number,
  fill: string,
  style: TextStyle,
): string {
  const lh = fontSize * LINE_HEIGHT;
  const spans = lines
    .map((line, i) => `<tspan x="${n(left)}" y="${n(top + lh * (i + 0.5))}">${esc(line)}</tspan>`)
    .join('');
  return (
    `<text font-family="${esc(TEXT_FONTS[style.font].family)}" font-weight="${style.weight}" ` +
    `font-size="${n(drawnSize(fontSize, style))}" ` +
    `fill="${fill}" dominant-baseline="central" xml:space="preserve">${spans}</text>`
  );
}

function box(el: BoxElement, src: SvgSource, paperDark: boolean): string {
  const turn = el.rotation ? ` rotate(${n((el.rotation * 180) / Math.PI)})` : '';
  const open = `<g transform="translate(${n(el.cx)} ${n(el.cy)})${turn}">`;
  const x = -el.w / 2;
  const y = -el.h / 2;
  switch (el.type) {
    case 'shape':
      return (
        `${open}<path d="${shapeData(el)}" fill="none" stroke="${resolveColor(el.color, paperDark)}" ` +
        `stroke-width="${n(el.size)}" stroke-linejoin="round" stroke-linecap="round"/></g>`
      );
    case 'text':
      return `${open}${textLines(el.text.split('\n'), el.fontSize, x, y, resolveColor(el.color, paperDark), styleOf(el))}</g>`;
    case 'sticky': {
      const k = el.w / STICKY_SIZE;
      let inner = `<rect x="${n(x)}" y="${n(y)}" width="${n(el.w)}" height="${n(el.h)}" rx="${n(3 * k)}" fill="${el.color}" filter="url(#note-shadow)"/>`;
      if (el.text) {
        const style = styleOf(el);
        const fit = fitSticky(el.text, el.w, el.h, src.measure, style);
        inner += textLines(fit.lines, fit.fontSize, x + fit.pad, y + fit.pad, 'rgba(27,27,31,0.9)', style);
      }
      return `${open}${inner}</g>`;
    }
    case 'image': {
      const href = src.imageHref(el.assetId);
      return href
        ? `${open}<image x="${n(x)}" y="${n(y)}" width="${n(el.w)}" height="${n(el.h)}" preserveAspectRatio="none" href="${href}"/></g>`
        : '';
    }
    case 'table': {
      const L = layoutTable(el, src.measure);
      const colors = tableColors(paperDark);
      const ink = resolveColor(el.color, paperDark);
      const line = Math.max(0.6, el.fontSize * 0.05);
      let inner = '';
      const fill = tableFillColor(el.fill, paperDark);
      if (fill) inner += `<rect x="${n(x)}" y="${n(y)}" width="${n(L.width)}" height="${n(L.height)}" fill="${fill}"/>`;
      if (el.header && L.rowY.length > 1) {
        inner += `<rect x="${n(x)}" y="${n(y)}" width="${n(L.width)}" height="${n(L.rowY[1])}" fill="${colors.header}"/>`;
      }
      let grid = `M${n(x)} ${n(y)}h${n(L.width)}v${n(L.height)}h${n(-L.width)}Z`;
      L.cells.forEach((row, r) =>
        row.forEach((cl, c) => {
          if (cl.covered) return;
          const b = cellRect(L, r, c);
          grid += `M${n(x + b.x + b.w)} ${n(y + b.y)}v${n(b.h)}M${n(x + b.x)} ${n(y + b.y + b.h)}h${n(b.w)}`;
          const cell = el.rows[r][c];
          if (!cell?.text) return;
          const lines = textLines(cl.lines, el.fontSize, x + b.x + L.pad, y + b.y + L.pad, cell.href ? colors.link : ink, cellStyle(el, r, c));
          inner += cell.href ? `<a href="${esc(cell.href)}">${lines}</a>` : lines;
        }),
      );
      inner += `<path d="${grid}" fill="none" stroke="${colors.grid}" stroke-width="${n(line)}"/>`;
      inner += `<rect x="${n(x)}" y="${n(y)}" width="${n(L.width)}" height="${n(L.height)}" fill="none" stroke="${colors.edge}" stroke-width="${n(line)}"/>`;
      return `${open}${inner}</g>`;
    }
  }
}

function paperPattern(paper: Paper, dark: boolean): string {
  const tint = dark ? '255,255,255' : '50,55,70';
  switch (paper.pattern) {
    case 'blank':
      return '';
    case 'dots':
      return (
        `<pattern id="paper" width="24" height="24" patternUnits="userSpaceOnUse">` +
        `<circle cx="0" cy="0" r="1.1" fill="rgba(${tint},${dark ? 0.22 : 0.2})"/>` +
        `<circle cx="24" cy="0" r="1.1" fill="rgba(${tint},${dark ? 0.22 : 0.2})"/>` +
        `<circle cx="0" cy="24" r="1.1" fill="rgba(${tint},${dark ? 0.22 : 0.2})"/>` +
        `<circle cx="24" cy="24" r="1.1" fill="rgba(${tint},${dark ? 0.22 : 0.2})"/></pattern>`
      );
    case 'ruled':
      return (
        `<pattern id="paper" width="32" height="32" patternUnits="userSpaceOnUse">` +
        `<path d="M0 0.5H32" stroke="rgba(${tint},${dark ? 0.13 : 0.11})"/></pattern>`
      );
    case 'grid':
      return (
        `<pattern id="paper" width="24" height="24" patternUnits="userSpaceOnUse">` +
        `<path d="M0 0.5H24M0.5 0V24" stroke="rgba(${tint},${dark ? 0.13 : 0.11})"/></pattern>`
      );
  }
}

/** The note as a vector drawing: ink stays sharp at any size and text stays text. */
export function buildSvg(src: SvgSource, bounds: Bounds): string {
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const paperDark = src.withPaper && isDarkColor(src.paper.color);
  const area = `x="${bounds.minX}" y="${bounds.minY}" width="${width}" height="${height}"`;

  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
      `viewBox="${bounds.minX} ${bounds.minY} ${width} ${height}">`,
    '<defs>',
    '<filter id="note-shadow" x="-20%" y="-20%" width="140%" height="150%">' +
      '<feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="rgb(20,22,34)" flood-opacity="0.22"/></filter>',
  ];
  const pattern = src.withPaper ? paperPattern(src.paper, paperDark) : '';
  out.push(pattern, '</defs>');
  // Blending is kept inside the drawing, so a highlighter tints the paper and not the page behind.
  out.push('<g style="isolation:isolate">');
  if (src.withPaper) {
    out.push(`<rect ${area} fill="${src.paper.color}"/>`);
    if (pattern) out.push(`<rect ${area} fill="url(#paper)"/>`);
  }

  for (const el of src.elements) {
    if (el.type !== 'stroke') {
      out.push(box(el, src, paperDark));
      continue;
    }
    const spec = PENS[el.pen];
    const blend = spec.tints ? ` style="mix-blend-mode:${paperDark ? 'screen' : 'multiply'}"` : '';
    // Pencil grain is a texture and cannot be carried over; it becomes a slightly lighter line.
    const opacity = spec.grain ? spec.opacity * 0.8 : spec.opacity;
    const alpha = opacity < 1 ? ` fill-opacity="${n(opacity)}"` : '';
    out.push(
      `<path d="${strokePathData(el, true)}" fill="${resolveColor(el.color, paperDark)}"${alpha}${blend}/>`,
    );
  }
  out.push('</g>', '</svg>');
  return out.filter(Boolean).join('\n');
}
