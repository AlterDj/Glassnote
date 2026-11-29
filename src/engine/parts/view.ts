/** Measuring and drawing the canvases, and moving the view: pan, zoom, momentum. */
import { endsOf } from '../route';
import { unionBounds } from '../geometry';
import { type Patch } from '../history';
import { type GestureDelta, type SwipeDirection } from '../input/arbiter';
import { isScribble, scribbleTargets } from '../ink/scribble';
import { PENS } from '../pens';
import { canvasMeasure, measureTextBox } from '../text';
import { rulerZone, settleAngle, snapToEdge, turnRuler } from '../tools/ruler';
import { isDarkColor, newId, type SceneElement, type StrokeElement, type TextElement } from '../types';
import { activePages, backdropColor, flowOf, type PageSetup } from '../pageSetup';
import { findMatches } from '../find';
import { rangeQuads, textOf } from '../textRanges';
import { lockTest } from '../frames';
import { unitsOf } from '../groups';
import { selectionStyle } from '../style';
import { fitBounds, lerpCamera, panBy, screenToWorld, zoomAt, type Camera } from '../viewport';
import type { SelectionInfo, EngineState, PersistKind } from '../engineTypes';
import {
  VIEW_SETTLE_MS,
  VIEW_REPAINT_MS,
  INERTIA_TAU,
  INERTIA_MIN_SPEED,
  LASER_HOLD,
  LASER_FADE,
  MAX_DECODED,
  easeOutCubic,
} from './shared';
import { EngineBase } from './base';

export abstract class ViewPart extends EngineBase {
  // ── Layout and drawing ──────────────────────────────────────────────────────

  protected measure(): void {
    // Layout size, not on-screen size: the screen may be mid-way through a zoom transition.
    this.width = this.host.clientWidth;
    this.height = this.host.clientHeight;
    this.syncOrigin();
    const placing = this.fitPageOnOpen || this.placeOnOpen;
    if (this.box) {
      this.box.rect = this.measureBox(this.box.el);
      this.box.renderer.resize(this.box.rect.width, this.box.rect.height, Math.min(window.devicePixelRatio || 1, 3));
      this.boxDirty = true;
    }
    this.applyPageFit();
    const setup = this.pages();
    if (setup && this.width && !placing) this.camera = this.pagesView(setup, this.camera, true);
    this.renderer.resize(this.width, this.height, Math.min(window.devicePixelRatio || 1, 3));
    this.sceneDirty = true;
    this.liveDirty = true;
    // Draw immediately: resizing a canvas clears it, and waiting a frame would flash.
    this.frameNow();
  }

  protected requestFrame(): void {
    if (!this.raf) this.raf = requestAnimationFrame(this.frameNow);
  }

