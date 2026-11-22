import { strokePathData } from '../engine/ink/outline';
import { PENS, resolveColor } from '../engine/pens';
import {
  alignX,
  drawnSize,
  layoutText,
  LINE_HEIGHT,
  stickyInk,
  stickyLayout,
  stickyScale,
  styleOf,
  TEXT_FONTS,
  type Measure,
  type TextStyle,
} from '../engine/text';
import { cornerRadius, dashPattern, headsData, isLineKind, outlineData, shaftData } from '../engine/shapeGeometry';
import { shapeFill } from '../engine/render/paint';
import { hasFlag, pieceStyle, type RichLine } from '../engine/richText';
import {
  isDarkColor,
  type Bounds,
  type BoxElement,
  type Paper,
  type SceneElement,
  type ShapeElement,
  type TextAlign,
} from '../engine/types';
import { tableColors } from '../engine/render/paint';
import { frameOf, frameRect, isFrame } from '../engine/frames';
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

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const n = (v: number) => String(+v.toFixed(2));

/** A shape as SVG: the same outline, fill, dashes and line ends the canvas draws. */
function shapeSvg(el: ShapeElement, paperDark: boolean): string {
  const ink = resolveColor(el.color, paperDark);
  const stroke = `stroke="${ink}" stroke-width="${n(el.size)}" stroke-linejoin="round" stroke-linecap="round"`;
  const dash = dashPattern(el.dash, el.size);
  const dashed = dash.length ? ` stroke-dasharray="${dash.map(n).join(' ')}"` : '';
  if (isLineKind(el.kind)) {
    let out = `<path d="${shaftData(el)}" fill="none" ${stroke}${dashed}/>`;
    for (const head of headsData(el)) out += `<path d="${head.d}" fill="${head.fill ? ink : 'none'}" ${stroke}/>`;
    return out;
  }
  const fill = shapeFill(el, paperDark) ?? 'none';
  return `<path d="${outlineData(el)}" fill="${fill}" ${stroke}${dashed}/>`;
}

function textLines(
  lines: string[],
  fontSize: number,
  left: number,
  top: number,
  fill: string,
  style: TextStyle,
  align: TextAlign = 'left',
  width = 0,
): string {
  const lh = fontSize * LINE_HEIGHT;
  const x = alignX(align, left, width);
  const spans = lines
    .map((line, i) => `<tspan x="${n(x)}" y="${n(top + lh * (i + 0.5))}">${esc(line)}</tspan>`)
    .join('');
  const anchor = align === 'center' ? ' text-anchor="middle"' : align === 'right' ? ' text-anchor="end"' : '';
  return (
    `<text font-family="${esc(TEXT_FONTS[style.font].family)}" font-weight="${style.weight}"${anchor} ` +
    `font-size="${n(drawnSize(fontSize, style))}" ` +
    `fill="${fill}" dominant-baseline="central" xml:space="preserve">${spans}</text>`
  );
}

/** Styled lines as SVG: a <tspan> for each piece, at its place, with its weight, slant and lines. */
function richLines(
  lines: RichLine[],
  fontSize: number,
  left: number,
  top: number,
  fill: string,
  base: TextStyle,
  align: TextAlign = 'left',
  width = 0,
): string {
  const lh = fontSize * LINE_HEIGHT;
  let spans = '';
  lines.forEach((line, i) => {
    const start = align === 'center' ? left + (width - line.w) / 2 : align === 'right' ? left + width - line.w : left;
    const y = top + lh * (i + 0.5);
    for (const p of line.pieces) {
      const st = pieceStyle(base, p.flags);
      const deco = [hasFlag(p.flags, 'u') && 'underline', hasFlag(p.flags, 's') && 'line-through']
        .filter(Boolean)
        .join(' ');
      spans +=
        `<tspan x="${n(start + p.x)}" y="${n(y)}"` +
        (st.weight !== base.weight ? ` font-weight="${st.weight}"` : '') +
        (st.italic ? ' font-style="italic"' : '') +
        (deco ? ` text-decoration="${deco}"` : '') +
        `>${esc(p.text)}</tspan>`;
    }
  });
  return (
    `<text font-family="${esc(TEXT_FONTS[base.font].family)}" font-weight="${base.weight}" ` +
    `font-size="${n(drawnSize(fontSize, base))}" fill="${fill}" dominant-baseline="central" xml:space="preserve">${spans}</text>`
  );
}

