/** What is picked and what can be done to it, shapes as they are dragged out, and the eraser. */
import { inQuad } from '../spelling';
import {
  attachAt,
  attachTo,
  connectorsOf,
  followTargets,
  releaseStray,
  sideFacing,
  SIDES,
  sidePoint,
} from '../connectors';
import { boxBetween, endsOf } from '../route';
import { isLineKind } from '../shapeGeometry';
import { hitElement, lassoHits, transformBox, transformElement, type Similarity } from '../elements';
import { boundsOf, intersects } from '../geometry';
import { type Patch } from '../history';
import { cellAt, layoutTable } from '../table/layout';
import { frameFor, HANDLE_REACH, handleAt, snapAngle, stepAngle, tightBounds, type Handle } from '../select';
import { cornerScale, HANDLE_DIR, handlePoint, isCorner, resizeBox, stretchable } from '../resize';
import { cloneElements } from '../clipboard';
import { canvasMeasure, layoutText, stickyScale } from '../text';
import { erasePartial, strokeHit } from '../tools/eraser';
import {
  newId,
  type Attach,
  type Bounds,
  type SceneElement,
  type ShapeElement,
  type TextElement,
  type ToolConfig,
} from '../types';
import { expandToGroups, outerGroupOf } from '../groups';
import { snapBox, snapPoint } from '../snap';
import { screenToWorld, worldToScreen } from '../viewport';
import { CONNECT_REACH, SNAP_PX, DOUBLE_TAP_MS, shapeLook, type Transforming } from './shared';
import { ViewPart } from './view';

export abstract class SelectingPart extends ViewPart {
  // ── Selection actions ───────────────────────────────────────────────────────

  clearSelection(): void {
    this.select([]);
  }

  deleteSelection(): void {
    const patches: Patch[] = [];
    for (const el of this.withContents(this.selected())) {
      const p = this.scene.remove(el);
      if (p) patches.push(p);
    }
    this.select([]);
    this.commit(patches);
  }

  duplicateSelection(): void {
    const offset = 24 / this.camera.zoom;
    const { copies, ids } = cloneElements(this.withContents(this.selected()), offset, offset);
    const patches = this.fitOnPage(copies).map((copy) => this.scene.add(copy));
    this.commit(patches);
    this.select(this.selection.map((id) => ids.get(id)).filter((id): id is string => !!id));
  }

  /**
   * Everything, locked things too, so all of it can be unlocked at once (handwriting in
   * tables comes with its table).
   */
  selectAll(): void {
    this.commitEditing();
    this.select(this.scene.elements.filter((el) => !(el.type === 'stroke' && el.anchor)).map((el) => el.id));
    if (this.selection.length > 0) this.request('use-lasso');
  }

  /** Move the selection by a few screen pixels, as the arrow keys do. */
  nudgeSelection(dx: number, dy: number): void {
    const els = this.withContents(this.selected());
    if (els.length === 0 || this.state.selection?.locked) return;
    const move = { ox: 0, oy: 0, scale: 1, rotation: 0, dx: dx / this.camera.zoom, dy: dy / this.camera.zoom };
    const moved = this.fitOnPage(els.map((el) => transformElement(el, move)));
    const patches: Patch[] = [];
    els.forEach((el, i) => {
      const p = this.scene.replace(el, moved[i]);
      if (p) patches.push(p);
    });
    this.commit(patches);
    this.refreshFrame();
  }

  /** Start typing in the one selected text box, note or table. */
  editSelected(): void {
    if (this.selection.length !== 1) return;
    const el = this.scene.byId(this.selection[0]);
    if (!el || this.isLocked(el)) return;
    if (el.type === 'text' || el.type === 'sticky') this.startEditing(el, false);
    else if (el.type === 'table') {
      const cell: [number, number] =
        this.activeCell?.id === el.id ? [this.activeCell.row, this.activeCell.col] : [0, 0];
      this.startEditing(el, false, cell);
    }
  }

  // ── Shapes ──────────────────────────────────────────────────────────────────