  protected frameNow = (): void => {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    const drawnPaper = this.paper;
    const boxDue = !!this.box && (this.sceneDirty || this.liveDirty || this.boxDirty);
    const env = {
      image: (id: string) => this.imageFor(id),
      editingId: this.editing?.id ?? null,
      editingCell: this.editing?.cell ?? null,
      pageCount: activePages(drawnPaper) ? this.pageTotal(activePages(drawnPaper)!) : undefined,
      pageGhost: !!this.pages(),
      noteTitle: this.noteTitle,
      frameChrome: true,
    };
    if (this.sceneDirty) {
      // Pictures drawn in this pass are stamped with it, so they are never the ones let go.
      this.useClock++;
      this.renderer.drawScene(this.camera, this.scene.elements, drawnPaper, env);
      this.renderer.setSceneOffset(null, this.camera);
      this.viewBase = this.camera;
      this.lastPaintT = performance.now();
      this.sceneDirty = false;
      this.viewMoved = true;
    }
    if (this.viewMoved) {
      // The painted scene follows the view; the paper shows at the edges until a repaint.
      if (this.viewBase && this.viewBase !== this.camera) this.renderer.setSceneOffset(this.viewBase, this.camera);
      const bg = this.renderer.paperBackground(this.camera, drawnPaper);
      const hs = this.host.style;
      hs.backgroundColor = backdropColor(drawnPaper, isDarkColor(drawnPaper.color));
      hs.backgroundImage = bg.image;
      hs.backgroundSize = bg.size;
      hs.backgroundPosition = bg.position;
      this.viewMoved = false;
    }
    if (this.liveDirty) {
      const locked = this.state.selection?.locked ?? false;
      if (this.drawingListeners.size) {
        const drawing = this.snapped ?? this.frameDraft ?? this.shapeDraft ?? this.live;
        if (drawing || this.lastDrawing) for (const fn of this.drawingListeners) fn(drawing);
        this.lastDrawing = drawing;
      }
      this.renderer.drawLive(
        this.camera,
        {
          element: this.snapped ?? this.frameDraft ?? this.shapeDraft ?? this.live,
          cursor: this.cursor,
          lasso: this.lasso,
          frame:
            this.frame && !this.editing
              ? {
                  box: this.frame,
                  handles: !locked,
                  sides: locked ? false : this.sideHandles(),
                  rotate: !this.hasFrameSelected(),
                  ends: this.lineEnds(),
                }
              : null,
          connect: this.connectHints,
          marquee: this.marquee,
          outline: this.hoverOutline(),
          guides: this.guides,
          laser: this.laserLayer(),
          ruler: this.ruler,
          hover: this.hover,
          zoomTarget: this.box ? this.box.target : null,
          marks: this.marks,
          squiggles: this.squiggles.filter((s) => s.id !== this.editing?.id),
          find: this.finding && {
            quads: this.finding.matches.map((m) => m.quads),
            current: this.finding.current,
          },
          others: this.others,
        },
        this.paper,
        env,
      );
      this.liveDirty = false;
    }
    if (boxDue) this.drawBox(env);
  };

  /** The decoded picture for an asset, starting a load from storage if it is not in memory. */
  protected imageFor(id: string): CanvasImageSource | null {
    const have = this.assets.get(id);
    if (have) {
      this.assetUse.set(id, this.useClock);
      return have;
    }
    if (this.assetLoader && !this.assetsPending.has(id)) {
      this.assetsPending.add(id);
      void this.assetLoader(id)
        .then((blob) => (blob ? createImageBitmap(blob) : null))
        .then((bitmap) => {
          this.assetsPending.delete(id);
          if (!bitmap) return;
          this.assets.set(id, bitmap);
          this.assetUse.set(id, this.useClock);
          this.trimAssets();
          this.sceneDirty = true;
          this.requestFrame();
        })
        .catch(() => undefined);
    }
    return null;
  }

  /**
   * A long document holds far more pictures than fit in a phone's memory at once, so the
   * ones looked at longest ago are let go. They are still in storage and come back on sight.
   */
  protected trimAssets(): void {
    if (!this.assetLoader) return;
    while (this.assets.size > MAX_DECODED) {
      let oldest: string | null = null;
      let age = Infinity;
      for (const id of this.assets.keys()) {
        const used = this.assetUse.get(id) ?? 0;
        if (used < age) {
          age = used;
          oldest = id;
        }
      }
      // Everything left is on screen right now: keep it all rather than reload in a loop.
      if (oldest === null || age >= this.useClock) return;
      const picture = this.assets.get(oldest);
      if (typeof ImageBitmap !== 'undefined' && picture instanceof ImageBitmap) picture.close();
      this.assets.delete(oldest);
      this.assetUse.delete(oldest);
    }
  }

  /** The laser trails with their current strength, for the live layer. */
  protected laserLayer(): { points: number[]; alpha: number }[] | undefined {
    if (this.laser.length === 0) return undefined;
    const now = performance.now();
    return this.laser.map((trail) => ({
      points: trail.points,
      alpha: trail.endedAt === null ? 1 : 1 - Math.min(1, Math.max(0, now - trail.endedAt - LASER_HOLD) / LASER_FADE),
    }));
  }

