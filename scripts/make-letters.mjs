// Turns the single-line SVG fonts in src/engine/letters/fonts into compact glyph tables
// for "Write as letters": per character, its advance and its strokes as polylines.
//
//   node scripts/make-letters.mjs
//
// Coordinates are font units with y pointing down and the baseline at 0, so they can be
// scaled straight onto the page. The fonts are SIL OFL (see fonts/OFL.txt).

import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const DIR = resolve('src/engine/letters/fonts');
const FONTS = { print: 'EMSCasualHand.svg', script: 'EMSAllure.svg' };

const decode = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** The fonts use absolute M, L and C; curves are flattened, so a path becomes polylines. */
function parsePath(d) {
  const tokens = d.match(/[MLC]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  const lines = [];
  let line = null;
  let cmd = 'M';
  let cx = 0;
  let cy = 0;
  const num = () => Number(tokens[i++]);
  const push = (x, y) => line.push(Math.round(x), Math.round(-y));
  let i = 0;
  while (i < tokens.length) {
    if (/^[MLC]$/i.test(tokens[i])) cmd = tokens[i++].toUpperCase();
    if (cmd === 'M') {
      cx = num();
      cy = num();
      line = [];
      lines.push(line);
      push(cx, cy);
      cmd = 'L';
    } else if (cmd === 'L') {
      cx = num();
      cy = num();
      push(cx, cy);
    } else if (cmd === 'C') {
      const [x1, y1, x2, y2, x, y] = [num(), num(), num(), num(), num(), num()];
      for (let k = 1; k <= 8; k++) {
        const t = k / 8;
        const u = 1 - t;
        push(
          u * u * u * cx + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x,
          u * u * u * cy + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y,
        );
      }
      cx = x;
      cy = y;
    }
  }
  return lines.filter((l) => l.length >= 2);
}

const out = {};
for (const [name, file] of Object.entries(FONTS)) {
  const svg = await readFile(resolve(DIR, file), 'utf8');
  const glyphs = {};
  for (const m of svg.matchAll(/<glyph([^>]*)\/>/g)) {
    const attrs = m[1];
    const u = attrs.match(/unicode="([^"]*)"/);
    if (!u) continue;
    const ch = decode(u[1]);
    if ([...ch].length !== 1) continue;
    const adv = Math.round(Number(attrs.match(/horiz-adv-x="([^"]*)"/)?.[1] ?? 500));
    const d = attrs.match(/\sd="([^"]*)"/)?.[1];
    glyphs[ch] = [adv, d ? parsePath(d) : []];
  }
  // Measure where short letters really sit, rather than trusting the header: the median
  // top and bottom of letters with no ascender, descender or tail.
  const tops = [];
  const bottoms = [];
  for (const ch of 'acemnorsuvw') {
    const pts = glyphs[ch][1].flat();
    let top = Infinity;
    let bottom = -Infinity;
    for (let i = 1; i < pts.length; i += 2) {
      top = Math.min(top, pts[i]);
      bottom = Math.max(bottom, pts[i]);
    }
    tops.push(top);
    bottoms.push(bottom);
  }
  const median = (v) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)];
  const baseline = median(bottoms);
  const xHeight = baseline - median(tops);
  out[name] = { xHeight, baseline, glyphs };
  console.log(`${name}: ${Object.keys(glyphs).length} glyphs, x-height ${xHeight}, baseline ${baseline}`);
}

await writeFile(resolve('src/engine/letters/glyphs.json'), JSON.stringify(out));
