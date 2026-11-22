/**
 * Small looping pictures for the tutorial, drawn with the app's own ink (the same outline
 * the canvas uses), so they look like real Glassnote writing. CSS animates them; with
 * reduced motion or light effects they hold still on a frame that still explains.
 */

import type { ReactNode } from 'react';
import { strokePathData } from '@/engine/ink/outline';
import { typesetWord, type LetterStyle } from '@/engine/letters/typeset';
import type { PenKind } from '@/engine/types';
import type { Art } from '@/features/tutorial/cards';

const W = 240;
const H = 140;

/** A word as ink outlines; `wobble` makes it look written by hand. */
function word(
  text: string,
  x: number,
  baseline: number,
  xHeight: number,
  style: LetterStyle = 'script',
  wobble = 0,
  pen: PenKind = 'fountain',
): string[] {
  let seed = text.length * 7 + Math.round(x);
  const rnd = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280 - 0.5;
  };
  return typesetWord(text, { x, baseline, xHeight, style, pen, color: 'ink', size: 2.2 }).map((s) => {
    const points = s.points.map((v, i) => (i % 3 === 2 ? 0.35 + (i % 9) * 0.03 : v + rnd() * wobble));
    return strokePathData({ pen, size: 2.2, points }, true);
  });
}

/** A freehand line through points, as ink. */
function line(pts: [number, number][], size = 2.4, pen: PenKind = 'fountain'): string {
  const points: number[] = [];
  pts.forEach(([x, y], i) => {
    const next = pts[i + 1];
    points.push(x, y, 0.5);
    if (next) for (let k = 1; k < 6; k++) points.push(x + ((next[0] - x) * k) / 6, y + ((next[1] - y) * k) / 6, 0.5);
  });
  return strokePathData({ pen, size, points }, true);
}

const Ink = ({ d, className }: { d: string[]; className?: string }) => (
  <g className={className}>
    {d.map((p, i) => (
      <path key={i} d={p} className="tut-ink" />
    ))}
  </g>
);

/** A fingertip: a soft circle. */
const Finger = ({ cx, cy, className }: { cx: number; cy: number; className?: string }) => (
  <circle className={`tut-finger ${className ?? ''}`} cx={cx} cy={cy} r={9} />
);

/** A pen, its tip at (x, y). */
const Pen = ({ x, y, className }: { x: number; y: number; className?: string }) => (
  // The outer group moves (animated); the inner one places the pen, so they never clash.
  <g className={`tut-pen ${className ?? ''}`}>
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 0 L5 -9 L30 -34 L36 -28 L11 -3 Z" />
      <path d="M0 0 L5 -9 L11 -3 Z" className="tut-pen__tip" />
    </g>
  </g>
);

/** The clip that makes ink write itself, for one card's picture (only one is shown at a time). */
const reveal = (art: Art) => `url(#tut-reveal-${art})`;

function Frame({ children, art }: { children: ReactNode; art: Art }) {
  const id = art;
  return (
    <svg className={`tut-art tut-art--${art}`} viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true">
      <defs>
        <pattern id={`tut-dots-${id}`} width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="6" cy="6" r="0.9" className="tut-dot" />
        </pattern>
        <clipPath id={`tut-reveal-${id}`}>
          <rect className="tut-reveal" x="0" y="0" width={W} height={H} />
        </clipPath>
      </defs>
      <rect className="tut-paper" x="1" y="1" width={W - 2} height={H - 2} rx="14" />
      <rect x="1" y="1" width={W - 2} height={H - 2} rx="14" fill={`url(#tut-dots-${id})`} />
      {children}
    </svg>
  );
}

// ── The pictures ─────────────────────────────────────────────────────────────

const HELLO = word('hello', 58, 86, 22, 'script', 0.4);
const HELLO_WOBBLY = word('hello', 58, 92, 26, 'script', 2.6);
const HELLO_PRINT = word('hello', 64, 88, 24, 'print');
const NOTE = word('note', 78, 80, 20, 'script', 0.5);

function Write() {
  return (
    <Frame art="write">
      <g className="tut-writes" clipPath={reveal('write')}>
        <Ink d={HELLO} />
      </g>
      <Pen x={58} y={86} className="tut-pen--writes" />
    </Frame>
  );
}