  /** Keep redrawing while any finished trail is still fading, then forget it. */
  protected fadeLaser = (): void => {
    const now = performance.now();
    this.laser = this.laser.filter((trail) => trail.endedAt === null || now - trail.endedAt < LASER_HOLD + LASER_FADE);
    this.liveDirty = true;
    this.requestFrame();
    this.laserRaf = this.laser.some((trail) => trail.endedAt !== null) ? requestAnimationFrame(this.fadeLaser) : 0;
  };

  /** Where ink goes for a touch at this screen point: on the ruler's edge when drawing along it. */
  protected inkPoint(x: number, y: number): { x: number; y: number } {
    const at = this.ruler && this.rulerEdge ? snapToEdge(this.ruler, this.rulerEdge, x, y) : { x, y };
    return screenToWorld(this.camera, at.x, at.y);
  }

  /**
   * Move the view. The painted scene is moved along with a CSS transform, which costs
   * almost nothing; it is repainted properly once the view rests for a moment, and at
   * least every so often during a long pan, so the page stays smooth on slow devices.
   */
  /**
   * Where the wavy lines under spelling and grammar problems go: only under text still
   * as it was checked, so a line never sits under words that have changed since.
   */
  protected placeSquiggles(): void {
    this.squiggles = [];
    for (const problem of this.problems) {
      const el = this.scene.byId(problem.id);
      if (!el || textOf(el, problem.cell) !== problem.text) continue;
      const quads = rangeQuads(el, problem.start, problem.end, canvasMeasure, problem.cell);
      if (quads.length) this.squiggles.push({ id: el.id, kind: problem.kind, quads, problem });
    }
    this.liveDirty = true;
  }

  /** Look for the query again after the note changed, keeping the place in the matches. */
  protected refind(): void {
    const f = this.finding;
    if (!f) return;
    const matches = findMatches(this.scene.elements, f.query, canvasMeasure, this.camera.zoom);
    const current = matches.length === 0 ? -1 : Math.min(Math.max(f.current, 0), matches.length - 1);
    this.finding = { ...f, matches, current };
  }

  /** A test for whether a thing is locked, by itself or by its frame (see lockTest). */
  protected locks(): (el: SceneElement) => boolean {
    return lockTest(this.scene.elements);
  }

  protected isLocked(el: SceneElement): boolean {
    return this.locks()(el);
  }

  protected setCamera(c: Camera): void {
    this.camera = c;
    this.viewMoved = true;
    this.liveDirty = true;
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(this.settleView, VIEW_SETTLE_MS);
    if (!this.viewBase || performance.now() - this.lastPaintT > VIEW_REPAINT_MS) this.sceneDirty = true;
    this.requestFrame();
    this.syncState();
    if (this.editing) this.layoutEditor();
  }

  protected settleView = (): void => {
    if (!this.viewBase || this.viewBase === this.camera) return;
    this.sceneDirty = true;
    this.requestFrame();
  };

