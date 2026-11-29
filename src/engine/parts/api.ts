/** The calls the interface makes most: loading, listening, settings and history. */
import { boundsOf, boxCorners, unionBounds } from '../geometry';
import { replaceRange } from '../spelling';
import { setCellText } from '../table/edit';
import { canvasMeasure, layoutText } from '../text';
import { textOf } from '../textRanges';
import { layoutPages, PAGE_GAP } from '../pages';
import { penOnlyFor } from '../input/pen';
import { type NeatLevel } from '../ink/neaten';
import { type OtherPerson } from '../render/renderer';
import { applyChange, type Change } from '../sync';
import { newId, type Bounds, type ImageElement, type Paper, type SceneElement, type ToolConfig } from '../types';
import { activePages, pageRect } from '../pageSetup';
import { frameOf, isFrame } from '../frames';
import { fitBounds, screenToWorld, zoomAt, type Camera } from '../viewport';
import type {
  EngineState,
  DebugInfo,
  PersistKind,
  EngineRequest,
  GestureConfig,
  TextDefaults,
  StylusConfig,
  LettersConfig,
  TouchReport,
  TextProblem,
  TextSpot,
} from '../engineTypes';
import { InputPart } from './input';

export abstract class ApiPart extends InputPart {
  // ── Public API ──────────────────────────────────────────────────────────────

  load(elements: SceneElement[], camera?: Camera, paper?: Paper): void {
    this.finishTweens();
    this.closeWords();
    this.scene.elements = elements.slice();
    this.history.clear();
    this.selection = [];
    this.frame = null;
    if (camera) this.camera = { ...camera };
    if (paper) this.paper = paper;
    this.pageCountCache = null;
    // A new note in pages opens on page 1, fitted across the screen.
    const untouched = !camera || (camera.x === 0 && camera.y === 0 && camera.zoom === 1);
    this.fitPageOnOpen = !!this.pages() && elements.length === 0 && untouched;
    this.placeOnOpen = !!this.pages();
    this.applyPageFit();
    if (this.pages() && this.hasOffPageWriting()) queueMicrotask(() => this.request('pages-outside'));
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
    this.syncState();
  }

  snapshot(): { elements: SceneElement[]; camera: Camera; paper: Paper } {
    // A stroke still easing into place is saved as it will end up.
    const elements = this.tweens.size
      ? this.scene.elements.map((el) => this.tweens.get(el.id)?.to ?? el)
      : this.scene.elements;
    return { elements, camera: { ...this.camera }, paper: this.paper };
  }

  getState = (): EngineState => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  /** What is being drawn on this device, every frame while it is (null once it is done). */
  onDrawing(fn: (el: SceneElement | null) => void): () => void {
    this.drawingListeners.add(fn);
    return () => this.drawingListeners.delete(fn);
  }

  /** Where the pointer is over the board, in world units (null once it leaves). */
  onPointer(fn: (at: { x: number; y: number } | null) => void): () => void {
    this.pointerListeners.add(fn);
    return () => this.pointerListeners.delete(fn);
  }

  /** Other people on a live board: their ink in progress and their pointers. */
  setOthers(others: OtherPerson[]): void {
    this.others = others;
    this.liveDirty = true;
    this.requestFrame();
  }

  /** Move the view to centre on a point, keeping the zoom: following someone. */
  lookAt(x: number, y: number): void {
    const zoom = this.camera.zoom;
    const target = { x: x - this.width / 2 / zoom, y: y - this.height / 2 / zoom, zoom };
    const setup = this.pages();
    this.animateTo(setup ? this.pagesView(setup, target) : target);
  }

  /** Called whenever something worth saving changed. */
  onPersist(fn: (kind: PersistKind) => void): () => void {
    this.persistListeners.add(fn);
    return () => this.persistListeners.delete(fn);
  }

  onRequest(fn: (req: EngineRequest) => void): () => void {
    this.requestListeners.add(fn);
    return () => this.requestListeners.delete(fn);
  }

  /** Follow the drawing touch: where it is and how fast it is moving. */
  onTouch(fn: (r: TouchReport) => void): () => void {
    this.touchListeners.add(fn);
    return () => this.touchListeners.delete(fn);
  }

  protected report(r: TouchReport): void {
    for (const fn of this.touchListeners) fn(r);
  }