  protected makeShape(
    kind: ShapeElement['kind'],
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    color: string,
    size: number,
    /** Shift: a square or circle, or a line in 15° steps. */
    constrain = false,
  ): ShapeElement {
    const base = { id: newId(), type: 'shape' as const, kind, color, size };
    if (kind === 'line' || kind === 'arrow') {
      const length = Math.hypot(x1 - x0, y1 - y0);
      const raw = Math.atan2(y1 - y0, x1 - x0);
      const angle = length > 0 ? (constrain ? stepAngle(raw) : snapAngle(raw)) : 0;
      // Snapping the angle swings the far end; the start stays where the finger landed.
      return {
        ...base,
        cx: x0 + (Math.cos(angle) * length) / 2,
        cy: y0 + (Math.sin(angle) * length) / 2,
        w: length,
        h: 0,
        rotation: angle,
      };
    }
    if (constrain) {
      const side = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      x1 = x0 + Math.sign(x1 - x0 || 1) * side;
      y1 = y0 + Math.sign(y1 - y0 || 1) * side;
    }
    return {
      ...base,
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      w: Math.abs(x1 - x0),
      h: Math.abs(y1 - y0),
      rotation: 0,
    };
  }

  // ── Selection ───────────────────────────────────────────────────────────────

  protected tapSelect(x: number, y: number, t: number): void {
    // Shift-clicking was dealt with as the mouse went down.
    if (this.downKind === 'mouse' && this.keys.shift) return;
    if (this.ghostAt(x, y)) return this.addPage();
    // A to-do's box ticks with a tap, without opening its text.
    if (this.tickTodoAt(x, y)) return;
    const header = this.headerAt(x, y);
    if (header !== null && !this.topmostAt(x, y)) {
      this.headerEdit = header;
      this.request('header-edit');
      return;
    }
    const hit = this.topmostAt(x, y);
    if (!hit) {
      this.lastEvent = 'deselect';
      this.select([]);
      // A double click on empty paper with Select starts a text box there, as in Excalidraw.
      const s = worldToScreen(this.camera, x, y);
      const c = this.lastEmptyClick;
      const again =
        this.downKind === 'mouse' &&
        this.tool.type === 'lasso' &&
        t - c.t < DOUBLE_TAP_MS &&
        Math.hypot(s.x - c.x, s.y - c.y) < 12;
      this.lastEmptyClick = { x: s.x, y: s.y, t: again ? 0 : t };
      if (again && this.onAPage(x, y)) this.quickText(s.x, s.y);
      return;
    }
    const again = this.lastTap.id === hit.id && t - this.lastTap.t < DOUBLE_TAP_MS;
    this.lastTap = { id: hit.id, t };
    this.lastEvent = 'select';
    if (hit.type === 'table') {
      const cell = cellAt(hit, layoutTable(hit, canvasMeasure), x, y);
      if (cell) this.activeCell = { id: hit.id, row: cell[0], col: cell[1] };
    }
    if (again && hit.type === 'frame' && !this.isLocked(hit)) {
      this.select([hit.id]);
      this.frameToName = hit.id;
      this.request('frame-name');
      return;
    }
    const outer = outerGroupOf(hit);
    if (again && outer && outer !== this.enteredGroup) {
      // A second tap on a group steps into it: its members are picked one at a time.
      this.select(this.pickIds(hit));
      this.enteredGroup = outer;
      this.select([hit.id]);
      this.lastEvent = 'into the group';
      return;
    }
    this.select(this.pickIds(hit));
    // A tap on an underlined word offers its fixes (a second tap still types).
    if (!again && this.tapProblem(x, y, hit.id)) return;
    const locked = this.isLocked(hit);
    if (again && !locked && (hit.type === 'text' || hit.type === 'sticky')) {
      this.startEditing(hit, false);
    } else if (again && !locked && hit.type === 'table' && this.activeCell) {
      this.startEditing(hit, false, [this.activeCell.row, this.activeCell.col]);
    }
  }

  /** A tap on a spelling or grammar problem's wavy line: say which, for the interface to offer fixes. */
  protected tapProblem(x: number, y: number, id: string): boolean {
    const s = this.squiggles.find((sq) => sq.id === id && sq.quads.some((q) => inQuad(q, x, y)));
    if (!s) return false;
    const at = worldToScreen(this.camera, x, y);
    this.spellingTap = { problem: s.problem, x: at.x, y: at.y };
    this.lastEvent = 'spelling';
    this.request('spelling');
    return true;
  }