  protected syncState(): void {
    const els = this.selection.length > 0 ? this.selected() : [];
    const selection: SelectionInfo | null =
      els.length > 0
        ? {
            count: els.length,
            locked: els.some(this.locks()),
            allSticky: els.every((el) => el.type === 'sticky'),
            hasText: els.some((el) => el.type === 'text' || el.type === 'sticky'),
            hasTextBoxes: els.some((el) => el.type === 'text'),
            table: this.tableInfo(els),
            style: selectionStyle(els),
            units: unitsOf(els.filter((el) => !(el.type === 'stroke' && el.anchor))).length,
            grouped: els.some((el) => !!el.groupIds?.length),
            onPages: !!this.pages(),
            frame: els.length === 1 && els[0].type === 'frame' ? { id: els[0].id, name: els[0].name } : null,
          }
        : null;
    const s = this.state;
    const sameSelection =
      s.selection?.count === selection?.count &&
      s.selection?.locked === selection?.locked &&
      s.selection?.allSticky === selection?.allSticky &&
      JSON.stringify(s.selection?.table ?? null) === JSON.stringify(selection?.table ?? null) &&
      JSON.stringify(s.selection?.style ?? null) === JSON.stringify(selection?.style ?? null) &&
      s.selection?.units === selection?.units &&
      s.selection?.grouped === selection?.grouped &&
      s.selection?.frame?.name === selection?.frame?.name;
    const canUndo = this.history.canUndo;
    const canRedo = this.history.canRedo;
    const isEmpty = this.scene.elements.length === 0;
    const page = this.pageInView();
    const typing = this.typingKind();
    let frames = 0;
    for (const el of this.scene.elements) if (el.type === 'frame') frames++;
    const f = this.finding;
    const find = f ? { count: f.matches.length, current: f.current } : null;
    if (
      s.page?.index === page?.index &&
      s.page?.count === page?.count &&
      s.zoomBox === !!this.box &&
      s.typing === typing &&
      s.frames === frames &&
      s.canUndo === canUndo &&
      s.canRedo === canRedo &&
      s.zoom === this.camera.zoom &&
      s.isEmpty === isEmpty &&
      s.ruler === !!this.ruler &&
      s.find?.count === find?.count &&
      s.find?.current === find?.current &&
      sameSelection
    ) {
      return;
    }
    this.state = {
      canUndo,
      canRedo,
      zoom: this.camera.zoom,
      isEmpty,
      selection,
      ruler: !!this.ruler,
      page,
      zoomBox: !!this.box,
      typing,
      frames,
      find,
    };
    for (const fn of this.listeners) fn();
  }

  protected typingKind(): EngineState['typing'] {
    const ed = this.editing;
    if (!ed) return null;
    if (ed.cell) return 'cell';
    const el = this.scene.byId(ed.id);
    return el?.type === 'sticky' ? 'sticky' : el?.type === 'text' ? 'text' : null;
  }

  protected persist(kind: PersistKind): void {
    for (const fn of this.persistListeners) fn(kind);
  }

  protected afterDocChange(): void {
    this.pageCountCache = null;
    this.refind();
    this.placeSquiggles();
    this.growPages();
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
    this.syncState();
    this.persist('doc');
  }

  // ── Pan / zoom ──────────────────────────────────────────────────────────────

  protected gestureStart(): void {
    this.lastEvent = 'pan / zoom';
    this.turnFrom = this.pageInView()?.index ?? 0;
    this.gestureOnRuler = null;
    this.stopMotion();
    this.vx = 0;
    this.vy = 0;
    this.lastGestureT = 0;
  }

  protected gestureChange(g: GestureDelta): void {
    // Two fingers that land on the ruler turn and slide it; anywhere else they move the page.
    this.gestureOnRuler ??= !!this.ruler && rulerZone(this.ruler, g.cx, g.cy) !== null;
    if (this.gestureOnRuler && this.ruler) {
      const moved = { ...this.ruler, x: this.ruler.x + g.dx, y: this.ruler.y + g.dy };
      this.ruler = turnRuler(moved, g.cx, g.cy, g.rotation);
      this.lastEvent = 'ruler';
      this.liveDirty = true;
      this.requestFrame();
      return;
    }
    let next = zoomAt(panBy(this.camera, g.dx, g.dy), g.cx, g.cy, g.scale);
    const setup = this.pages();
    if (setup && this.atFit(setup, next.zoom)) {
      // A steady page: at the fit, scrolling moves only up and down; flipping, only sideways.
      const held = this.pageCamera(setup, this.pageInView()?.index ?? 0);
      const zoomed = Math.abs(g.scale - 1) > 0.002;
      if (!zoomed)
        next =
          flowOf(setup) === 'flip' ? { ...next, y: held.y, zoom: held.zoom } : { ...next, x: held.x, zoom: held.zoom };
    }
    this.setCamera(next);

    const dt = this.lastGestureT ? g.t - this.lastGestureT : 0;
    if (dt > 0) {
      const a = 1 - Math.exp(-dt / 40);
      this.vx += (g.dx / dt - this.vx) * a;
      this.vy += (g.dy / dt - this.vy) * a;
    }
    this.lastGestureT = g.t;
  }