  /** How an active pen behaves: pen mode, its side button and its eraser. */
  setStylus(config: StylusConfig): void {
    // A pen seen here a moment ago counts, even if the settings have not caught up yet.
    const penSeen = config.penSeen || this.stylus.penSeen;
    this.stylus = { ...config, penSeen };
    this.arbiter.config.penOnly = penOnlyFor(config.fingers, config.auto, penSeen);
  }

  /**
   * A pen is here: from now on only it draws, unless fingers were chosen to draw. Done
   * at once, in the same event, so the very next finger already moves the page.
   */
  protected notePen(): void {
    if (this.stylus.penSeen) return;
    this.stylus = { ...this.stylus, penSeen: true };
    this.arbiter.config.penOnly = penOnlyFor(this.stylus.fingers, this.stylus.auto, true);
    this.request('pen-detected');
  }

  setGestures(config: GestureConfig): void {
    this.gestures = config;
  }

  /** The look of a text box opened by the three-finger swipe up. */
  setTextDefaults(defaults: TextDefaults): void {
    this.textDefaults = defaults;
  }

  /** Write as letters: on or off, and which language and handwriting style. */
  setLetters(config: LettersConfig): void {
    const was = this.letters;
    this.letters = config;
    if (was.on !== config.on) {
      this.finishTweens();
      this.closeWords();
    }
  }

  /** Neat writing: how firmly each stroke and word is tidied as it is written. */
  setNeat(level: NeatLevel): void {
    if (level === this.neat) return;
    this.finishTweens();
    this.closeWords();
    this.neat = level;
  }

  /** How large a contact patch (px) is taken for a resting palm; 0 turns the check off. */
  setPalmContact(px: number): void {
    this.arbiter.config.palmContact = px;
  }

  onDebug(fn: ((d: DebugInfo) => void) | null): void {
    this.debugListener = fn;
  }

  /** Where image elements get their pictures from when they are not in memory yet. */
  setAssetLoader(loader: (id: string) => Promise<Blob | null>): void {
    this.assetLoader = loader;
  }

  /** A picture that is already decoded, without starting a load for one that is not. */
  loadedImage = (assetId: string): CanvasImageSource | null => this.assets.get(assetId) ?? null;

  /** The elements inside the selection frame, in drawing order. */
  /** What is selected, with what it carries: a frame's contents, a table's handwriting. */
  selectedElements(): SceneElement[] {
    return this.withContents(this.selected());
  }

  /** Some things with what goes along with them: what lies in frames, handwriting in tables. */
  protected withContents(els: SceneElement[]): SceneElement[] {
    const frames = els.filter(isFrame);
    if (frames.length === 0) return this.withTableInk(els);
    const ids = new Set(els.map((el) => el.id));
    const all = this.scene.elements.filter(isFrame);
    const extra = this.scene.elements.filter(
      (el) => !ids.has(el.id) && frames.some((f) => frameOf(el, all)?.id === f.id),
    );
    // Kept in the stacking order, so undo and copies keep it too.
    const want = new Set([...ids, ...extra.map((el) => el.id)]);
    return this.withTableInk(this.scene.elements.filter((el) => want.has(el.id)));
  }

  /** Finish any typing in progress so the document is complete, e.g. before the note closes. */
  settle(): void {
    this.commitEditing();
  }

  /** Lay the ruler on the screen, or take it away. */
  toggleRuler(): void {
    if (this.ruler) {
      this.rulerAngle = this.ruler.angle;
      this.ruler = null;
    } else {
      this.ruler = { x: this.width / 2, y: this.height * 0.42, angle: this.rulerAngle };
    }
    this.liveDirty = true;
    this.requestFrame();
    this.syncState();
  }

