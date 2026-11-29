/** Frames, arranging, grouping, locking, order and style: changes to what is selected. */
import { connectorsOf } from '../connectors';
import { flipElement, transformElement } from '../elements';
import { boundsOf, intersects, unionBounds } from '../geometry';
import { type Patch } from '../history';
import { frameFor, tightBounds } from '../select';
import { clipboardText, cloneElements, copyMarker, stashCopy } from '../clipboard';
import { type TextFont } from '../text';
import { newId, type Bounds, type SceneElement } from '../types';
import { PAGE_INSET, pageOf, pageRect } from '../pageSetup';
import { alignMoves, distributeMoves, stepOrder, tidyMoves, type AlignHow, type Move } from '../arrange';
import { frameOf, frameRect, isFrame, membersOf } from '../frames';
import { expandToGroups, inGroup, outOfGroup, unitsOf } from '../groups';
import { snapTargets, type SnapTargets } from '../snap';
import { setAll } from '../richText';
import { applyStyle, styleFrom, type StylePatch } from '../style';
import { fitBounds, screenToWorld } from '../viewport';
import type { EngineRequest } from '../engineTypes';
import { SelectingPart } from './selecting';

export abstract class FramingPart extends SelectingPart {
  // ── Frames ──────────────────────────────────────────────────────────────────

  protected hasFrameSelected(): boolean {
    return this.selection.some((id) => this.scene.byId(id)?.type === 'frame');
  }

  /** The frames on this note, in order, with their names and areas. */
  frames(): { id: string; name: string; rect: Bounds }[] {
    return this.scene.elements.filter(isFrame).map((f) => ({ id: f.id, name: f.name, rect: frameRect(f) }));
  }

  /** What is in a frame, to draw its picture in the list. */
  frameElements(id: string): SceneElement[] {
    const f = this.scene.byId(id);
    if (!f || f.type !== 'frame') return [];
    return [f, ...membersOf(f, this.scene.elements)];
  }

  /** Fly to a frame, fitting it on screen, and pick it. */
  goToFrame(id: string): void {
    const f = this.scene.byId(id);
    if (!f || f.type !== 'frame') return;
    const r = frameRect(f);
    const pad = Math.max(r.maxX - r.minX, r.maxY - r.minY) * 0.06;
    this.animateTo(
      fitBounds(
        { minX: r.minX - pad, minY: r.minY - pad, maxX: r.maxX + pad, maxY: r.maxY + pad },
        this.width,
        this.height,
      ),
    );
    this.select([id]);
    this.request('use-lasso');
  }