  /**
   * A click with another tool that lands on a note, picture, text box, shape or table:
   * pick it and hand over Select, so moving it needs no trip to the toolbar. Ink, frames
   * and locked things (such as PDF pages) are for writing on, so they are left alone.
   */
  protected pickOnClick(x: number, y: number): boolean {
    const hit = this.topmostAt(x, y);
    if (!hit || hit.type === 'stroke' || hit.type === 'frame' || this.isLocked(hit)) return false;
    this.lastEvent = 'click to select';
    if (hit.type === 'table') {
      const cell = cellAt(hit, layoutTable(hit, canvasMeasure), x, y);
      if (cell) this.activeCell = { id: hit.id, row: cell[0], col: cell[1] };
    }
    this.select(this.pickIds(hit));
    this.request('use-lasso');
    return true;
  }

  protected lassoSelect(loop: number[]): void {
    // Locked things are taken too, so they can be unlocked; they just don't move.
    const ids = this.scene.elements.filter((el) => lassoHits(el, loop)).map((el) => el.id);
    this.lastEvent = `lasso (${ids.length})`;
    this.select(expandToGroups(ids, this.scene.elements, this.enteredGroup));
  }

  protected transformTo(x: number, y: number): void {
    const t = this.transforming;
    if (!t) return;
    if (t.mode === 'start' || t.mode === 'end') return this.dragLineEnd(t, x, y);
    const o = t.frame0;
    let sim: Similarity;
    if (t.mode === 'move') {
      let dx = x - t.startX;
      let dy = y - t.startY;
      this.guides = [];
      if (t.snap && t.bounds0 && !this.keys.ctrl) {
        const b = t.bounds0;
        const snapped = snapBox(
          { minX: b.minX + dx, minY: b.minY + dy, maxX: b.maxX + dx, maxY: b.maxY + dy },
          t.snap,
          SNAP_PX / this.camera.zoom,
        );
        dx += snapped.dx;
        dy += snapped.dy;
        this.guides = snapped.guides;
      }
      sim = { ox: 0, oy: 0, scale: 1, rotation: 0, dx, dy };
    } else if (t.mode === 'rotate') {
      const turned = Math.atan2(y - o.cy, x - o.cx) - Math.atan2(t.startY - o.cy, t.startX - o.cx);
      const angle = this.keys.shift ? stepAngle(o.rotation + turned) : snapAngle(o.rotation + turned);
      sim = { ox: o.cx, oy: o.cy, scale: 1, rotation: angle - o.rotation, dx: 0, dy: 0 };
    } else {
      const one = t.originals.length === 1 ? t.originals[0] : null;
      if (one && one.type !== 'stroke' && stretchable(one)) {
        // A box, note or picture stretches; the press was a little off the handle (the
        // frame is padded), so that offset is kept. Pictures keep their shape unless Shift.
        const grab = handlePoint(o, t.mode);
        const keep = one.type === 'image' ? !this.keys.shift : this.keys.shift;
        let hx = x - (t.startX - grab.x);
        let hy = y - (t.startY - grab.y);
        this.guides = [];
        if (t.snap && o.rotation === 0 && !this.keys.ctrl) {
          const [ax, ay] = HANDLE_DIR[t.mode];
          const p = snapPoint(hx, hy, t.snap, SNAP_PX / this.camera.zoom, { x: ax !== 0, y: ay !== 0 });
          hx = p.x;
          hy = p.y;
          this.guides = p.guides;
        }
        const nb = resizeBox(o, t.mode, hx, hy, { keepAspect: keep, fromCentre: this.keys.alt });
        const next =
          one.type === 'sticky'
            ? { ...one, scale: stickyScale(one), cx: nb.cx, cy: nb.cy, w: nb.w, h: nb.h }
            : { ...one, cx: nb.cx, cy: nb.cy, w: nb.w, h: nb.h };
        this.scene.replace(t.current[0], next);
        t.current[0] = next;
        t.changed = true;
        this.frame = nb;
        this.followLive([next.id]);
        this.sceneDirty = true;
        this.liveDirty = true;
        this.requestFrame();
        return;
      }
      if (one && one.type === 'text' && (t.mode === 'e' || t.mode === 'w')) {
        // A text box's side sets the width its text wraps in; it grows down as it wraps.
        const grab = handlePoint(o, t.mode);
        const nb = resizeBox(o, t.mode, x - (t.startX - grab.x), y - (t.startY - grab.y), {
          keepAspect: false,
          fromCentre: this.keys.alt,
        });
        const width = Math.max(one.fontSize * 1.5, nb.w);
        const lay = layoutText({ ...one, width }, canvasMeasure);
        const down = (lay.h - o.h) / 2;
        const next: TextElement = {
          ...one,
          width,
          w: lay.w,
          h: lay.h,
          cx: nb.cx - Math.sin(o.rotation) * down,
          cy: nb.cy + Math.cos(o.rotation) * down,
        };
        this.scene.replace(t.current[0], next);
        t.current[0] = next;
        t.changed = true;
        this.frame = { cx: next.cx, cy: next.cy, w: next.w, h: next.h, rotation: next.rotation };
        this.followLive([next.id]);
        this.sceneDirty = true;
        this.liveDirty = true;
        this.requestFrame();
        return;
      }
      // Several things and a side handle: spread out or drawn together along that side's axis.
      if (!one && !isCorner(t.mode)) return this.spreadTo(t, x, y);
      // Everything else scales evenly from a corner, about the opposite one (Alt: the middle).
      if (!isCorner(t.mode)) return;
      const k = cornerScale(o, t.mode, { x: t.startX, y: t.startY }, { x, y }, this.keys.alt);
      sim = { ox: k.ox, oy: k.oy, scale: k.scale, rotation: 0, dx: 0, dy: 0 };
    }

    t.originals.forEach((original, i) => {
      const next = transformElement(original, sim);
      this.scene.replace(t.current[i], next);
      t.current[i] = next;
    });
    t.changed = true;
    this.followLive(t.current.map((el) => el.id));
    this.frame = transformBox(o, sim);
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
  }