  protected gestureEnd(t: number): void {
    if (this.gestureOnRuler && this.ruler) {
      const settled = settleAngle(this.ruler.angle);
      this.ruler = { ...this.ruler, angle: settled };
      this.liveDirty = true;
      this.requestFrame();
      return;
    }
    const recent = t - this.lastGestureT < 80;
    const setup = this.pages();
    if (setup && this.atFit(setup, this.camera.zoom, 0.12)) {
      // A steady page does not drift on after the fingers lift.
      if (flowOf(setup) === 'flip') this.turnPage(setup, recent ? this.vx : 0);
      else this.settleOnPages(true);
      this.persist('camera');
      return;
    }
    if (recent && Math.hypot(this.vx, this.vy) > INERTIA_MIN_SPEED) this.startInertia();
    else {
      this.persist('camera');
      this.settleOnPages(true);
    }
  }

  /** The page in view when a flip-mode gesture began, to turn from. */
  protected turnFrom = 0;

  /**
   * Flipping, after a swipe at the fit: a flick or a drag past a fifth of the page turns
   * to the next or previous page (or pair); otherwise the page settles back.
   */
  protected turnPage(setup: PageSetup, vx: number): void {
    const count = this.pageTotal(setup);
    const step = this.spread(setup) ? 2 : 1;
    const from = this.flipStart(setup, this.turnFrom);
    const r = this.flipRect(setup, from);
    const mid = this.camera.x + this.width / 2 / this.camera.zoom;
    const moved = (mid - (r.minX + r.maxX) / 2) / (r.maxX - r.minX);
    let to = from;
    if (vx < -0.25 || moved > 0.2) to = from + step;
    else if (vx > 0.25 || moved < -0.2) to = from - step;
    to = Math.max(0, Math.min(this.flipStart(setup, count - 1), to));
    this.lastEvent = to === from ? 'page held' : `turned to page ${to + 1}`;
    this.animateTo(this.flipCamera(setup, to, this.pageFitZoom(setup)), 300);
  }

