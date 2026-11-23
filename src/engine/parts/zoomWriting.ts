/** The zoom writing box: writing large in a box that lands small on the page. */
import { transformElement, type Similarity } from '../elements';
import { boundsOf, unionBounds } from '../geometry';
import { type Patch } from '../history';
import { PAGE_GAP } from '../pages';
import { NEAT } from '../ink/neaten';
import type { PaintEnv } from '../render/paint';
import { Renderer } from '../render/renderer';
import { type Bounds, type SceneElement } from '../types';
import {
  activePages,
  fitOnto,
  flowOf,
  ghostRect,
  pageAt,
  pageCount,
  pageIndexAt,
  pageGuides,
  pageOf,
  ruleNear,
  pageRect,
  pageSize,
  pagesBounds,
  type PageSetup,
} from '../pageSetup';
import {
  advance,
  BOX_FACTOR_MAX,
  BOX_FACTOR_MIN,
  boxToWorld,
  boxZoom,
  nextLine,
  nudge,
  targetAt,
  type BoxRect,
  type ZoomTarget,
} from '../zoomBox';
import { MAX_ZOOM, screenToWorld, worldToScreen, type Camera } from '../viewport';
import { PageNotesPart } from './pageNotes';

export abstract class ZoomWritingPart extends PageNotesPart {
  // ── The zoom writing box ────────────────────────────────────────────────────