  /**
   * Add the pages of a document as locked pictures, one under the other, below whatever
   * is already on the note. The pictures themselves are read from storage as they come
   * into view.
   */
  insertPages(pages: { assetId: string; width: number; height: number }[]): void {
    if (pages.length === 0) return;
    this.commitEditing();
    const existing = unionBounds(this.scene.elements);
    const setup = this.pages();
    if (setup) {
      // On pages, each page of the document is laid on a page of its own, fitted to it.
      const start = existing ? this.pageTotal(setup) : 0;
      const placed: ImageElement[] = layoutPages(pages, 0, 0).map((el, k) => {
        const r = pageRect(setup, start + k);
        const k2 = Math.min((r.maxX - r.minX) / el.w, (r.maxY - r.minY) / el.h);
        return { ...el, w: el.w * k2, h: el.h * k2, cx: (r.minX + r.maxX) / 2, cy: (r.minY + r.maxY) / 2 };
      });
      this.lastEvent = 'pages';
      this.select([]);
      this.setMinPages(start + pages.length);
      this.commit(placed.map((el) => this.scene.add(el)));
      this.goToPage(start);
      return;
    }
    const viewW = this.width / this.camera.zoom;
    const cx = existing ? (existing.minX + existing.maxX) / 2 : this.camera.x + viewW / 2;
    const top = existing ? existing.maxY + PAGE_GAP * 2 : this.camera.y + 24 / this.camera.zoom;
    const added = layoutPages(pages, cx, top);
    this.lastEvent = 'pages';
    this.select([]);
    this.commit(added.map((el) => this.scene.add(el)));
    this.animateTo(fitBounds(boundsOf(added[0]), this.width, this.height, 16, 1.5));
  }

  /** Choose what the next touch does. Takes effect from the next stroke. */
  setTool(tool: ToolConfig): void {
    if (this.viewOnly && tool.type !== 'hand' && tool.type !== 'laser') return;
    if (tool.type !== 'pen') this.closeWords();
    this.tool = tool;
    // A selection only makes sense while the lasso is in hand.
    if (tool.type !== 'lasso' && this.selection.length > 0) this.select([]);
    if (this.lastMouse) this.mouseHover(this.lastMouse.x, this.lastMouse.y);
    else this.refreshCursor();
  }

  setPaper(paper: Paper): void {
    if (this.viewOnly) return;
    const before = this.paper;
    const was = activePages(before);
    const now = activePages(paper);
    if (was && now && this.layoutChanged(was, now)) {
      this.relayoutPages(before, paper);
      return;
    }
    this.paper = paper;
    this.pageCountCache = null;
    this.syncState();
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
    this.persist('meta');
    if (this.editing) this.layoutEditor();
  }

  undo(): void {
    if (this.busy() || this.viewOnly) return;
    this.commitEditing();
    this.finishTweens();
    this.closeWords();
    if (this.history.undo(this.scene, this.restorePaper)) {
      this.select([]);
      this.afterDocChange();
    }
  }

  redo(): void {
    if (this.busy() || this.viewOnly) return;
    this.commitEditing();
    this.finishTweens();
    this.closeWords();
    if (this.history.redo(this.scene, this.restorePaper)) {
      this.select([]);
      this.afterDocChange();
    }
  }

  /** Bring all content into view, or return to the origin if the note is empty. */
  /** Zoom in (factor > 1) or out about the middle of the view, as the zoom buttons do. */
  zoomBy(factor: number): void {
    const next = zoomAt(
      this.camera,
      this.midX(),
      this.insets.top + (this.height - this.insets.top - this.insets.bottom) / 2,
      factor,
    );
    const setup = this.pages();
    this.animateTo(setup ? this.pagesView(setup, next) : next, 180);
  }

  /** Zoom to a level (1 is 100%) about the middle of the view. */
  zoomTo(zoom: number): void {
    this.zoomBy(zoom / this.camera.zoom);
  }

  /** Fit what is selected on screen (everything, when nothing is). */
  fitSelection(): void {
    const b = unionBounds(this.selected());
    if (!b) return this.fitContent();
    const target = fitBounds(b, this.width, this.height);
    const setup = this.pages();
    this.animateTo(setup ? this.pagesView(setup, target) : target);
  }

  /**
   * Only look: the board can be moved about, zoomed and pointed at with the laser, but
   * nothing on it can be changed from this device.
   */
  setViewOnly(on: boolean): void {
    this.viewOnly = on;
    if (!on) return;
    this.commitEditing();
    this.select([]);
    if (this.tool.type !== 'hand' && this.tool.type !== 'laser') this.tool = { type: 'hand' };
    this.refreshCursor();
  }

  /** A picture arrived from another device: draw again, so it shows where it was missing. */
  assetArrived(): void {
    this.sceneDirty = true;
    this.requestFrame();
  }