  /** The frame nearest the middle of the view, if any. */
  protected frameInView(): number {
    const frames = this.frames();
    const mid = screenToWorld(this.camera, this.width / 2, this.height / 2);
    let best = -1;
    let bestD = Infinity;
    frames.forEach((f, i) => {
      const d = Math.hypot((f.rect.minX + f.rect.maxX) / 2 - mid.x, (f.rect.minY + f.rect.maxY) / 2 - mid.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  /** On to the next frame, or back to the one before. */
  stepFrame(dir: 1 | -1): boolean {
    const frames = this.frames();
    if (frames.length === 0) return false;
    const at = this.frameInView();
    const next = Math.max(0, Math.min(frames.length - 1, at + dir));
    this.goToFrame(frames[next].id);
    return true;
  }

  /** Move a frame up or down the list (the list follows the order frames lie in). */
  moveFrame(id: string, dir: 1 | -1): void {
    const frames = this.scene.elements.filter(isFrame);
    const i = frames.findIndex((f) => f.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= frames.length) return;
    const a = frames[i];
    const b = frames[j];
    const ia = this.scene.elements.indexOf(a);
    const ib = this.scene.elements.indexOf(b);
    // Swap the two frames' places in the stack.
    const patches: Patch[] = [];
    const first = ia < ib ? a : b;
    const second = ia < ib ? b : a;
    const lo = Math.min(ia, ib);
    const hi = Math.max(ia, ib);
    const r2 = this.scene.remove(second);
    const r1 = this.scene.remove(first);
    if (r2) patches.push(r2);
    if (r1) patches.push(r1);
    patches.push(this.scene.insert(second, lo));
    patches.push(this.scene.insert(first, hi));
    this.commit(patches);
  }

  /** Which frame's name is to be changed (after a double tap on it). */
  frameToRename(): { id: string; name: string } | null {
    const f = this.frameToName ? this.scene.byId(this.frameToName) : null;
    return f && f.type === 'frame' ? { id: f.id, name: f.name } : null;
  }

  renameFrame(id: string, name: string): void {
    const f = this.scene.byId(id);
    const clean = name.trim();
    if (!f || f.type !== 'frame' || !clean || clean === f.name) return;
    const p = this.scene.replace(f, { ...f, name: clean });
    if (p) this.commit([p]);
    this.refreshFrame();
  }

  /** Take the selected frames away and leave what was in them where it is. */
  removeFramesKeepContents(): void {
    const patches: Patch[] = [];
    for (const el of this.selected()) {
      if (el.type !== 'frame') continue;
      const p = this.scene.remove(el);
      if (p) patches.push(p);
    }
    this.select([]);
    this.commit(patches);
  }

  /** Turn snapping to other things on or off. */
  setSnapping(on: boolean): void {
    this.snapping = on;
  }

  /** Whether dragging a line's end onto something attaches it there (the line tool's Connect). */
  setConnecting(on: boolean): void {
    this.connectOn = on;
  }

  /** What things other than these can snap to: the edges and middles of what is in view, and the pages. */
  protected snapTargetsBesides(moving: readonly SceneElement[]): SnapTargets {
    const skip = new Set(moving.map((el) => el.id));
    // Connectors attached to what moves go with it: nothing to line up with.
    for (const c of connectorsOf(this.scene.elements, skip)) skip.add(c.id);
    const view = {
      minX: this.camera.x,
      minY: this.camera.y,
      maxX: this.camera.x + this.width / this.camera.zoom,
      maxY: this.camera.y + this.height / this.camera.zoom,
    };
    const others: Bounds[] = [];
    for (const el of this.scene.elements) {
      if (skip.has(el.id) || (el.type === 'stroke' && el.anchor)) continue;
      if (!intersects(boundsOf(el), view)) continue;
      const b = tightBounds([el]);
      if (b) others.push(b);
    }
    const extra: SnapTargets = { xs: [], ys: [] };
    const setup = this.pages();
    if (setup) {
      for (const r of this.pageRects()) {
        if (!intersects(r, view)) continue;
        const inner = {
          minX: r.minX + PAGE_INSET,
          minY: r.minY + PAGE_INSET,
          maxX: r.maxX - PAGE_INSET,
          maxY: r.maxY - PAGE_INSET,
        };
        for (const x of [inner.minX, (r.minX + r.maxX) / 2, inner.maxX])
          extra.xs.push({ at: x, lo: r.minY, hi: r.maxY });
        for (const y of [inner.minY, (r.minY + r.maxY) / 2, inner.maxY])
          extra.ys.push({ at: y, lo: r.minX, hi: r.maxX });
      }
    }
    return snapTargets(others, extra);
  }

  /** The selection in the units that move together: each group once, each loose thing alone. */
  protected selectedUnits(): SceneElement[][] {
    return unitsOf(this.selected().filter((el) => !(el.type === 'stroke' && el.anchor)));
  }

  /** Move each unit by its own amount, as one undo step (handwriting in tables comes along). */
  protected moveUnits(units: SceneElement[][], moves: Move[]): void {
    const patches: Patch[] = [];
    units.forEach((unit, i) => {
      const m = moves[i];
      if (!m || (Math.abs(m.dx) < 1e-6 && Math.abs(m.dy) < 1e-6)) return;
      const sim = { ox: 0, oy: 0, scale: 1, rotation: 0, dx: m.dx, dy: m.dy };
      for (const el of this.withTableInk(unit)) {
        const p = this.scene.replace(el, transformElement(el, sim));
        if (p) patches.push(p);
      }
    });
    if (patches.length === 0) return;
    this.commit(patches);
    this.refreshFrame();
  }

  /**
   * Line the selection up: left edges, middles, right edges, tops, middles or bottoms.
   * One thing on its own lines up with its page (on a pages note).
   */
  alignSelection(how: AlignHow): void {
    if (this.state.selection?.locked) return;
    const units = this.selectedUnits();
    const boxes = units.map((u) => tightBounds(u)!);
    let within: Bounds | undefined;
    if (units.length === 1) {
      const setup = this.pages();
      if (!setup) return;
      const r = pageRect(setup, pageOf(setup, this.pageTotal(setup), boxes[0]));
      within = {
        minX: r.minX + PAGE_INSET,
        minY: r.minY + PAGE_INSET,
        maxX: r.maxX - PAGE_INSET,
        maxY: r.maxY - PAGE_INSET,
      };
    }
    this.moveUnits(units, alignMoves(boxes, how, within));
  }

  /** Space the selection out evenly, across or down (three or more). */
  distributeSelection(axis: 'x' | 'y'): void {
    if (this.state.selection?.locked) return;
    const units = this.selectedUnits();
    if (units.length < 3) return;
    this.moveUnits(
      units,
      distributeMoves(
        units.map((u) => tightBounds(u)!),
        axis,
      ),
    );
  }

  /** Tidy the selection into an even grid, in reading order. */
  tidySelection(): void {
    if (this.state.selection?.locked) return;
    const units = this.selectedUnits();
    if (units.length < 2) return;
    this.moveUnits(
      units,
      tidyMoves(
        units.map((u) => tightBounds(u)!),
        16 / Math.max(0.25, Math.min(1, this.camera.zoom)),
      ),
    );
  }

  /** Mirror the selection across or down, about its middle. */
  flipSelection(axis: 'x' | 'y'): void {
    if (this.state.selection?.locked) return;
    const els = this.withContents(this.selected());
    const b = tightBounds(els);
    if (!b) return;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const patches: Patch[] = [];
    for (const el of els) {
      const p = this.scene.replace(el, flipElement(el, axis, cx, cy));
      if (p) patches.push(p);
    }
    this.commit(patches);
    this.refreshFrame();
  }

  /** Group the selection: from now on it is picked and moved as one. */
  groupSelection(): void {
    if (this.state.selection?.locked || this.selectedUnits().length < 2) return;
    const gid = newId();
    this.updateSelected((el) => (el.type === 'stroke' && el.anchor ? el : inGroup(el, gid)));
    this.lastEvent = 'group';
  }

  /** Take the selection out of its outermost groups. */
  ungroupSelection(): void {
    if (this.state.selection?.locked) return;
    this.enteredGroup = null;
    this.updateSelected((el) => outOfGroup(el));
    this.lastEvent = 'ungroup';
  }

  /** Lock the selection, or unlock it if it is locked. */
  toggleLock(): void {
    if (this.selection.length === 0) return;
    this.setSelectionLocked(!this.state.selection?.locked);
  }

  /**
   * Copy (or cut) the selection: it is kept to paste back, and the text it carries is
   * returned for the system clipboard. Null when nothing is selected.
   */
  copySelection(cut = false): string | null {
    const els = this.withContents(this.selected());
    if (els.length === 0) return null;
    const text = clipboardText(els) || copyMarker(this.selection.length);
    stashCopy(els, text.replace(/\r\n?/g, '\n'));
    if (cut && !this.state.selection?.locked) this.deleteSelection();
    return text;
  }

  /**
   * Put copied things on the page: where the mouse is (or a given screen point), else
   * just beside where they came from, or in the middle of the view if that is off screen.
   */
  pasteElements(els: readonly SceneElement[], at?: { x: number; y: number }): void {
    const b = unionBounds(els);
    if (!b) return;
    this.commitEditing();
    const mid = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    const view = {
      minX: this.camera.x,
      minY: this.camera.y,
      maxX: this.camera.x + this.width / this.camera.zoom,
      maxY: this.camera.y + this.height / this.camera.zoom,
    };
    const spot = at ?? this.lastMouse ?? (intersects(b, view) ? null : { x: this.midX(), y: this.height / 2 });
    let dx = 24 / this.camera.zoom;
    let dy = dx;
    if (spot) {
      const w = screenToWorld(this.camera, spot.x, spot.y);
      dx = w.x - mid.x;
      dy = w.y - mid.y;
    }
    const placed = this.fitOnPage(cloneElements(els, dx, dy).copies);
    this.commit(placed.map((el) => this.scene.add(el)));
    this.lastEvent = 'pasted';
    this.select(placed.filter((el) => !(el.type === 'stroke' && el.anchor)).map((el) => el.id));
    this.request('created');
  }

  bringToFront(): void {
    const patches: Patch[] = [];
    for (const el of this.selected()) {
      const p = this.scene.remove(el);
      if (p) patches.push(p, this.scene.add(el));
    }
    this.commit(patches);
  }

  sendToBack(): void {
    const patches: Patch[] = [];
    // Last one first, each to the very bottom, so they keep their order among themselves.
    for (const el of this.selected().reverse()) {
      const p = this.scene.remove(el);
      if (p) patches.push(p, this.scene.insert(el, 0));
    }
    this.commit(patches);
  }

  /** Move the selection one step towards the front: just above the next thing over it. */
  bringForward(): void {
    this.reorder(1);
  }

  /** Move the selection one step towards the back. */
  sendBackward(): void {
    this.reorder(-1);
  }

  protected reorder(dir: 1 | -1): void {
    const els = this.withTableInk(this.selected());
    if (els.length === 0) return;
    const ids = new Set(els.map((el) => el.id));
    const order = this.scene.elements.map((el) => el.id);
    const next = stepOrder(order, ids, dir);
    if (next.every((id, i) => id === order[i])) return;
    const patches: Patch[] = [];
    const moving = this.scene.elements.filter((el) => ids.has(el.id));
    for (const el of moving) {
      const p = this.scene.remove(el);
      if (p) patches.push(p);
    }
    // Put back in order from the bottom up, each at its new place.
    const byId = new Map(moving.map((el) => [el.id, el]));
    next.forEach((id, i) => {
      const el = byId.get(id);
      if (el) patches.push(this.scene.insert(el, i));
    });
    this.commit(patches);
  }

  setSelectionLocked(locked: boolean): void {
    if (locked) {
      this.updateSelected((el) => ({ ...el, locked: true }));
      return;
    }
    // Something held by a locked frame comes free only with its frame: unlocking it
    // unlocks that frame too, in the same step.
    const frames = this.scene.elements.filter(isFrame);
    const holders = new Set<string>();
    for (const el of this.selected()) {
      const f = frameOf(el, frames);
      if (f?.locked) holders.add(f.id);
    }
    const patches: Patch[] = [];
    for (const el of this.scene.elements) {
      if (!el.locked || !(this.selection.includes(el.id) || holders.has(el.id))) continue;
      const p = this.scene.replace(el, { ...el, locked: undefined });
      if (p) patches.push(p);
    }
    this.commit(patches);
    this.refreshFrame();
  }

  /** Recolour the selection. Notes take paper colours; everything else takes ink colours. */
  recolorSelection(color: string): void {
    this.setStyle(this.state.selection?.allSticky ? { noteColor: color } : { color });
  }

  /** Finish typing in a text box, note or table cell. */
  stopEditing(): void {
    this.commitEditing();
  }

  /** Fill the selected tables with a background (a key from table/fill.ts), as one undo step. */
  setTableFill(fill: string): void {
    this.updateSelected((el) => (el.type === 'table' ? { ...el, fill } : el));
  }

  /**
   * Restyle what is selected, as one undo step: each thing takes the parts of the patch
   * that mean something for it. Text boxes are re-measured (top-left kept), tables refit.
   */
  setStyle(patch: StylePatch): void {
    if (this.editing && !this.editing.cell && (patch.block || patch.callout)) {
      if (patch.block) this.formatBlock(patch.block);
      if (patch.callout) this.setCallout(patch.callout);
      return;
    }
    this.updateSelected((el) => {
      const next = applyStyle(el, patch);
      if (patch.mark && next.type === 'table') {
        const { key, on } = patch.mark;
        return this.fitTable({
          ...next,
          rows: next.rows.map((row) =>
            row.map((cell) => (cell.text ? { ...cell, marks: setAll(cell.text, cell.marks, key, on) } : cell)),
          ),
        });
      }
      if (next === el) return el;
      if (next.type === 'text' && el.type === 'text') return this.refitText(next, el);
      if (next.type === 'table') return this.fitTable(next);
      return next;
    });
  }

  /** Change the font, weight or size of selected text and notes. */
  setTextStyle(patch: { font?: TextFont; weight?: number; fontSize?: number }): void {
    this.setStyle(patch);
  }

  /** Keep the look of the (first) selected thing, to paste onto others. */
  copyStyle(): boolean {
    const el = this.selected().find((e) => !(e.type === 'stroke' && e.anchor));
    if (!el) return false;
    this.copiedStyle = styleFrom(el);
    return true;
  }

  /** Give the selection the look copied last. */
  pasteStyle(): boolean {
    if (!this.copiedStyle || this.selection.length === 0 || this.state.selection?.locked) return false;
    this.setStyle(this.copiedStyle);
    return true;
  }

  hasCopiedStyle(): boolean {
    return !!this.copiedStyle;
  }

  protected updateSelected(change: (el: SceneElement) => SceneElement): void {
    const patches: Patch[] = [];
    for (const el of this.selected()) {
      const next = change(el);
      if (next === el) continue;
      const p = this.scene.replace(el, next);
      if (p) patches.push(p);
    }
    this.commit(patches);
    this.refreshFrame();
  }

  protected selected(): SceneElement[] {
    const ids = new Set(this.selection);
    return this.scene.elements.filter((el) => ids.has(el.id));
  }

  protected select(ids: string[]): void {
    const g = this.enteredGroup;
    if (g && !ids.some((id) => this.scene.byId(id)?.groupIds?.includes(g))) this.enteredGroup = null;
    this.selection = ids;
    this.refreshFrame();
  }

  /** What picking a thing selects: its whole outermost group, unless that group was stepped into. */
  protected pickIds(hit: SceneElement): string[] {
    const id = hit.type === 'stroke' && hit.anchor ? hit.anchor.table : hit.id;
    return expandToGroups([id], this.scene.elements, this.enteredGroup);
  }

  protected refreshFrame(): void {
    const els = this.selected();
    this.selection = els.map((el) => el.id);
    this.frame = frameFor(els);
    this.liveDirty = true;
    this.requestFrame();
    this.syncState();
  }

  protected commit(patches: Patch[], keepTweens = false): void {
    if (patches.length === 0) return;
    if (this.viewOnly) {
      // Looking only: whatever slipped through is put straight back.
      for (let i = patches.length - 1; i >= 0; i--) {
        const p = patches[i];
        if (p.op === 'paper') this.paper = p.before;
        else this.scene.revert(p);
      }
      this.sceneDirty = true;
      this.liveDirty = true;
      this.requestFrame();
      return;
    }
    if (!keepTweens) this.finishTweens();
    this.history.commit(this.withConnectors(patches));
    this.afterDocChange();
  }

  protected request(req: EngineRequest): void {
    for (const fn of this.requestListeners) fn(req);
  }

  /** A pen or finger is down, or something is being drawn, moved or typed: not a moment to save. */
  isBusy(): boolean {
    return this.busy() || this.arbiter.mode !== 'idle' || this.downIds.size > 0;
  }

  /** True while a touch is in the middle of drawing, erasing or moving something. */
  protected busy(): boolean {
    return !!(this.live || this.erasing || this.transforming || this.shapeDraft || this.lasso);
  }
}