  // ── Eraser ──────────────────────────────────────────────────────────────────

  protected moveCursor(x: number, y: number): void {
    if (this.tool.type !== 'eraser') return;
    this.cursor = { x, y, r: this.tool.radius / this.camera.zoom };
    this.liveDirty = true;
    this.requestFrame();
  }

  /** Erase along the eraser's path from (ax, ay) to (bx, by), in world units. Ink only. */
  protected eraseAlong(ax: number, ay: number, bx: number, by: number): void {
    const tool = this.tool;
    const session = this.erasing;
    if (tool.type !== 'eraser' || !session) return;

    const r = tool.radius / this.camera.zoom;
    let hit = false;

    if (tool.mode === 'stroke') {
      const els = this.scene.elements;
      const locked = this.locks();
      const box = {
        minX: Math.min(ax, bx) - r,
        minY: Math.min(ay, by) - r,
        maxX: Math.max(ax, bx) + r,
        maxY: Math.max(ay, by) + r,
      };
      for (let i = els.length - 1; i >= 0; i--) {
        const el = els[i];
        if (el.type !== 'stroke' || locked(el)) continue;
        if (!intersects(boundsOf(el), box) || !strokeHit(el, ax, ay, bx, by, r)) continue;
        const patch = this.scene.remove(el);
        if (patch) {
          session.patches.push(patch);
          hit = true;
        }
      }
    } else {
      // Step along the path in less than a radius at a time so a fast swipe leaves no gaps.
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (r * 0.5)));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        if (this.eraseAt(ax + (bx - ax) * t, ay + (by - ay) * t, r, session.patches)) hit = true;
      }
    }

    if (hit) {
      this.sceneDirty = true;
      this.requestFrame();
      this.syncState();
    }
  }

  /** Cut the eraser circle out of every stroke it touches, replacing each with its remains. */
  protected eraseAt(cx: number, cy: number, r: number, patches: Patch[]): boolean {
    const els = this.scene.elements;
    const locked = this.locks();
    const box = { minX: cx - r, minY: cy - r, maxX: cx + r, maxY: cy + r };
    let hit = false;
    for (let i = els.length - 1; i >= 0; i--) {
      const el = els[i];
      if (el.type !== 'stroke' || locked(el)) continue;
      if (!intersects(boundsOf(el), box)) continue;
      const remains = erasePartial(el, cx, cy, r);
      if (!remains) continue;
      const removed = this.scene.remove(el);
      if (!removed) continue;
      patches.push(removed);
      remains.forEach((piece, k) => patches.push(this.scene.insert(piece, i + k)));
      hit = true;
    }
    return hit;
  }

  protected finishErase(keep: boolean): void {
    const session = this.erasing;
    this.erasing = null;
    this.cursor = null;
    this.liveDirty = true;
    this.requestFrame();
    if (!session || session.patches.length === 0) return;

    if (keep) {
      this.lastEvent = 'erase';
      this.commit(session.patches);
    } else {
      for (let i = session.patches.length - 1; i >= 0; i--) this.scene.revert(session.patches[i]);
      this.sceneDirty = true;
      this.syncState();
    }
  }

  // ── Connectors ──────────────────────────────────────────────────────────────

  /**
   * Connectors attached to these things follow them now, as they are dragged or typed
   * into. How each was before is kept, so the change they make ends up in one undo step.
   */
  protected followLive(ids: Iterable<string>): void {
    const moved = new Set(ids);
    for (const c of connectorsOf(this.scene.elements, moved)) {
      const next = followTargets(c, (id) => this.scene.byId(id));
      if (next === c) continue;
      if (!this.connectorBefore.has(c.id)) this.connectorBefore.set(c.id, c);
      this.scene.replace(c, next);
    }
  }

  /** A drag that was only a tap: connectors moved along with it go back. */
  protected restoreLive(): void {
    for (const [id, before] of this.connectorBefore) {
      const now = this.scene.byId(id);
      if (now && now !== before) this.scene.replace(now, before);
    }
    this.connectorBefore.clear();
  }

  /**
   * The patches of a change, and the connectors it moves: those attached to what changed
   * follow it, those attached to what went let go, and a connector moved on its own lets
   * go of whatever did not move with it. All in the same undo step.
   */
  protected withConnectors(patches: Patch[]): Patch[] {
    const out = patches.slice();
    const changed = new Set<string>();
    const touched = new Set<string>();
    for (const p of out) {
      if (p.op === 'paper') continue;
      const el = p.op === 'update' ? p.after : p.el;
      touched.add(el.id);
      if (p.op !== 'remove') changed.add(el.id);
    }
    // A connector moved on its own lets go of whatever stayed put.
    out.forEach((p, i) => {
      if (p.op !== 'update' || p.after.type !== 'shape' || (!p.after.start && !p.after.end)) return;
      if (p.before.type !== 'shape') return;
      const was = endsOf(p.before);
      const now = endsOf(p.after);
      if (was.every((v, k) => Math.abs(v - now[k]) < 1e-6)) return;
      const released = releaseStray(p.after, (id) => this.scene.byId(id), changed);
      if (released === p.after) return;
      this.scene.replace(p.after, released);
      out[i] = { ...p, after: released };
    });
    // Connectors attached to what changed follow it.
    const handled = new Set<string>();
    for (const c of connectorsOf(this.scene.elements, touched)) {
      const next = followTargets(c, (id) => this.scene.byId(id));
      handled.add(c.id);
      if (next !== c) this.scene.replace(c, next);
      const own = out.findIndex((p) => p.op === 'update' && p.after.id === c.id);
      if (own >= 0) {
        const p = out[own] as Extract<Patch, { op: 'update' }>;
        out[own] = { ...p, after: next };
        continue;
      }
      const before = this.connectorBefore.get(c.id) ?? c;
      if (before !== next) out.push({ op: 'update', before, after: next });
    }
    // Any moved along live but settled back by now still need their step.
    for (const [id, before] of this.connectorBefore) {
      if (handled.has(id) || touched.has(id)) continue;
      const now = this.scene.byId(id);
      if (now && now !== before) out.push({ op: 'update', before, after: now });
    }
    this.connectorBefore.clear();
    return out;
  }

  /** The one line or arrow selected, if that is the selection. */
  protected singleLine(): ShapeElement | null {
    if (this.selection.length !== 1) return null;
    const el = this.scene.byId(this.selection[0]);
    return el && el.type === 'shape' && isLineKind(el.kind) && !this.isLocked(el) ? el : null;
  }

  /**
   * The handle under a point on screen: a single line's two ends (it has no frame to
   * stretch), or else the selection frame's handles.
   */
  protected handleOn(
    sx: number,
    sy: number,
    opts: { sides?: boolean | 'ew'; reach?: number; rotate?: boolean } = {},
  ): Handle | null {
    const line = this.singleLine();
    if (line) {
      const reach = opts.reach ?? HANDLE_REACH;
      const cam = this.camera;
      const [ax, ay, bx, by] = endsOf(line);
      const near = (x: number, y: number) =>
        Math.hypot((x - cam.x) * cam.zoom - sx, (y - cam.y) * cam.zoom - sy) <= reach;
      if (near(ax, ay)) return 'start';
      if (near(bx, by)) return 'end';
      const w = screenToWorld(cam, sx, sy);
      return hitElement(line, w.x, w.y, reach / cam.zoom) ? 'move' : null;
    }
    return this.frame
      ? handleAt(this.frame, this.camera, sx, sy, { ...opts, shortSides: this.selection.length > 1 })
      : null;
  }

  /**
   * Where a line's end goes for a point: on the middle of a side of the thing there, and
   * attached to it, when connecting (Ctrl holds it off); else the point itself. The
   * thing's side points are shown as hints, the one taken lit.
   */
  protected connectEnd(
    x: number,
    y: number,
    on: boolean,
    skip: ReadonlySet<string>,
    hints: { x: number; y: number; on: boolean }[],
    /** The line's other end: inside a thing, the side facing it is taken. */
    toward?: { x: number; y: number },
  ): { x: number; y: number; at?: Attach } {
    if (!on || this.keys.ctrl) return { x, y };
    const reach = CONNECT_REACH / this.camera.zoom;
    const locked = this.locks();
    const hit = attachAt(
      this.scene.elements.filter((el) => !locked(el)),
      x,
      y,
      reach,
      skip,
    );
    if (!hit) return { x, y };
    // Close to a side point, that one; anywhere else on the thing, the side facing the other end.
    const near = sidePoint(hit.el, hit.side);
    const side =
      toward && Math.hypot(near.x - x, near.y - y) > reach * 0.6 ? sideFacing(hit.el, toward.x, toward.y) : hit.side;
    for (const s of SIDES) {
      const p = sidePoint(hit.el, s);
      hints.push({ x: p.x, y: p.y, on: s === side });
    }
    const p = sidePoint(hit.el, side);
    return { x: p.x, y: p.y, at: attachTo(hit.el, side) };
  }

  /** The side points of the thing a resting pointer is over, while the line tool connects. */
  protected connectHover(x: number, y: number): void {
    const tool = this.tool;
    const on = tool.type === 'shape' && isLineKind(tool.kind) && !!tool.style?.connect;
    const hints: { x: number; y: number; on: boolean }[] = [];
    if (on) this.connectEnd(x, y, true, new Set(), hints);
    const next = hints.length ? hints : null;
    if (JSON.stringify(next) === JSON.stringify(this.connectHints)) return;
    this.connectHints = next;
    this.liveDirty = true;
    this.requestFrame();
  }

  /**
   * A shape being dragged out from (x0, y0) to (x1, y1) with the shape tool. A line or
   * arrow with Connect on starts and ends on the sides of what it is drawn from and to.
   */
  protected shapeDraftFor(x0: number, y0: number, x1: number, y1: number, id?: string): ShapeElement {
    const t = this.tool as Extract<ToolConfig, { type: 'shape' }>;
    const base = {
      ...this.makeShape(t.kind, x0, y0, x1, y1, t.color, t.size, this.keys.shift),
      ...shapeLook(t.kind, t.style),
    };
    if (id) base.id = id;
    if (!isLineKind(t.kind) || !t.style?.connect) return base;
    const hints: { x: number; y: number; on: boolean }[] = [];
    const s = this.connectEnd(x0, y0, true, new Set(), hints, { x: x1, y: y1 });
    const startHints = hints.filter((h) => h.on);
    hints.length = 0;
    const e = this.connectEnd(x1, y1, true, new Set(s.at ? [s.at.id] : []), hints, { x: s.x, y: s.y });
    this.connectHints = [...startHints, ...hints];
    if (!s.at && !e.at) return base;
    const el: ShapeElement = { ...base, ...boxBetween(s.x, s.y, e.x, e.y) };
    if (s.at) el.start = s.at;
    if (e.at) el.end = e.at;
    return el;
  }

  /** One end of the selected line dragged to (x, y): attached where it is dropped, when connecting. */
  protected dragLineEnd(t: Transforming, x: number, y: number): void {
    const line = t.originals[0] as ShapeElement;
    const [ax, ay, bx, by] = endsOf(line);
    const moving = t.mode === 'start' ? 'start' : 'end';
    const other = moving === 'start' ? line.end : line.start;
    const hints: { x: number; y: number; on: boolean }[] = [];
    const fixed = moving === 'start' ? { x: bx, y: by } : { x: ax, y: ay };
    const to = this.connectEnd(x, y, this.connectOn, new Set([line.id, ...(other ? [other.id] : [])]), hints, fixed);
    this.connectHints = hints.length ? hints : null;
    const next: ShapeElement =
      moving === 'start'
        ? { ...line, ...boxBetween(to.x, to.y, bx, by) }
        : { ...line, ...boxBetween(ax, ay, to.x, to.y) };
    if (to.at) next[moving] = to.at;
    else delete next[moving];
    this.scene.replace(t.current[0], next);
    t.current[0] = next;
    t.changed = true;
    this.frame = { cx: next.cx, cy: next.cy, w: next.w, h: next.h, rotation: next.rotation };
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
  }

  /**
   * A side of several things' frame dragged: they spread out or draw together along that
   * axis, each keeping its size, the outermost ones landing on the new edges. With Alt
   * (left and right sides), text boxes instead take a new width in proportion, their text
   * wrapping to it, and everything else just moves along.
   */
  protected spreadTo(t: Transforming, x: number, y: number): void {
    const o = t.frame0;
    const mode = t.mode as 'n' | 's' | 'e' | 'w';
    const across = mode === 'e' || mode === 'w';
    const widths = across && this.keys.alt;
    const grab = handlePoint(o, mode);
    const at = across ? x - (t.startX - grab.x) : y - (t.startY - grab.y);
    const lo0 = across ? o.cx - o.w / 2 : o.cy - o.h / 2;
    const size0 = across ? o.w : o.h;
    const hi0 = lo0 + size0;
    // Ink anchored in a table goes with its table, not on its own.
    const own = (el: SceneElement) => !(el.type === 'stroke' && el.anchor);
    const boxes = t.originals.map((el) => tightBounds([el]));
    const span = (b: Bounds | null) => (b ? (across ? b.maxX - b.minX : b.maxY - b.minY) : 0);
    const least = widths ? 1 : Math.max(1, ...t.originals.map((el, i) => (own(el) ? span(boxes[i]) : 0)));
    const towardsEnd = mode === 'e' || mode === 's';
    const lo = towardsEnd ? lo0 : Math.min(at, hi0 - least);
    const size = towardsEnd ? Math.max(least, at - lo0) : hi0 - lo;
    const k = size / Math.max(1e-6, size0);
    const moves = new Map<string, number>();
    t.originals.forEach((orig, i) => {
      if (!own(orig)) return;
      const b = boxes[i];
      if (!b) return;
      const start = across ? b.minX : b.minY;
      const len = span(b);
      let next: SceneElement;
      let d: number;
      if (widths && orig.type === 'text') {
        const width = Math.max(orig.fontSize * 1.5, (orig.width ?? orig.w) * k);
        const lay = layoutText({ ...orig, width }, canvasMeasure);
        const left = lo + (start - lo0) * k;
        const topY = orig.cy - orig.h / 2;
        next = { ...orig, width, w: lay.w, h: lay.h, cx: left + lay.w / 2, cy: topY + lay.h / 2 };
        d = left - start;
      } else {
        const room = size0 - len;
        const f = room > 1e-6 ? (start - lo0) / room : 0;
        const to = widths ? lo + (start - lo0) * k : lo + f * (size - len);
        d = to - start;
        next = transformElement(orig, { ox: 0, oy: 0, scale: 1, rotation: 0, dx: across ? d : 0, dy: across ? 0 : d });
      }
      moves.set(orig.id, d);
      this.scene.replace(t.current[i], next);
      t.current[i] = next;
    });
    t.originals.forEach((orig, i) => {
      if (own(orig) || orig.type !== 'stroke' || !orig.anchor) return;
      const d = moves.get(orig.anchor.table) ?? 0;
      const next = transformElement(orig, {
        ox: 0,
        oy: 0,
        scale: 1,
        rotation: 0,
        dx: across ? d : 0,
        dy: across ? 0 : d,
      });
      this.scene.replace(t.current[i], next);
      t.current[i] = next;
    });
    t.changed = true;
    this.frame = frameFor(t.current) ?? o;
    this.followLive(t.current.map((el) => el.id));
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
  }
}