  /**
   * A change made on another device in a live session: applied as it came, outside this
   * device's undo, then drawn and saved like any other change.
   */
  applyRemote(c: Change): void {
    const next = applyChange(this.scene.elements, c);
    const els = this.scene.elements;
    els.length = 0;
    for (const el of next) els.push(el);
    if (c.paper) {
      this.paper = c.paper;
      this.request('paper');
    }
    const gone = new Set(c.removes);
    if (this.selection.some((id) => gone.has(id))) this.select(this.selection.filter((id) => !gone.has(id)));
    else if (this.selection.length) this.refreshFrame();
    this.afterDocChange();
    if (c.paper) this.persist('meta');
  }

  /** Outline where another device changed the note (or stop, with null). */
  setMarks(marks: { changed: Bounds[]; removed: Bounds[] } | null): void {
    this.marks = marks && (marks.changed.length || marks.removed.length) ? { ...marks, current: -1 } : null;
    this.liveDirty = true;
    this.requestFrame();
  }

  /** How many changes are outlined. */
  markCount(): number {
    return this.marks ? this.marks.changed.length + this.marks.removed.length : 0;
  }

  /** Fly to one outlined change (changed areas first, then removed ones) and light it up. */
  goToMark(i: number): void {
    const m = this.marks;
    if (!m) return;
    const all = [...m.changed, ...m.removed];
    const b = all[i];
    if (!b) return;
    this.marks = { ...m, current: i };
    const pad = Math.max(40, Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.2);
    const target = fitBounds(
      { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad },
      this.width,
      this.height,
      24,
      1.5,
    );
    const setup = this.pages();
    this.animateTo(setup ? this.pagesView(setup, target) : target);
    this.liveDirty = true;
    this.requestFrame();
  }

  /**
   * Look for typed text in the note (or stop, with null or nothing to look for): every
   * match is lit, and the first is shown. Returns how many there are.
   */
  find(query: string | null): number {
    if (!query || !query.trim()) {
      this.finding = null;
    } else {
      this.finding = { query, matches: [], current: 0 };
      this.refind();
    }
    this.liveDirty = true;
    this.requestFrame();
    this.syncState();
    if (this.finding?.matches.length) this.findGo(0);
    return this.finding?.matches.length ?? 0;
  }

  /** Show one match (counting round from the last to the first), moving the view only if it is out of sight. */
  findGo(i: number): void {
    const f = this.finding;
    if (!f || f.matches.length === 0) return;
    const n = f.matches.length;
    const current = ((i % n) + n) % n;
    this.finding = { ...f, current };
    const b = f.matches[current].bounds;
    const cam = this.camera;
    const view = {
      minX: cam.x,
      minY: cam.y,
      maxX: cam.x + this.width / cam.zoom,
      maxY: cam.y + this.height / cam.zoom,
    };
    // Room for the controls round the edges of the screen.
    const m = 72 / cam.zoom;
    const inView =
      b.minX >= view.minX + m && b.maxX <= view.maxX - m && b.minY >= view.minY + m && b.maxY <= view.maxY - m;
    if (!inView) {
      // Centred, keeping the zoom unless the match would not fit.
      const zoom = Math.min(cam.zoom, (this.width * 0.8) / Math.max(1, b.maxX - b.minX));
      const target = {
        zoom,
        x: (b.minX + b.maxX) / 2 - this.width / 2 / zoom,
        y: (b.minY + b.maxY) / 2 - this.height / 2 / zoom,
      };
      const setup = this.pages();
      this.animateTo(setup ? this.pagesView(setup, target) : target);
    }
    this.liveDirty = true;
    this.requestFrame();
    this.syncState();
  }

  /** Every stretch of typed text in the note: text boxes, notes and table cells, for the checker. */
  typedTexts(): TextSpot[] {
    const out: TextSpot[] = [];
    for (const el of this.scene.elements) {
      if ((el.type === 'text' || el.type === 'sticky') && el.text.trim()) out.push({ id: el.id, text: el.text });
      else if (el.type === 'table')
        el.rows.forEach((row, r) =>
          row.forEach((c, k) => c?.text?.trim() && out.push({ id: el.id, cell: [r, k], text: c.text })),
        );
    }
    return out;
  }

  /** The spelling and grammar problems the checker found: drawn as wavy lines under the words. */
  setProblems(problems: TextProblem[]): void {
    this.problems = problems;
    this.placeSquiggles();
    this.lightField();
    this.requestFrame();
  }