function Move() {
  return (
    <Frame art="move">
      <g className="tut-zooms">
        <Ink d={NOTE} />
        <rect x="70" y="96" width="100" height="8" rx="4" className="tut-soft" />
      </g>
      <Finger cx={92} cy={110} className="tut-finger--left" />
      <Finger cx={148} cy={110} className="tut-finger--right" />
    </Frame>
  );
}

function Undo() {
  return (
    <Frame art="undo">
      <Ink d={NOTE} className="tut-undoes" />
      <g className="tut-taps">
        <Finger cx={100} cy={112} />
        <Finger cx={140} cy={112} />
      </g>
      <g className="tut-swipes-right">
        <Finger cx={88} cy={112} />
        <Finger cx={120} cy={112} />
        <Finger cx={152} cy={112} />
      </g>
    </Frame>
  );
}

function PenMode() {
  return (
    <Frame art="pen-mode">
      <g className="tut-pans">
        <path
          d={line([
            [40, 60],
            [80, 48],
            [120, 62],
            [160, 50],
          ])}
          className="tut-ink"
        />
        <path
          d={line([
            [46, 84],
            [90, 80],
            [138, 88],
          ])}
          className="tut-ink tut-ink--soft"
        />
      </g>
      <Finger cx={176} cy={104} className="tut-finger--drags" />
      <g className="tut-hand-badge">
        <rect x="18" y="104" width="26" height="26" rx="13" className="tut-badge" />
        <path
          d="M27 121v-7.5a1.3 1.3 0 0 1 2.6 0V118M29.6 117v-5a1.3 1.3 0 0 1 2.6 0v5M32.2 117.4v-3a1.3 1.3 0 0 1 2.6 0v4.4c0 2.6-1.8 4.6-4.4 4.6-1.8 0-2.9-.8-3.9-2.3"
          className="tut-badge__icon"
        />
      </g>
    </Frame>
  );
}