function box(el: BoxElement, src: SvgSource, paperDark: boolean): string {
  const turn = el.rotation ? ` rotate(${n((el.rotation * 180) / Math.PI)})` : '';
  const faded = el.opacity !== undefined && el.opacity < 1 ? ` opacity="${n(Math.max(0, el.opacity))}"` : '';
  const open = `<g transform="translate(${n(el.cx)} ${n(el.cy)})${turn}"${faded}>`;
  const x = -el.w / 2;
  const y = -el.h / 2;
  switch (el.type) {
    case 'shape':
      return `${open}${shapeSvg(el, paperDark)}</g>`;
    case 'text': {
      const { rich } = layoutText(el, src.measure);
      return `${open}${richLines(rich, el.fontSize, x, y, resolveColor(el.color, paperDark), styleOf(el), el.align, el.w)}</g>`;
    }
    case 'sticky': {
      const k = stickyScale(el);
      let inner = `<rect x="${n(x)}" y="${n(y)}" width="${n(el.w)}" height="${n(el.h)}" rx="${n(3 * k)}" fill="${el.color}" filter="url(#note-shadow)"/>`;
      if (el.text) {
        const style = styleOf(el);
        const fit = stickyLayout(el, src.measure);
        const textH = fit.lines.length * fit.fontSize * LINE_HEIGHT;
        const top = el.valign === 'middle' ? Math.max(-textH / 2, y + fit.pad) : y + fit.pad;
        const clip = `note-${el.id}`;
        inner +=
          `<clipPath id="${esc(clip)}"><rect x="${n(x)}" y="${n(y)}" width="${n(el.w)}" height="${n(el.h)}"/></clipPath>` +
          `<g clip-path="url(#${esc(clip)})">` +
          richLines(
            fit.rich,
            fit.fontSize,
            x + fit.pad,
            top,
            stickyInk(el.color),
            style,
            el.align,
            el.w - fit.pad * 2,
          ) +
          '</g>';
      }
      return `${open}${inner}</g>`;
    }
    case 'image': {
      const href = src.imageHref(el.assetId);
      if (!href) return '';
      const clip = `img-${el.id}`;
      const round = el.round
        ? `<clipPath id="${esc(clip)}"><rect x="${n(x)}" y="${n(y)}" width="${n(el.w)}" height="${n(el.h)}" rx="${n(cornerRadius(el.w, el.h))}"/></clipPath>`
        : '';
      const clipped = el.round ? ` clip-path="url(#${esc(clip)})"` : '';
      const mirror = el.flipX || el.flipY ? ` transform="scale(${el.flipX ? -1 : 1} ${el.flipY ? -1 : 1})"` : '';
      return `${open}${round}<g${clipped}><image x="${n(x)}" y="${n(y)}" width="${n(el.w)}" height="${n(el.h)}" preserveAspectRatio="none" href="${href}"${mirror}/></g></g>`;
    }
    case 'frame':
      // Frames cut what is in them (see below); their edge and name are only for the screen.
      return '';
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
          const color = cell.href ? colors.link : ink;
          const lines = cl.rich
            ? richLines(cl.rich, el.fontSize, x + b.x + L.pad, y + b.y + L.pad, color, cellStyle(el, r, c))
            : textLines(cl.lines, el.fontSize, x + b.x + L.pad, y + b.y + L.pad, color, cellStyle(el, r, c));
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

  const frames = src.elements.filter(isFrame);
  for (const f of frames) {
    const r = frameRect(f);
    out.push(
      `<clipPath id="frame-${esc(f.id)}"><rect x="${n(r.minX)}" y="${n(r.minY)}" width="${n(r.maxX - r.minX)}" height="${n(r.maxY - r.minY)}"/></clipPath>`,
    );
  }
  for (const el of src.elements) {
    const f = frames.length ? frameOf(el, frames) : null;
    if (f) out.push(`<g clip-path="url(#frame-${esc(f.id)})">`);
    if (el.type !== 'stroke') {
      out.push(box(el, src, paperDark));
      if (f) out.push('</g>');
      continue;
    }
    const spec = PENS[el.pen];
    const blend = spec.tints ? ` style="mix-blend-mode:${paperDark ? 'screen' : 'multiply'}"` : '';
    // Pencil grain is a texture and cannot be carried over; it becomes a slightly lighter line.
    const opacity = (spec.grain ? spec.opacity * 0.8 : spec.opacity) * (el.opacity ?? 1);
    const alpha = opacity < 1 ? ` fill-opacity="${n(opacity)}"` : '';
    out.push(`<path d="${strokePathData(el, true)}" fill="${resolveColor(el.color, paperDark)}"${alpha}${blend}/>`);
    if (f) out.push('</g>');
  }
  out.push('</g>', '</svg>');
  return out.filter(Boolean).join('\n');
}