  /** The problem last tapped, and where on screen, after a 'spelling' request. */
  spellingTapped(): { problem: TextProblem; x: number; y: number } | null {
    return this.spellingTap;
  }

  /**
   * Put a correction in: the problem's words replaced, keeping their style, as one undo
   * step. Nothing happens if the text has changed since it was checked.
   */
  fixProblem(problem: TextProblem, replacement: string): boolean {
    const el = this.scene.byId(problem.id);
    if (!el || this.isLocked(el) || textOf(el, problem.cell) !== problem.text) return false;
    this.commitEditing();
    if (el.type === 'table' && problem.cell) {
      const [r, c] = problem.cell;
      const cell = el.rows[r][c];
      const fixed = replaceRange(cell.text, cell.marks, problem.start, problem.end, replacement);
      const typed = setCellText(el, r, c, fixed.text).table;
      typed.rows[r][c] = { ...typed.rows[r][c], marks: fixed.marks };
      if (!fixed.marks) delete typed.rows[r][c].marks;
      const inkBefore = this.tableInk(el.id);
      const next = this.fitTable(typed);
      this.applyTable(el, next);
      this.commit(this.tablePatches(el, next, inkBefore));
    } else if (el.type === 'text' || el.type === 'sticky') {
      const fixed = replaceRange(el.text, el.marks, problem.start, problem.end, replacement);
      let next: SceneElement = { ...el, text: fixed.text, marks: fixed.marks };
      if (!fixed.marks) delete (next as { marks?: unknown }).marks;
      if (el.type === 'text') {
        // The box grows or shrinks from its top-left corner, as typing makes it.
        const box = layoutText({ ...el, text: fixed.text, marks: fixed.marks }, canvasMeasure);
        const [left, top] = boxCorners(el)[0];
        const cos = Math.cos(el.rotation);
        const sin = Math.sin(el.rotation);
        next = {
          ...next,
          w: box.w,
          h: box.h,
          cx: left + (box.w / 2) * cos - (box.h / 2) * sin,
          cy: top + (box.w / 2) * sin + (box.h / 2) * cos,
        } as SceneElement;
      }
      const patch = this.scene.replace(el, next);
      if (patch) this.commit([patch]);
    } else return false;
    this.lastEvent = 'spelling fix';
    this.spellingTap = null;
    this.refreshFrame();
    this.afterDocChange();
    return true;
  }

  fitContent(): void {
    // On pages, fit the width of the page in view.
    const setup = this.pages();
    if (setup) {
      this.animateTo(this.pageCamera(setup, this.pageInView()?.index ?? 0));
      return;
    }
    const b = unionBounds(this.scene.elements);
    const target = b ? fitBounds(b, this.width, this.height) : { x: 0, y: 0, zoom: 1 };
    this.animateTo(target);
  }

  /** Put a picture in the middle of the view and select it, ready to move or resize. */
  insertImage(
    assetId: string,
    picture: CanvasImageSource,
    width: number,
    height: number,
    at?: { x: number; y: number },
  ): void {
    this.commitEditing();
    this.assets.set(assetId, picture);
    const viewW = this.width / this.camera.zoom;
    const viewH = this.height / this.camera.zoom;
    const k = Math.min(1, (viewW * 0.7) / width, (viewH * 0.6) / height);
    // Pasted at a spot: its top-left there, kept inside the view where it can be.
    const corner = at ? screenToWorld(this.camera, at.x, at.y) : null;
    const left = corner ? Math.max(this.camera.x, Math.min(corner.x, this.camera.x + viewW - width * k)) : 0;
    const top = corner ? Math.max(this.camera.y, Math.min(corner.y, this.camera.y + viewH - height * k)) : 0;
    const el: ImageElement = {
      id: newId(),
      type: 'image',
      assetId,
      cx: corner ? left + (width * k) / 2 : this.camera.x + viewW / 2,
      cy: corner ? top + (height * k) / 2 : this.camera.y + viewH / 2,
      w: width * k,
      h: height * k,
      rotation: 0,
    };
    this.history.commit([this.scene.add(this.fitOnPage([el])[0])]);
    this.afterDocChange();
    this.select([el.id]);
    this.request('created');
  }
}