function Shapes() {
  const wobblyCircle: [number, number][] = Array.from({ length: 19 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2;
    const r = 26 + Math.sin(i * 2.3) * 3;
    return [80 + Math.cos(a) * r, 66 + Math.sin(a) * r];
  });
  const neatCircle: [number, number][] = Array.from({ length: 37 }, (_, i) => {
    const a = (i / 36) * Math.PI * 2;
    return [80 + Math.cos(a) * 26, 66 + Math.sin(a) * 26];
  });
  return (
    <Frame art="shapes">
      <path d={line(wobblyCircle)} className="tut-ink tut-before" />
      <path d={line(neatCircle)} className="tut-ink tut-after" />
      <g transform="rotate(-12 170 70)">
        <rect x="128" y="74" width="92" height="22" rx="5" className="tut-ruler" />
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M${136 + i * 10} 74v${i % 2 ? 5 : 8}`} className="tut-ruler__tick" />
        ))}
        <g clipPath={reveal('shapes')} className="tut-writes">
          <path
            d={line([
              [130, 70],
              [216, 70],
            ])}
            className="tut-ink"
          />
        </g>
      </g>
    </Frame>
  );
}

function Select() {
  return (
    <Frame art="select">
      <g className="tut-lifts">
        <Ink d={NOTE} />
        <ellipse cx="118" cy="72" rx="58" ry="28" className="tut-lasso" />
      </g>
    </Frame>
  );
}

function Scribble() {
  const zig: [number, number][] = [];
  for (let i = 0; i <= 10; i++) zig.push([i % 2 ? 182 : 60, 60 + i * 3]);
  return (
    <Frame art="scribble">
      <Ink d={HELLO} className="tut-rubbed" />
      <g className="tut-writes tut-rubbed" clipPath={reveal('scribble')}>
        <path d={line(zig, 2.2, 'pencil')} className="tut-ink tut-ink--scratch" />
      </g>
    </Frame>
  );
}

function Neat() {
  return (
    <Frame art="neat">
      <Ink d={HELLO_WOBBLY} className="tut-before" />
      <Ink d={HELLO} className="tut-after" />
      <path d="M44 87H196" className="tut-baseline" />
    </Frame>
  );
}

function Letters() {
  return (
    <Frame art="letters">
      <Ink d={HELLO_WOBBLY} className="tut-before" />
      <Ink d={HELLO_PRINT} className="tut-after" />
    </Frame>
  );
}

function Text() {
  return (
    <Frame art="text">
      <g className="tut-swipes-up">
        <Finger cx={84} cy={118} />
        <Finger cx={120} cy={118} />
        <Finger cx={156} cy={118} />
      </g>
      <g className="tut-appears">
        <rect x="50" y="36" width="140" height="40" rx="8" className="tut-box" />
        <text x="62" y="62" className="tut-type tut-type--sans">
          Aa
        </text>
        <text x="104" y="62" className="tut-type tut-type--mono">
          Aa
        </text>
        <text x="146" y="63" className="tut-type tut-type--hand">
          Aa
        </text>
        <rect x="178" y="46" width="1.6" height="20" className="tut-caret" />
      </g>
    </Frame>
  );
}

function Tables() {
  const rows = [0, 1, 2, 3];
  return (
    <Frame art="tables">
      <g className="tut-table">
        <rect x="40" y="26" width="160" height="22" className="tut-table__head" />
        {rows.map((r) => (
          <path
            key={r}
            d={`M40 ${26 + r * 22}H200`}
            className="tut-table__line"
            style={{ animationDelay: `${r * 0.2}s` }}
          />
        ))}
        <path d="M40 114H200M40 26V114M200 26V114M100 26V114M150 26V114" className="tut-table__line" />
        <rect x="101" y="71" width="48" height="20" className="tut-cell" />
        <text x="50" y="41" className="tut-type tut-type--small tut-type--bold">
          Task
        </text>
        <text x="108" y="41" className="tut-type tut-type--small tut-type--bold">
          Owner
        </text>
        <text x="158" y="41" className="tut-type tut-type--small tut-type--bold">
          Done
        </text>
        <text x="50" y="63" className="tut-type tut-type--small">
          Plan
        </text>
        <text x="108" y="63" className="tut-type tut-type--small">
          Dhruv
        </text>
        <text x="164" y="63" className="tut-type tut-type--small">
          ☑
        </text>
        <text x="108" y="85" className="tut-type tut-type--small tut-typing">
          Ana
        </text>
      </g>
    </Frame>
  );
}

function Pages() {
  const rules = [44, 54, 64, 74, 84, 94, 104];
  return (
    <Frame art="pages">
      <g className="tut-before">
        <Ink d={NOTE} />
      </g>
      <g className="tut-after">
        {[0, 1].map((k) => (
          <g key={k} transform={`translate(${44 + k * 84} 18)`}>
            <rect width="72" height="102" rx="3" className="tut-page" />
            <path d="M14 0V102" className="tut-page__margin" />
            {rules.map((y) => (
              <path key={y} d={`M0 ${y - 18}H72`} className="tut-page__rule" />
            ))}
          </g>
        ))}
        <g transform="translate(18 -2) scale(0.42)">
          <Ink d={NOTE} />
        </g>
      </g>
    </Frame>
  );
}

function Focus() {
  return (
    <Frame art="focus">
      <Ink d={NOTE} />
      <g className="tut-hides">
        <rect x="66" y="10" width="108" height="16" rx="6" className="tut-bar" />
        <rect x="16" y="10" width="34" height="16" rx="8" className="tut-bar" />
        <rect x="16" y="114" width="58" height="16" rx="8" className="tut-bar" />
      </g>
      <g className="tut-swipes-down">
        <Finger cx={88} cy={30} />
        <Finger cx={120} cy={30} />
        <Finger cx={152} cy={30} />
      </g>
    </Frame>
  );
}

const ARTS: Record<Art, () => ReactNode> = {
  write: Write,
  move: Move,
  undo: Undo,
  'pen-mode': PenMode,
  shapes: Shapes,
  select: Select,
  scribble: Scribble,
  neat: Neat,
  letters: Letters,
  text: Text,
  tables: Tables,
  pages: Pages,
  focus: Focus,
};

export function Illustration({ art }: { art: Art }) {
  const Picture = ARTS[art];
  return <Picture />;
}

export const ILLUSTRATED = Object.keys(ARTS) as Art[];
