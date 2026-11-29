import { frameOf, frameRect, isFrame, LABEL_GAP } from '../frames';
import type { FrameElement } from '../types';
import { TEXT_FONTS } from '../text';
import { boundsOf, intersects, unionBounds } from '../geometry';
import { activePages, deskColor, pageCount, pageIndexAt, pageOf, pageRect, type PageSetup } from '../pageSetup';
import { strokePathData } from '../ink/outline';
import { PENS, resolveColor } from '../pens';
import { frameOnScreen } from '../select';
import { RULER_HALF, rulerDegrees, type Ruler } from '../tools/ruler';
import { isDarkColor, type Bounds, type Box, type Paper, type SceneElement, type StrokeElement } from '../types';
import { visibleBounds, type Camera } from '../viewport';
import { paintBox, paintStroke, type PaintEnv } from './paint';
import { drawPages, mixHex } from './pagesPaint';

const DOT_STEP = 24;
const GRID_STEP = 24;
const RULE_STEP = 32;

/** Eraser outline shown under the finger, in world units. */
export interface Cursor {
  x: number;
  y: number;
  r: number;
}

/** Everything drawn on top of the scene while the user is in the middle of something. */
export interface LiveLayer {
  /** The stroke or shape being drawn. */
  element: SceneElement | null;
  cursor: Cursor | null;
  /** The lasso loop so far, flat [x, y, …] in world units. */
  lasso: number[] | null;
  /** Frame around the current selection; handles are hidden for locked selections. */
  frame: {
    box: Box;
    handles: boolean;
    sides?: boolean | 'ew';
    rotate?: boolean;
    /** A single line: its two ends, as handles, instead of a frame round it (world units). */
    ends?: [number, number][];
  } | null;
  /** Where a connector's end could attach: side points, the one it would take lit (world units). */
  connect?: { x: number; y: number; on: boolean }[] | null;
  /** The rectangle a mouse is dragging out to select, in world units. */
  marquee?: { x0: number; y0: number; x1: number; y1: number } | null;
  /** An outline round what a resting mouse would pick, in world units. */
  outline?: Box | null;
  /** Snapping guides, in world units. */
  guides?: { axis: 'x' | 'y'; at: number; from: number; to: number }[];
  /** Laser-pointer trails: flat [x, y, …] in world units, each with its current strength 0–1. */
  laser?: { points: number[]; alpha: number }[];
  ruler?: Ruler | null;
  /** Where a hovering pen would put its ink: centre and radius in world units. */
  hover?: { x: number; y: number; r: number; color: string } | null;
  /** Where the zoom writing box writes on the page, in world units. */
  zoomTarget?: { x: number; y: number; w: number; h: number } | null;
  /** Where another device changed the note; `current` is the one being looked at. */
  marks?: ChangeOutlines | null;
  /** Wavy lines under spelling (red) and grammar (blue) problems: rectangles round the words. */
  squiggles?: { kind: 'spelling' | 'grammar'; quads: number[][] }[];
  /** Found text: each match's rectangles (four corners in world units), and the one shown. */
  find?: { quads: number[][][]; current: number } | null;
  /** Other people on a live board: what they are drawing right now, and where they point. */
  others?: OtherPerson[];
}

/** Someone else on a live board, as seen here. */
export interface OtherPerson {
  name: string;
  color: string;
  /** What they are drawing at this moment, in world units. */
  el: SceneElement | null;
  /** Where their pointer is, in world units. */
  at: { x: number; y: number } | null;
}

/** Outlines over the places another device changed, in world units. */
export interface ChangeOutlines {
  changed: Bounds[];
  removed: Bounds[];
  /** The one in view, drawn stronger; -1 for none. */
  current: number;
}

/**
 * Two stacked canvases: `scene` holds the paper and all finished content and is only
 * redrawn when something changes; `live` holds just what is under the finger, so each
 * new touch sample costs one small repaint.
 */
export class Renderer {
  private sctx: CanvasRenderingContext2D;
  private lctx: CanvasRenderingContext2D;
  private paths = new WeakMap<StrokeElement, Path2D>();
  private width = 0;
  private height = 0;
  private dpr = 1;