  /** Open or close the zoom writing box (pages only). */
  setZoomBox(on: boolean): void {
    const setup = this.pages();
    if (!on || !setup) {
      if (this.box) {
        this.box.el.remove();
        this.box = null;
        this.boxIds.clear();
        this.liveDirty = true;
        this.requestFrame();
        this.syncState();
      }
      return;
    }
    if (this.box) return;
    const el = document.createElement('div');
    el.className = 'zoom-box';
    const scene = document.createElement('canvas');
    const live = document.createElement('canvas');
    for (const c of [scene, live]) {
      Object.assign(c.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
      el.append(c);
    }
    this.host.append(el);
    const rect = this.measureBox(el);
    const renderer = new Renderer(scene, live);
    renderer.resize(rect.width, rect.height, Math.min(window.devicePixelRatio || 1, 3));
    const factor = this.boxFactor;
    const i = this.pageInView()?.index ?? 0;
    const page = pageRect(setup, i);
    const viewTop = this.camera.y + this.insets.top / this.camera.zoom;
    const zoom = factor * this.pageFitZoom({ ...setup, flow: 'scroll' });
    // It starts on the first writing line in view (below the header), at the margin.
    const g = pageGuides(setup);
    const h = rect.height / zoom;
    const firstLine = page.minY + g.top + g.step;
    const y = Math.max(firstLine, viewTop + h * 0.66) - h * 0.66;
    const target = targetAt(setup, this.paper, i, rect, zoom, page.minX, y);
    this.box = { el, renderer, rect, target, factor };
    this.lastEvent = 'zoom box';
    this.boxDirty = true;
    this.liveDirty = true;
    this.keepTargetInView();
    this.requestFrame();
    this.syncState();
  }

  /** Magnify the box more or less (2× to 4× the page fit). */
  setZoomBoxFactor(factor: number): void {
    const setup = this.pages();
    const b = this.box;
    if (!b || !setup) return;
    b.factor = Math.max(BOX_FACTOR_MIN, Math.min(BOX_FACTOR_MAX, factor));
    this.boxFactor = b.factor;
    const zoom = b.factor * this.pageFitZoom({ ...setup, flow: 'scroll' });
    this.setBoxTarget(targetAt(setup, this.paper, b.target.page, b.rect, zoom, b.target.x, b.target.y));
    this.syncState();
  }

  /** Move the box back or on along the line, or to the start of the next line. */
  zoomBoxMove(to: 'back' | 'on' | 'line'): void {
    const setup = this.pages();
    const b = this.box;
    if (!b || !setup) return;
    this.setBoxTarget(
      to === 'line' ? nextLine(setup, this.paper, b.target) : nudge(setup, b.target, to === 'on' ? 1 : -1),
    );
  }

  zoomBoxFactor(): number | null {
    return this.box?.factor ?? null;
  }

  protected measureBox(el: HTMLElement): BoxRect {
    const r = el.getBoundingClientRect();
    const host = this.host.getBoundingClientRect();
    return {
      left: r.left - host.left,
      top: r.top - host.top,
      width: Math.max(1, r.width),
      height: Math.max(1, r.height),
    };
  }

  /** The magnification ink is written at: the box's while writing in it, else the page's. */
  protected inkZoom(): number {
    return this.boxStroke && this.box ? boxZoom(this.box.target, this.box.rect) : this.camera.zoom;
  }

  /**
   * A point a pointer reported, as the canvas should see it: in the box, the spot on the
   * page it stands for, given as screen coordinates of the main view.
   */
  protected mapIn(id: number, x: number, y: number): { x: number; y: number } {
    const b = this.box;
    if (!b || !this.boxIds.has(id)) return { x, y };
    const w = boxToWorld(b.target, b.rect, x, y);
    this.boxInkRight = Math.max(this.boxInkRight, w.x);
    return worldToScreen(this.camera, w.x, w.y);
  }

  protected setBoxTarget(t: ZoomTarget): void {
    if (!this.box) return;
    this.box.target = t;
    this.boxDirty = true;
    this.liveDirty = true;
    this.keepTargetInView();
    this.requestFrame();
  }

  /** After writing in the box: move on along the line when the writing nears its end. */
  protected boxAfterStroke(): void {
    const setup = this.pages();
    const b = this.box;
    if (!b || !setup || !isFinite(this.boxInkRight)) return;
    const next = advance(setup, this.paper, b.target, this.boxInkRight);
    if (next !== b.target) this.setBoxTarget(next);
  }

  /** A tap on the page: the box writes there next. */
  protected boxTargetTo(x: number, y: number): void {
    const setup = this.pages();
    const b = this.box;
    if (!b || !setup) return;
    const i = pageOf(setup, this.pageTotal(setup), { minX: x, minY: y, maxX: x, maxY: y });
    const zoom = boxZoom(b.target, b.rect);
    this.setBoxTarget(targetAt(setup, this.paper, i, b.rect, zoom, x - b.target.w * 0.1, y - b.target.h * 0.6));
  }

  protected startTargetDrag(e: PointerEvent, x: number, y: number): boolean {
    const b = this.box;
    if (!b) return false;
    const w = screenToWorld(this.camera, x, y);
    const t = b.target;
    if (w.x < t.x || w.x > t.x + t.w || w.y < t.y || w.y > t.y + t.h) return false;
    this.targetDrag = { id: e.pointerId, dx: w.x - t.x, dy: w.y - t.y };
    this.capture(e.pointerId);
    return true;
  }

  protected dragTarget(x: number, y: number): void {
    const setup = this.pages();
    const b = this.box;
    const d = this.targetDrag;
    if (!b || !setup || !d) return;
    const w = screenToWorld(this.camera, x, y);
    const i = pageOf(setup, this.pageTotal(setup), { minX: w.x, minY: w.y, maxX: w.x, maxY: w.y });
    const zoom = boxZoom(b.target, b.rect);
    b.target = targetAt(setup, this.paper, i, b.rect, zoom, w.x - d.dx, w.y - d.dy);
    this.boxDirty = true;
    this.liveDirty = true;
    this.requestFrame();
  }

  /** The page view follows the target, so you can see where the box is writing. */
  protected keepTargetInView(): void {
    const setup = this.pages();
    const b = this.box;
    if (!b || !setup) return;
    const z = this.camera.zoom;
    const t = b.target;
    const top = (t.y - this.camera.y) * z;
    const bottom = (t.y + t.h - this.camera.y) * z;
    const left = (t.x - this.camera.x) * z;
    const right = (t.x + t.w - this.camera.x) * z;
    const free = { top: this.insets.top, bottom: b.rect.top - 8 };
    let { x, y } = this.camera;
    if (top < free.top || bottom > free.bottom) y = t.y - (free.top + (free.bottom - free.top) * 0.3) / z;
    if (left < 0 || right > this.width) x = t.x + t.w / 2 - this.width / 2 / z;
    if (x !== this.camera.x || y !== this.camera.y) this.animateTo(this.pagesView(setup, { x, y, zoom: z }), 240);
  }

  /** Paint the box: the page under the target, magnified, with the stroke being drawn. */
  protected drawBox(env: Omit<PaintEnv, 'paperDark'>): void {
    const b = this.box;
    if (!b) return;
    const cam = { x: b.target.x, y: b.target.y, zoom: boxZoom(b.target, b.rect) };
    b.renderer.drawScene(cam, this.scene.elements, this.paper, { ...env, pageGhost: false });
    b.renderer.drawLive(
      cam,
      { element: this.snapped ?? this.live, cursor: null, lasso: null, frame: null },
      this.paper,
      env,
    );
    this.boxDirty = false;
  }

  /** On ruled pages with "Writing sits on the lines", finished words settle onto the lines. */
  protected linesOn(): boolean {
    const setup = this.pages();
    return !!setup && setup.lines !== false && this.paper.pattern === 'ruled';
  }

  /**
   * The rules writing at (x, y) settles onto: a page's own printed lines on pages, the
   * even ruling on a ruled canvas. Null where there are none (blank paper, a page's
   * header or foot).
   */
  protected ruleAt(x: number, y: number): ((y: number) => number) | null {
    if (this.paper.pattern !== 'ruled') return null;
    const setup = this.pages();
    if (!setup) return (v) => Math.round(v / NEAT.ruleStep) * NEAT.ruleStep;
    const i = pageOf(setup, this.pageTotal(setup), { minX: x, minY: y, maxX: x, maxY: y });
    if (ruleNear(setup, this.paper, i, y) === null) return null;
    return (v) => ruleNear(setup, this.paper, i, v) ?? v;
  }

  /** Whether a world point is somewhere things may be written: anywhere on a canvas, on a page on pages. */
  protected onAPage(x: number, y: number): boolean {
    const setup = this.pages();
    return !setup || pageAt(setup, this.pageTotal(setup), x, y) !== null;
  }

  /**
   * On pages: the same elements, brought fully onto the page that holds them (slid in,
   * and shrunk when larger than the page). Elements already on their page come back
   * unchanged (the same objects), so callers can tell what moved.
   */
  protected fitOnPage<T extends SceneElement>(els: T[]): T[] {
    const setup = this.pages();
    const b = setup && els.length ? unionBounds(els) : null;
    if (!setup || !b) return els;
    const count = this.pageTotal(setup);
    const f = fitOnto(b, pageRect(setup, pageOf(setup, count, b)));
    if (f.scale === 1 && Math.abs(f.dx) < 0.01 && Math.abs(f.dy) < 0.01) return els;
    const sim: Similarity = { ox: f.ox, oy: f.oy, scale: f.scale, rotation: 0, dx: f.dx, dy: f.dy };
    return els.map((el) => transformElement(el, sim) as T);
  }

  /** Writing that lies wholly outside every page (from before pages were strict). */
  protected offPageElements(): SceneElement[] {
    const setup = this.pages();
    if (!setup) return [];
    const count = this.pageTotal(setup);
    const rects = Array.from({ length: count }, (_, i) => pageRect(setup, i));
    return this.scene.elements.filter((el) => {
      if (el.type === 'stroke' && el.anchor) return false;
      const b = boundsOf(el);
      return !rects.some((r) => b.maxX > r.minX && b.minX < r.maxX && b.maxY > r.minY && b.minY < r.maxY);
    });
  }

  /** Whether some writing lies outside the pages, for the interface to offer to fix. */
  hasOffPageWriting(): boolean {
    return this.offPageElements().length > 0;
  }

  /** Move everything lying outside the pages onto a new last page, fitted to it, as one step. */
  bringOntoPage(): void {
    const setup = this.pages();
    const outside = this.offPageElements();
    if (!setup || !outside.length) return;
    this.commitEditing();
    this.select([]);
    const ids = new Set(outside.map((el) => el.id));
    const moving = this.withTableInk(outside).filter((el) => ids.has(el.id) || (el.type === 'stroke' && el.anchor));
    const b = unionBounds(moving)!;
    const count = this.pageTotal(setup);
    const r = pageRect(setup, count);
    const inset = 12 * (96 / 25.4);
    const scale = Math.min(
      1,
      (r.maxX - r.minX - inset * 2) / (b.maxX - b.minX || 1),
      (r.maxY - r.minY - inset * 2) / (b.maxY - b.minY || 1),
    );
    const sim: Similarity = {
      ox: b.minX,
      oy: b.minY,
      scale,
      rotation: 0,
      dx: r.minX + inset - b.minX,
      dy: r.minY + inset - b.minY,
    };
    const patches: Patch[] = [];
    for (const el of moving) {
      const p = this.scene.replace(el, transformElement(el, sim));
      if (p) patches.push(p);
    }
    this.setMinPages(count + 1);
    this.lastEvent = 'brought onto a page';
    this.commit(patches);
    this.goToPage(count);
  }

  /** The pages in use, or null on the endless canvas. */
  protected pages(): PageSetup | null {
    return activePages(this.paper);
  }

  protected pageTotal(setup: PageSetup): number {
    if (this.pageCountCache === null || setup !== this.paper.pages) {
      const n = pageCount(setup, unionBounds(this.scene.elements));
      if (setup !== this.paper.pages) return n;
      this.pageCountCache = n;
    }
    return this.pageCountCache;
  }

  /** The page in the middle of the view, and how many there are. */
  protected pageInView(): { index: number; count: number } | null {
    const setup = this.pages();
    if (!setup || !this.width) return null;
    const count = this.pageTotal(setup);
    const mid = this.camera.y + this.height / 2 / this.camera.zoom;
    return {
      index: Math.min(count - 1, pageIndexAt(setup, this.camera.x + this.width / 2 / this.camera.zoom, mid)),
      count,
    };
  }

  /**
   * The view of page `i` at the fit zoom. Scrolling: its width across the screen, its top
   * just below the top bar. Flipping: the whole page (or the pair it is in, two side by
   * side on a wide landscape screen) in the space between the bars.
   */
  protected pageCamera(setup: PageSetup, i: number): Camera {
    if (flowOf(setup) === 'flip') return this.flipCamera(setup, i, this.pageFitZoom(setup));
    const { w } = pageSize(setup);
    const zoom = this.pageFitZoom(setup);
    const r = pageRect(setup, i);
    const cam = { x: r.minX + w / 2 - this.midX() / zoom, y: r.minY - this.insets.top / zoom, zoom };
    // Near the end there may be no room to bring the page to the top; settle where it can.
    return this.pagesView(setup, cam);
  }

  /** Flipping on a wide landscape screen shows two pages side by side, like an open book. */
  protected spread(setup: PageSetup): boolean {
    return flowOf(setup) === 'flip' && this.width > this.height * 1.15 && this.width >= 700;
  }

  /** Flipping: the first page of the pair (or the page alone) that holds page `i`. */
  protected flipStart(setup: PageSetup, i: number): number {
    return this.spread(setup) ? i - (i % 2) : i;
  }

  /** Flipping: the page (or pair) holding page `i`, in world units. */
  protected flipRect(setup: PageSetup, i: number): Bounds {
    const start = this.flipStart(setup, i);
    const a = pageRect(setup, start);
    const b = this.spread(setup) && start + 1 < this.pageTotal(setup) ? pageRect(setup, start + 1) : a;
    return {
      minX: a.minX,
      minY: a.minY,
      maxX: this.spread(setup) ? a.maxX + (a.maxX - a.minX) + PAGE_GAP : b.maxX,
      maxY: a.maxY,
    };
  }

  /** Flipping: page `i` (and its partner) centred in the space between the bars. */
  protected flipCamera(setup: PageSetup, i: number, zoom: number): Camera {
    const r = this.flipRect(setup, i);
    const cx = (r.minX + r.maxX) / 2;
    const cy = (r.minY + r.maxY) / 2;
    const midY = (this.insets.top + (this.height - this.insets.bottom)) / 2;
    return { x: cx - this.midX() / zoom, y: cy - midY / zoom, zoom };
  }

  /** The middle of the screen space the pages have, past any side panel. */
  protected midX(): number {
    return this.insets.left + (this.width - this.insets.left - this.insets.right) / 2;
  }

  /** The width the pages have, past any side panel. */
  protected availW(): number {
    return Math.max(120, this.width - this.insets.left - this.insets.right);
  }

  /** Whether the zoom is at the page fit (the page held steady), within a few percent. */
  protected atFit(setup: PageSetup, zoom: number, within = 0.03): boolean {
    return Math.abs(zoom / this.pageFitZoom(setup) - 1) < within;
  }

  protected applyPageFit(): void {
    const setup = this.pages();
    if (!setup || !this.width || !(this.fitPageOnOpen || this.placeOnOpen)) return;
    // A note saved on another screen opens with its pages placed for this one.
    this.camera = this.fitPageOnOpen ? this.pageCamera(setup, 0) : this.pagesView(setup, this.camera);
    this.fitPageOnOpen = false;
    this.placeOnOpen = false;
  }

  /** Go to a page, keeping the zoom when it already fits the page. */
  goToPage(i: number): void {
    const setup = this.pages();
    if (!setup) return;
    this.animateTo(this.pageCamera(setup, Math.max(0, Math.min(i, this.pageTotal(setup) - 1))), 380);
  }

  /**
   * After a pan or pinch: ease back onto the pages. The first page never slides up under
   * the top bar and the last one never sinks below the toolbar; a page narrower than the
   * screen sits in the middle; zoom stays between a few pages at once and close work.
   */
  protected settleOnPages(snap = false): void {
    const setup = this.pages();
    if (!setup || !this.width) return;
    const target = this.pagesView(setup, this.camera, snap);
    const c = this.camera;
    if (
      Math.abs(target.zoom - c.zoom) / c.zoom > 0.005 ||
      Math.abs(target.x - c.x) * c.zoom > 1 ||
      Math.abs(target.y - c.y) * c.zoom > 1
    ) {
      this.animateTo(target, 260);
    }
  }

  /**
   * The nearest view to `cam` that keeps the pages well placed on screen. With `snap`
   * (a pinch just ended), a zoom close to the fit goes back to it.
   */
  protected pagesView(setup: PageSetup, cam: Camera, snap = false): Camera {
    const count = this.pageTotal(setup);
    const all = pagesBounds(setup, count);
    const fit = this.pageFitZoom(setup);
    const flip = flowOf(setup) === 'flip';
    // Zoomed out to see about three pages at most (flipping: never past the whole page);
    // in to eight times the fit.
    let zoom = Math.max(fit * (flip ? 1 : 0.3), Math.min(MAX_ZOOM, fit * 8, cam.zoom));
    if (this.atFit(setup, zoom, snap ? 0.12 : 0.03)) zoom = fit;
    // A zoom pulled back stays centred on the middle of the screen.
    const mid = { x: cam.x + this.midX() / cam.zoom, y: cam.y + this.height / 2 / cam.zoom };
    const viewW = this.availW() / zoom;
    const viewH = this.height / zoom;
    const leftEdge = this.insets.left / zoom;

    if (flip) {
      const i = Math.min(count - 1, pageIndexAt(setup, mid.x, mid.y));
      // At the fit, the page (or pair) sits whole and still; turning is by swiping.
      if (zoom === fit) return this.flipCamera(setup, i, fit);
      // Zoomed in: move about within the page (or pair) in view.
      const r = this.flipRect(setup, i);
      const slack = 24 / zoom;
      const x = Math.max(r.minX - slack, Math.min(mid.x - viewW / 2, r.maxX + slack - viewW)) - leftEdge;
      const y = Math.max(
        r.minY - this.insets.top / zoom,
        Math.min(mid.y - viewH / 2, r.maxY + this.insets.bottom / zoom - viewH),
      );
      return { x, y, zoom };
    }

    let x = mid.x - viewW / 2;
    let y = mid.y - viewH / 2;
    const slack = 24 / zoom;
    const colW = all.maxX - all.minX;
    // At the fit the page holds still side to side: only up and down.
    if (zoom === fit || colW + slack * 2 <= viewW) x = all.minX + colW / 2 - viewW / 2;
    else x = Math.max(all.minX - slack, Math.min(x, all.maxX + slack - viewW));
    // x so far is the left edge of the pages' space; the camera starts at the screen's.
    x -= leftEdge;

    const top = this.insets.top / zoom;
    const bottom = this.insets.bottom / zoom;
    const ghost = ghostRect(setup, count);
    const yMin = all.minY - top;
    const yMax = Math.max(yMin, ghost.maxY + bottom - viewH);
    y = Math.max(yMin, Math.min(y, yMax));
    return { x, y, zoom };
  }

  /**
   * The page fit: scrolling, the page across the screen; flipping, the whole page (or
   * pair) between the bars. Never past a little over life size.
   */
  protected pageFitZoom(setup: PageSetup): number {
    const { w, h } = pageSize(setup);
    if (flowOf(setup) === 'flip') {
      const across = this.spread(setup) ? w * 2 + PAGE_GAP : w;
      const tall = Math.max(120, this.height - this.insets.top - this.insets.bottom - 8);
      return Math.max(0.1, Math.min(1.25, (this.availW() - 24) / across, tall / h));
    }
    return Math.max(0.2, Math.min(1.25, (this.availW() - 16) / w));
  }

  /**
   * How much of the screen the controls cover at the top and bottom, in screen pixels, so
   * pages can settle clear of them. Measured by the interface.
   */
  setViewInsets(top: number, bottom: number, left = 0, right = 0): void {
    const i = this.insets;
    if ([top - i.top, bottom - i.bottom, left - i.left, right - i.right].every((d) => Math.abs(d) < 1)) return;
    const sideways = Math.abs(left - i.left) >= 1 || Math.abs(right - i.right) >= 1;
    this.insets = { top, bottom, left, right };
    // A side panel came or went: the pages move over to make room.
    if (sideways) this.settleOnPages(true);
  }
}