  protected startInertia(): void {
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      this.setCamera(panBy(this.camera, this.vx * dt, this.vy * dt));
      const decay = Math.exp(-dt / INERTIA_TAU);
      this.vx *= decay;
      this.vy *= decay;
      if (Math.hypot(this.vx, this.vy) < 0.01) {
        this.inertiaRaf = 0;
        this.persist('camera');
        this.settleOnPages();
        return;
      }
      this.inertiaRaf = requestAnimationFrame(step);
    };
    this.inertiaRaf = requestAnimationFrame(step);
  }

  protected animateTo(target: Camera, ms = 320): void {
    this.stopMotion();
    const from = this.camera;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      this.setCamera(lerpCamera(from, target, easeOutCubic(t), this.width, this.height));
      if (t < 1) {
        this.animRaf = requestAnimationFrame(step);
      } else {
        this.animRaf = 0;
        this.persist('camera');
      }
    };
    this.animRaf = requestAnimationFrame(step);
  }

  protected stopMotion(): void {
    if (this.inertiaRaf) {
      cancelAnimationFrame(this.inertiaRaf);
      this.inertiaRaf = 0;
    }
    if (this.animRaf) {
      cancelAnimationFrame(this.animRaf);
      this.animRaf = 0;
    }
  }

  protected tap(fingers: number, x?: number, y?: number): void {
    this.lastEvent = `${fingers}-finger tap`;
    if (fingers === 3) return this.redo();
    // In pen mode a finger tap picks things: select it, or tap twice to type in it.
    if (fingers === 1 && this.arbiter.config.penOnly && x !== undefined && y !== undefined) {
      const w = screenToWorld(this.camera, x, y);
      // With the zoom box open, a tap on the page says where it writes next.
      if (this.box && this.onAPage(w.x, w.y)) return this.boxTargetTo(w.x, w.y);
      this.tapSelect(w.x, w.y, performance.now());
      return;
    }
    if (fingers !== 2) return;
    // Two taps in quick succession fit the page; a single one undoes, a moment later.
    if (this.twoTapTimer) {
      clearTimeout(this.twoTapTimer);
      this.twoTapTimer = undefined;
      this.lastEvent = 'two-finger double-tap';
      this.toggleFit();
      return;
    }
    this.twoTapTimer = setTimeout(() => {
      this.twoTapTimer = undefined;
      this.undo();
    }, 250);
  }

  /** Fit everything on screen; the second time, go back to where the view was. */
  protected toggleFit(): void {
    const fr = this.fitReturn;
    const c = this.camera;
    const near = (a: Camera, b: Camera) =>
      Math.abs(a.x - b.x) * a.zoom < 2 && Math.abs(a.y - b.y) * a.zoom < 2 && Math.abs(a.zoom / b.zoom - 1) < 0.01;
    if (fr && near(c, fr.fitted)) {
      this.fitReturn = null;
      this.animateTo(fr.before);
      return;
    }
    // On pages: fit the page in view across the screen.
    const setup = this.pages();
    const b = unionBounds(this.scene.elements);
    const fitted = setup
      ? this.pageCamera(setup, this.pageInView()?.index ?? 0)
      : b
        ? fitBounds(b, this.width, this.height)
        : { x: 0, y: 0, zoom: 1 };
    this.fitReturn = { before: { ...c }, fitted };
    this.animateTo(fitted);
  }

  /** Three-finger swipes: up types, left and right undo and redo, down hides the controls. */
  protected swipe(fingers: number, dir: SwipeDirection, cx: number, cy: number): void {
    if (!this.gestures.threeFinger || fingers < 3) return;
    this.lastEvent = `${fingers}-finger swipe ${dir}`;
    if (dir === 'left') this.undo();
    else if (dir === 'right') this.redo();
    else if (dir === 'down') this.request('focus');
    else this.quickText(cx, cy);
  }

  /**
   * A text box where the fingers were, open for typing. This runs inside the fingers'
   * lift, so the browser lets the keyboard come up.
   */
  protected quickText(sx: number, sy: number): void {
    this.commitEditing();
    if (this.selection.length) this.select([]);
    const w = screenToWorld(this.camera, sx, sy);
    const d = this.textDefaults;
    const color = this.tool.type === 'pen' ? this.tool.color : d.color;
    const style = { font: d.font, weight: d.weight };
    const box = measureTextBox('', d.fontSize, canvasMeasure, style);
    const el: TextElement = {
      id: newId(),
      type: 'text',
      cx: w.x + box.w / 2,
      cy: w.y,
      w: box.w,
      h: box.h,
      rotation: 0,
      text: '',
      color,
      fontSize: d.fontSize,
      font: d.font,
      weight: d.weight,
    };
    this.scene.add(el);
    this.startEditing(el, true);
  }

  /** If this stroke is a scratch-out over something, erase that and the scratch. */
  protected scribbleOut(live: StrokeElement, t: number): boolean {
    if (!this.gestures.scribble || this.rulerEdge || this.tool.type !== 'pen') return false;
    if (PENS[live.pen].tints) return false;
    if (!isScribble(live.points, this.camera.zoom, t - this.strokeStartT)) return false;
    const locked = this.locks();
    const targets = scribbleTargets(
      live.points,
      this.scene.elements.filter((el) => !locked(el)),
      live.size + 3 / this.camera.zoom,
    );
    if (targets.length === 0) return false;
    this.finishTweens();
    const patches: Patch[] = [];
    for (const el of targets) {
      const removed = this.scene.remove(el);
      if (removed) patches.push(removed);
    }
    this.lastEvent = `scribbled out ${targets.length}`;
    this.closeWords();
    this.commit(patches);
    return true;
  }

  /** A single selected line's two ends, which stand in for its frame. */
  protected lineEnds(): [number, number][] | undefined {
    if (this.selection.length !== 1) return undefined;
    const el = this.scene.byId(this.selection[0]);
    if (!el || el.type !== 'shape' || (el.kind !== 'line' && el.kind !== 'arrow')) return undefined;
    const [ax, ay, bx, by] = endsOf(el);
    return [
      [ax, ay],
      [bx, by],
    ];
  }
}