  constructor(
    private sceneCanvas: HTMLCanvasElement,
    private liveCanvas: HTMLCanvasElement,
    /** False for exports that may leave the paper out and need a see-through canvas. */
    opaque = true,
  ) {
    this.sctx = sceneCanvas.getContext('2d', { alpha: !opaque })!;
    // `desynchronized` lets Chrome skip the compositor queue for lower pen-to-ink latency.
    this.lctx = liveCanvas.getContext('2d', { desynchronized: true })!;
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    for (const c of [this.sceneCanvas, this.liveCanvas]) {
      c.width = Math.max(1, Math.round(width * dpr));
      c.height = Math.max(1, Math.round(height * dpr));
      c.style.width = `${width}px`;
      c.style.height = `${height}px`;
    }
  }

  drawScene(
    cam: Camera,
    elements: readonly SceneElement[],
    paper: Paper,
    env: Omit<PaintEnv, 'paperDark'>,
    /** Leave the paper out: ink on a see-through background, coloured as for light paper. */
    inkOnly = false,
  ): void {
    const ctx = this.sctx;
    const { dpr } = this;
    const paperDark = !inkOnly && isDarkColor(paper.color);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const setup = inkOnly ? null : activePages(paper);
    const view = visibleBounds(cam, this.width, this.height);
    if (inkOnly) {
      ctx.clearRect(0, 0, this.width, this.height);
    } else if (setup) {
      // The desk shows round the pages; while switching, the canvas fades into them.
      const amount = Math.max(0, Math.min(1, env.pagesAmount ?? 1));
      ctx.fillStyle = amount >= 1 ? deskColor(paperDark) : mixHex(paper.color, deskColor(paperDark), amount);
      ctx.fillRect(0, 0, this.width, this.height);
      if (amount < 1) {
        ctx.globalAlpha = 1 - amount;
        this.drawPattern(ctx, cam, paper, paperDark);
        ctx.globalAlpha = 1;
      }
      this.applyCamera(ctx, cam);
      drawPages(ctx, {
        zoom: cam.zoom,
        scale: cam.zoom * dpr,
        view,
        paper,
        setup,
        count: env.pageCount ?? pageCount(setup, unionBounds(elements)),
        amount,
        dark: paperDark,
        ghost: env.pageGhost ?? false,
        title: env.noteTitle,
        headerInk: setup.header && setup.autoHeader !== false ? headerInk(setup, elements) : undefined,
      });
    } else {
      ctx.fillStyle = paper.color;
      ctx.fillRect(0, 0, this.width, this.height);
      this.drawPattern(ctx, cam, paper, paperDark);
    }

    this.applyCamera(ctx, cam);
    const full: PaintEnv = { ...env, paperDark };
    const paint = (el: SceneElement, b: Bounds) => {
      // Far zoomed out, ink smaller than a pixel would only cost time.
      if (el.type === 'stroke' && (b.maxX - b.minX) * cam.zoom < 0.75 && (b.maxY - b.minY) * cam.zoom < 0.75) return;
      if (el.type === 'stroke') paintStroke(ctx, el, this.pathFor(el), paperDark);
      else paintBox(ctx, el, full);
    };
    if (!setup) {
      const frames = elements.filter(isFrame);
      for (const el of elements) {
        const b = boundsOf(el);
        if (!intersects(b, view)) continue;
        const f = frames.length ? frameOf(el, frames) : null;
        if (!f) {
          paint(el, b);
          continue;
        }
        // Whatever is in a frame is cut at its edge.
        const r = frameRect(f);
        ctx.save();
        ctx.beginPath();
        ctx.rect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY);
        ctx.clip();
        paint(el, b);
        ctx.restore();
      }
      if (env.frameChrome) this.drawFrameNames(ctx, cam, frames, paperDark, view);
      return;
    }
    // On pages, each thing is cut at the edges of its own page: nothing shows on the desk
    // or spills onto the page beside it.
    const count = env.pageCount ?? pageCount(setup, unionBounds(elements));
    const byPage = new Map<number, { el: SceneElement; b: Bounds }[]>();
    for (const el of elements) {
      const b = boundsOf(el);
      if (!intersects(b, view)) continue;
      const i = pageOf(setup, count, b);
      const list = byPage.get(i) ?? [];
      list.push({ el, b });
      byPage.set(i, list);
    }
    for (const [i, list] of byPage) {
      const r = pageRect(setup, i);
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY);
      ctx.clip();
      for (const { el, b } of list) paint(el, b);
      ctx.restore();
    }
  }

  /** Each frame's name, small above its top-left corner, the same size at any zoom. */
  private drawFrameNames(
    ctx: CanvasRenderingContext2D,
    cam: Camera,
    frames: readonly FrameElement[],
    dark: boolean,
    view: Bounds,
  ): void {
    ctx.save();
    ctx.font = `600 ${12 / cam.zoom}px ${TEXT_FONTS.sans.family}`;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillStyle = dark ? 'rgba(244, 244, 246, 0.62)' : 'rgba(58, 60, 70, 0.7)';
    for (const f of frames) {
      const r = frameRect(f);
      if (!intersects({ ...r, minY: r.minY - 30 / cam.zoom }, view)) continue;
      const room = r.maxX - r.minX;
      let name = f.name;
      // Too long for the frame: shortened with an ellipsis.
      while (name.length > 1 && ctx.measureText(name).width > room) name = name.slice(0, -2) + '…';
      ctx.fillText(name, r.minX, r.minY - LABEL_GAP / cam.zoom);
    }
    ctx.restore();
  }

  /**
   * Soft amber outlines round what another device changed, dashed where something was
   * taken away. In screen pixels, so they stay the same weight at any zoom.
   */
  private drawMarks(ctx: CanvasRenderingContext2D, cam: Camera, marks: ChangeOutlines, paperDark: boolean): void {
    const pad = 8;
    const color = paperDark ? '255, 184, 77' : '226, 132, 10';
    const all: [Bounds, boolean][] = [
      ...marks.changed.map((b) => [b, false] as [Bounds, boolean]),
      ...marks.removed.map((b) => [b, true] as [Bounds, boolean]),
    ];
    all.forEach(([b, gone], i) => {
      const x = (b.minX - cam.x) * cam.zoom - pad;
      const y = (b.minY - cam.y) * cam.zoom - pad;
      const w = (b.maxX - b.minX) * cam.zoom + pad * 2;
      const h = (b.maxY - b.minY) * cam.zoom + pad * 2;
      const now = i === marks.current;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 10);
      if (!gone) {
        ctx.fillStyle = `rgba(${color}, ${now ? 0.14 : 0.08})`;
        ctx.fill();
      }
      ctx.setLineDash(gone ? [6, 5] : []);
      ctx.lineWidth = now ? 2.5 : 1.75;
      ctx.strokeStyle = `rgba(${color}, ${now ? 1 : 0.8})`;
      ctx.stroke();
    });
    ctx.setLineDash([]);
  }

  /**
   * A wavy line along the bottom of each problem's words, as word processors draw them:
   * red for spelling, blue for grammar, the same size on screen at any zoom.
   */
  private drawSquiggles(
    ctx: CanvasRenderingContext2D,
    cam: Camera,
    squiggles: { kind: 'spelling' | 'grammar'; quads: number[][] }[],
    paperDark: boolean,
  ): void {
    const colours = paperDark
      ? { spelling: 'rgba(255, 105, 97, 0.95)', grammar: 'rgba(100, 160, 255, 0.95)' }
      : { spelling: 'rgba(214, 40, 40, 0.9)', grammar: 'rgba(37, 99, 235, 0.9)' };
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of squiggles) {
      ctx.strokeStyle = colours[s.kind];
      ctx.beginPath();
      for (const q of s.quads) {
        // From the bottom-left corner to the bottom-right one.
        const x0 = (q[6] - cam.x) * cam.zoom;
        const y0 = (q[7] - cam.y) * cam.zoom;
        const x1 = (q[4] - cam.x) * cam.zoom;
        const y1 = (q[5] - cam.y) * cam.zoom;
        const len = Math.hypot(x1 - x0, y1 - y0);
        if (len < 2) continue;
        const ux = (x1 - x0) / len;
        const uy = (y1 - y0) / len;
        // Sit just under the letters, not at the very bottom of the line's height.
        const lift = Math.min(6, Math.hypot(q[6] - q[0], q[7] - q[1]) * cam.zoom * 0.12);
        const bx = x0 + uy * lift;
        const by = y0 - ux * lift;
        const wave = 2;
        const step = 3;
        ctx.moveTo(bx, by);
        for (let d = step, k = 1; d <= len; d += step, k++) {
          const off = k % 2 ? wave : -wave;
          ctx.lineTo(bx + ux * d - uy * off * 0.5, by + uy * d + ux * off * 0.5);
        }
      }
      ctx.stroke();
    }
  }

  /**
   * Found text, lit like a highlighter pen: every match softly, the one being looked at
   * stronger and outlined, so it stands out among the rest.
   */
  private drawFound(
    ctx: CanvasRenderingContext2D,
    cam: Camera,
    find: { quads: number[][][]; current: number },
    paperDark: boolean,
  ): void {
    const soft = paperDark ? 'rgba(255, 214, 10, 0.28)' : 'rgba(255, 200, 0, 0.32)';
    const strong = paperDark ? 'rgba(255, 159, 10, 0.5)' : 'rgba(255, 149, 0, 0.45)';
    const edge = paperDark ? 'rgba(255, 179, 64, 1)' : 'rgba(214, 110, 0, 1)';
    find.quads.forEach((quads, i) => {
      const now = i === find.current;
      ctx.beginPath();
      for (const q of quads) {
        // A little room round the letters, the same on screen at any zoom.
        ctx.moveTo((q[0] - cam.x) * cam.zoom - 2, (q[1] - cam.y) * cam.zoom);
        for (let k = 2; k < q.length; k += 2) {
          const grow = k === 2 || k === 4 ? 2 : -2;
          ctx.lineTo((q[k] - cam.x) * cam.zoom + grow, (q[k + 1] - cam.y) * cam.zoom);
        }
        ctx.closePath();
      }
      ctx.fillStyle = now ? strong : soft;
      ctx.fill();
      if (now) {
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = edge;
        ctx.stroke();
      }
    });
  }

  /** Someone else's pointer: a dot in their colour, with their name beside it. */
  private drawPerson(ctx: CanvasRenderingContext2D, cam: Camera, o: OtherPerson): void {
    const x = (o.at!.x - cam.x) * cam.zoom;
    const y = (o.at!.y - cam.y) * cam.zoom;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = o.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.font = '600 12px system-ui, sans-serif';
    const w = ctx.measureText(o.name).width + 12;
    ctx.beginPath();
    ctx.roundRect(x + 9, y + 6, w, 20, 10);
    ctx.fillStyle = o.color;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(o.name, x + 15, y + 16.5);
  }

  drawLive(cam: Camera, layer: LiveLayer, paper: Paper, env: Omit<PaintEnv, 'paperDark'>): void {
    const ctx = this.lctx;
    const { dpr } = this;
    const paperDark = isDarkColor(paper.color);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.liveCanvas.width, this.liveCanvas.height);

    // A fresh highlight is blended by the browser, matching how it looks once committed.
    const live = layer.element;
    const tints = live?.type === 'stroke' && PENS[live.pen].tints;
    const blend = tints ? (paperDark ? 'screen' : 'multiply') : '';
    if (this.liveCanvas.style.mixBlendMode !== blend) this.liveCanvas.style.mixBlendMode = blend;

    this.applyCamera(ctx, cam);
    // What is being drawn is cut at the edges of the page it started on.
    const setup = activePages(paper);
    if (live && setup) {
      const start =
        live.type === 'stroke' ? { x: live.points[0] ?? 0, y: live.points[1] ?? 0 } : { x: live.cx, y: live.cy };
      const r = pageRect(
        setup,
        pageOf(setup, env.pageCount ?? 1, { minX: start.x, minY: start.y, maxX: start.x, maxY: start.y }),
      );
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY);
      ctx.clip();
    }
    if (live?.type === 'stroke') {
      if (live.points.length > 0) {
        paintStroke(ctx, live, new Path2D(strokePathData(live, false)), paperDark, false);
      }
    } else if (live) {
      paintBox(ctx, live, { ...env, paperDark });
    }
    if (live && setup) ctx.restore();

    if (layer.zoomTarget) {
      const t = layer.zoomTarget;
      ctx.beginPath();
      ctx.roundRect(t.x, t.y, t.w, t.h, 4 / cam.zoom);
      ctx.fillStyle = paperDark ? 'rgba(120, 170, 255, 0.10)' : 'rgba(40, 100, 230, 0.07)';
      ctx.fill();
      ctx.lineWidth = 1.5 / cam.zoom;
      ctx.strokeStyle = paperDark ? 'rgba(140, 180, 255, 0.7)' : 'rgba(40, 100, 230, 0.6)';
      ctx.stroke();
    }

    if (layer.hover) {
      const h = layer.hover;
      ctx.beginPath();
      ctx.arc(h.x, h.y, Math.max(h.r, 1.2 / cam.zoom), 0, Math.PI * 2);
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = resolveColor(h.color, paperDark);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (layer.cursor) {
      const c = layer.cursor;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fillStyle = paperDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.06)';
      ctx.fill();
      ctx.lineWidth = 1.25 / cam.zoom;
      ctx.strokeStyle = paperDark ? 'rgba(255, 255, 255, 0.7)' : 'rgba(0, 0, 0, 0.45)';
      ctx.stroke();
    }

    for (const trail of layer.laser ?? []) this.drawLaser(ctx, cam, trail.points, trail.alpha);

    // Others' ink while they draw it, as it will look once done.
    for (const o of layer.others ?? []) {
      if (!o.el) continue;
      if (o.el.type === 'stroke') {
        if (o.el.points.length > 0) paintStroke(ctx, o.el, new Path2D(strokePathData(o.el, false)), paperDark, false);
      } else {
        paintBox(ctx, o.el, { ...env, paperDark });
      }
    }

    // The rest is interface, not content: drawn in screen px so it never scales with zoom.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (layer.ruler) this.drawRuler(ctx, layer.ruler, paperDark);
    const line = paperDark ? '#f4f4f6' : '#1b1b1f';
    const halo = paperDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(255, 255, 255, 0.85)';

    if (layer.squiggles?.length) this.drawSquiggles(ctx, cam, layer.squiggles, paperDark);
    if (layer.find) this.drawFound(ctx, cam, layer.find, paperDark);
    if (layer.marks) this.drawMarks(ctx, cam, layer.marks, paperDark);
    for (const o of layer.others ?? []) if (o.at) this.drawPerson(ctx, cam, o);

    if (layer.outline) {
      const o = frameOnScreen(layer.outline, cam);
      ctx.beginPath();
      o.corners.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.lineWidth = 1;
      ctx.strokeStyle = paperDark ? 'rgba(244, 244, 246, 0.45)' : 'rgba(27, 27, 31, 0.35)';
      ctx.stroke();
    }

    if (layer.guides?.length) {
      ctx.strokeStyle = '#e5487a';
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      for (const g of layer.guides) {
        ctx.beginPath();
        if (g.axis === 'x') {
          const x = Math.round((g.at - cam.x) * cam.zoom) + 0.5;
          ctx.moveTo(x, (g.from - cam.y) * cam.zoom - 8);
          ctx.lineTo(x, (g.to - cam.y) * cam.zoom + 8);
        } else {
          const y = Math.round((g.at - cam.y) * cam.zoom) + 0.5;
          ctx.moveTo((g.from - cam.x) * cam.zoom - 8, y);
          ctx.lineTo((g.to - cam.x) * cam.zoom + 8, y);
        }
        ctx.stroke();
      }
    }

    if (layer.marquee) {
      const m = layer.marquee;
      const x = (Math.min(m.x0, m.x1) - cam.x) * cam.zoom;
      const y = (Math.min(m.y0, m.y1) - cam.y) * cam.zoom;
      const w = Math.abs(m.x1 - m.x0) * cam.zoom;
      const h = Math.abs(m.y1 - m.y0) * cam.zoom;
      ctx.fillStyle = paperDark ? 'rgba(244, 244, 246, 0.06)' : 'rgba(27, 27, 31, 0.04)';
      ctx.fillRect(x, y, w, h);
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = line;
      ctx.strokeRect(x + 0.5, y + 0.5, w, h);
      ctx.setLineDash([]);
    }

    if (layer.lasso && layer.lasso.length >= 4) {
      const p = layer.lasso;
      ctx.beginPath();
      ctx.moveTo((p[0] - cam.x) * cam.zoom, (p[1] - cam.y) * cam.zoom);
      for (let i = 2; i < p.length; i += 2) {
        ctx.lineTo((p[i] - cam.x) * cam.zoom, (p[i + 1] - cam.y) * cam.zoom);
      }
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash([]);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = halo;
      ctx.stroke();
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = line;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (layer.connect) {
      for (const h of layer.connect) {
        const x = (h.x - cam.x) * cam.zoom;
        const y = (h.y - cam.y) * cam.zoom;
        ctx.beginPath();
        ctx.arc(x, y, h.on ? 6 : 4, 0, Math.PI * 2);
        ctx.fillStyle = h.on ? line : paperDark ? '#1d1f23' : '#ffffff';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = line;
        ctx.stroke();
      }
    }

    if (layer.frame?.ends) {
      // A line is its own outline: only its two ends, as round handles.
      for (const [wx, wy] of layer.frame.ends) {
        const x = (wx - cam.x) * cam.zoom;
        const y = (wy - cam.y) * cam.zoom;
        ctx.beginPath();
        ctx.arc(x, y, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = paperDark ? '#1d1f23' : '#ffffff';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = line;
        if (!layer.frame.handles) ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (layer.frame) {
      const f = frameOnScreen(layer.frame.box, cam);
      const outline = () => {
        ctx.beginPath();
        f.corners.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath();
      };
      outline();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = halo;
      ctx.stroke();
      outline();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = line;
      if (!layer.frame.handles) ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      if (layer.frame.handles) {
        const turns = layer.frame.rotate !== false;
        if (turns) {
          ctx.beginPath();
          ctx.moveTo(f.topMid[0], f.topMid[1]);
          ctx.lineTo(f.rotate[0], f.rotate[1]);
          ctx.stroke();
        }
        for (const [x, y] of turns ? [...f.corners, f.rotate] : f.corners) {
          ctx.beginPath();
          ctx.arc(x, y, 6.5, 0, Math.PI * 2);
          ctx.fillStyle = paperDark ? '#1d1f23' : '#ffffff';
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = line;
          ctx.stroke();
        }
        // Things that stretch get a small bar in the middle of each side, along the side.
        if (layer.frame.sides) {
          const sides: [number, number, number][] = [
            [...f.handles.e, f.box.rotation + Math.PI / 2],
            [...f.handles.w, f.box.rotation + Math.PI / 2],
          ];
          if (layer.frame.sides !== 'ew')
            sides.push([...f.handles.n, f.box.rotation], [...f.handles.s, f.box.rotation]);
          for (const [x, y, a] of sides) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(a);
            ctx.beginPath();
            ctx.roundRect(-8, -3.5, 16, 7, 3.5);
            ctx.fillStyle = paperDark ? '#1d1f23' : '#ffffff';
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = line;
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }
  }

  /** A red dot with a glowing tail, the way a laser pointer looks on a wall. */
  private drawLaser(ctx: CanvasRenderingContext2D, cam: Camera, points: number[], alpha: number): void {
    if (points.length < 2 || alpha <= 0) return;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    // A single touch still needs a visible dot.
    if (points.length === 2) ctx.lineTo(points[0] + 0.01, points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const px = 1 / cam.zoom;
    ctx.lineWidth = 14 * px;
    ctx.strokeStyle = `rgba(255, 45, 58, ${0.2 * alpha})`;
    ctx.stroke();
    ctx.lineWidth = 6 * px;
    ctx.strokeStyle = `rgba(255, 45, 58, ${0.9 * alpha})`;
    ctx.stroke();
    ctx.lineWidth = 2 * px;
    ctx.strokeStyle = `rgba(255, 236, 232, ${alpha})`;
    ctx.stroke();
  }

  /** A see-through straight edge with tick marks and its angle. The context is in screen px. */
  private drawRuler(ctx: CanvasRenderingContext2D, ruler: Ruler, dark: boolean): void {
    // Long enough to cross the screen at any angle from any position on it.
    const reach = Math.ceil((Math.hypot(this.width, this.height) * 2) / 10) * 10;
    const ink = dark ? '255, 255, 255' : '20, 22, 34';
    ctx.save();
    ctx.translate(ruler.x, ruler.y);
    ctx.rotate(ruler.angle);

    ctx.fillStyle = dark ? 'rgba(70, 72, 82, 0.5)' : 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(-reach, -RULER_HALF, reach * 2, RULER_HALF * 2);

    ctx.beginPath();
    for (const edge of [-RULER_HALF, RULER_HALF]) {
      ctx.moveTo(-reach, edge);
      ctx.lineTo(reach, edge);
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = `rgba(${ink}, 0.45)`;
    ctx.stroke();

    ctx.beginPath();
    for (let x = -reach; x <= reach; x += 10) {
      const long = x % 50 === 0;
      const len = long ? 12 : 6;
      ctx.moveTo(x, -RULER_HALF);
      ctx.lineTo(x, -RULER_HALF + len);
      ctx.moveTo(x, RULER_HALF);
      ctx.lineTo(x, RULER_HALF - len);
    }
    ctx.strokeStyle = `rgba(${ink}, 0.3)`;
    ctx.stroke();

    const label = `${rulerDegrees(ruler.angle)}°`;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(label).width + 18;
    // Past a quarter turn the label is flipped so it is never read upside down.
    if (ruler.angle > Math.PI / 2) ctx.rotate(Math.PI);
    ctx.beginPath();
    ctx.roundRect(-w / 2, -12, w, 24, 12);
    ctx.fillStyle = dark ? 'rgba(20, 21, 25, 0.75)' : 'rgba(255, 255, 255, 0.9)';
    ctx.fill();
    ctx.fillStyle = `rgba(${ink}, 0.85)`;
    ctx.fillText(label, 0, 0.5);
    ctx.restore();
  }

  private applyCamera(ctx: CanvasRenderingContext2D, cam: Camera): void {
    const k = cam.zoom * this.dpr;
    ctx.setTransform(k, 0, 0, k, -cam.x * k, -cam.y * k);
  }

  private pathFor(el: StrokeElement): Path2D {
    let p = this.paths.get(el);
    if (!p) {
      p = new Path2D(strokePathData(el, true));
      this.paths.set(el, p);
    }
    return p;
  }

  /** Paper markings, drawn in screen space so lines stay one crisp pixel at any zoom. */
  private drawPattern(ctx: CanvasRenderingContext2D, cam: Camera, paper: Paper, dark: boolean): void {
    if (paper.pattern === 'blank') return;
    const tint = dark ? '255, 255, 255' : '50, 55, 70';

    if (paper.pattern === 'dots') {
      const step = this.screenStep(DOT_STEP, cam.zoom, 14);
      const r = Math.max(0.7, Math.min(1.5, 1.1 * cam.zoom));
      ctx.beginPath();
      this.eachLine(cam.x, this.width, cam.zoom, step, (sx) => {
        this.eachLine(cam.y, this.height, cam.zoom, step, (sy) => {
          ctx.moveTo(sx + r, sy);
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
        });
      });
      ctx.fillStyle = `rgba(${tint}, ${dark ? 0.22 : 0.2})`;
      ctx.fill();
      return;
    }

    const base = paper.pattern === 'grid' ? GRID_STEP : RULE_STEP;
    const step = this.screenStep(base, cam.zoom, 10);
    ctx.beginPath();
    this.eachLine(cam.y, this.height, cam.zoom, step, (sy) => {
      const y = Math.round(sy) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    });
    if (paper.pattern === 'grid') {
      this.eachLine(cam.x, this.width, cam.zoom, step, (sx) => {
        const x = Math.round(sx) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, this.height);
      });
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = `rgba(${tint}, ${dark ? 0.13 : 0.11})`;
    ctx.stroke();
  }

  /** Thin the markings out as the view zooms away so they never turn into a grey haze. */
  /**
   * Move the painted scene to where the view now is, without repainting it: the scene
   * was painted at `base`; null puts it back as painted. Used while the page is moving.
   */
  setSceneOffset(base: Camera | null, cam: Camera): void {
    const style = this.sceneCanvas.style;
    if (!base) {
      if (style.transform) style.transform = '';
      return;
    }
    const s = cam.zoom / base.zoom;
    const tx = (base.x - cam.x) * cam.zoom;
    const ty = (base.y - cam.y) * cam.zoom;
    style.transformOrigin = '0 0';
    style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${s})`;
  }

  /**
   * The paper as a CSS background for the canvas's container: what shows at the edges
   * while a moved scene has not been repainted yet. It matches what drawScene paints.
   */
  paperBackground(cam: Camera, paper: Paper): { image: string; size: string; position: string } {
    const dark = isDarkColor(paper.color);
    const tint = dark ? '255, 255, 255' : '50, 55, 70';
    const mod = (v: number, m: number) => ((v % m) + m) % m;
    // On pages, the edges show plain desk until the next repaint.
    if (paper.pattern === 'blank' || activePages(paper)) return { image: 'none', size: 'auto', position: '0 0' };
    if (paper.pattern === 'dots') {
      const step = this.screenStep(DOT_STEP, cam.zoom, 14) * cam.zoom;
      const r = Math.max(0.7, Math.min(1.5, 1.1 * cam.zoom));
      const ox = mod(-cam.x * cam.zoom, step) - step / 2;
      const oy = mod(-cam.y * cam.zoom, step) - step / 2;
      return {
        image: `radial-gradient(circle, rgba(${tint}, ${dark ? 0.22 : 0.2}) ${r}px, transparent ${r + 0.6}px)`,
        size: `${step}px ${step}px`,
        position: `${ox}px ${oy}px`,
      };
    }
    const step = this.screenStep(paper.pattern === 'grid' ? GRID_STEP : RULE_STEP, cam.zoom, 10) * cam.zoom;
    const line = `rgba(${tint}, ${dark ? 0.13 : 0.11})`;
    const oy = mod(-cam.y * cam.zoom, step);
    if (paper.pattern === 'ruled') {
      return {
        image: `linear-gradient(to bottom, ${line} 1px, transparent 1px)`,
        size: `100% ${step}px`,
        position: `0 ${oy}px`,
      };
    }
    const ox = mod(-cam.x * cam.zoom, step);
    return {
      image: `linear-gradient(to bottom, ${line} 1px, transparent 1px), linear-gradient(to right, ${line} 1px, transparent 1px)`,
      size: `${step}px ${step}px`,
      position: `${ox}px ${oy}px`,
    };
  }

  private screenStep(base: number, zoom: number, minPx: number): number {
    let step = base;
    while (step * zoom < minPx) step *= 2;
    return step;
  }

  /** Call `fn` with the screen position of every multiple of `step` visible along one axis. */
  private eachLine(origin: number, extent: number, zoom: number, step: number, fn: (screenPos: number) => void): void {
    const end = origin + extent / zoom;
    for (let w = Math.floor(origin / step) * step; w <= end; w += step) fn((w - origin) * zoom);
  }
}

/** The pages whose header line has writing on it, so their own text stays out of the way. */
function headerInk(setup: PageSetup, elements: readonly SceneElement[]): Set<number> {
  const out = new Set<number>();
  const mm = 96 / 25.4;
  for (const el of elements) {
    if (el.type !== 'stroke') continue;
    const b = boundsOf(el);
    const i = pageIndexAt(setup, (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
    const top = pageRect(setup, i).minY;
    if (b.minY < top + 25 * mm && b.maxY > top + 10 * mm) out.add(i);
  }
  return out;
}
