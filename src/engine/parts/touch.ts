/** What a single touch does with each tool, and fingers in pen mode, and the Paste menu. */
import { hitElement } from '../elements';
import { boundsOf, boxCorners } from '../geometry';
import { type Patch } from '../history';
import { type PointerDown, type PointerSample } from '../input/arbiter';
import { cellAt, layoutTable } from '../table/layout';
import { isWriting } from '../ink/neaten';
import { StrokeBuilder } from '../ink/strokeBuilder';
import { tightBounds, HANDLE_REACH, HANDLE_REACH_FINE } from '../select';
import { cloneElements } from '../clipboard';
import { markdownText } from '../blocks';
import { canvasMeasure, layoutText, measureTextBox, wrapText } from '../text';
import { rulerSide, rulerZone } from '../tools/ruler';
import { newId, type SceneElement, type TextElement } from '../types';
import { flowOf } from '../pageSetup';
import { hitFrame, isFrame, nextFrameName } from '../frames';
import { expandToGroups } from '../groups';
import { panBy, screenToWorld } from '../viewport';
import { HOLD_RADIUS, HOLD_MS, UNSNAP_RADIUS, within, TAP_LENGTH, TAP_SLOP, type Transforming } from './shared';
import { WritingPart } from './writing';

export abstract class TouchPart extends WritingPart {
  // ── What a single touch does ────────────────────────────────────────────────

  protected strokeStart(p: PointerDown): void {
    const w = screenToWorld(this.camera, p.x, p.y);
    const tool = this.tool;
    this.downKind = p.kind;
    if (tool.type === 'hand') {
      // The Hand tool only moves the view, with any pointer.
      this.handPan = { x: p.x, y: p.y };
      this.downX = p.x;
      this.downY = p.y;
      this.lastEvent = 'hand';
      return;
    }
    this.downX = p.x;
    this.downY = p.y;
    this.rulerEdge = 0;
    this.lastTouch = { x: p.x, y: p.y, t: p.t };
    this.strokeStartT = p.t;
    // The word in progress waits for this touch: it may be the next letter.
    clearTimeout(this.wordTimer);
    this.report({ kind: 'start', x: p.x, y: p.y });

    // On pages, the desk around them is not for writing: ink, shapes, text, notes and
    // tables only start on a page. (The eraser, lasso and laser work anywhere.)
    this.offPage = false;
    const writes =
      tool.type === 'pen' ||
      tool.type === 'shape' ||
      tool.type === 'text' ||
      tool.type === 'sticky' ||
      tool.type === 'table';
    if (writes && !this.ruler && !this.onAPage(w.x, w.y)) {
      this.offPage = true;
      this.lastEvent = 'off the page';
      return;
    }

    if (this.ruler) {
      const zone = rulerZone(this.ruler, p.x, p.y);
      if (zone === 'body') {
        // A touch on the ruler moves the ruler, whatever tool is in hand.
        this.rulerDrag = { x: p.x, y: p.y };
        return;
      }
      if (zone === 'edge' && tool.type === 'pen') this.rulerEdge = rulerSide(this.ruler, p.x, p.y);
    }

    switch (tool.type) {
      case 'frame':
        // Frames are for canvas notes: on pages, the pages are the frames.
        if (this.pages()) return;
        this.frameDraft = {
          id: newId(),
          type: 'frame',
          cx: w.x,
          cy: w.y,
          w: 0,
          h: 0,
          rotation: 0,
          name: nextFrameName(this.scene.elements.filter(isFrame)),
        };
        return;

      case 'laser':
        this.laserLive = { points: [w.x, w.y], endedAt: null };
        this.laser.push(this.laserLive);
        this.liveDirty = true;
        this.requestFrame();
        return;

      case 'eraser':
        this.erasing = { patches: [], x: w.x, y: w.y };
        this.eraseAlong(w.x, w.y, w.x, w.y);
        this.moveCursor(w.x, w.y);
        return;

      case 'lasso': {
        const locked = this.state.selection?.locked ?? false;
        const mouse = p.kind === 'mouse';
        const reach = mouse ? HANDLE_REACH_FINE : HANDLE_REACH;
        let handle =
          (this.frame || this.singleLine()) && !locked
            ? this.handleOn(p.x, p.y, {
                sides: this.sideHandles(),
                reach,
                rotate: !this.hasFrameSelected(),
              })
            : null;
        // Inside a selected table, its column borders are handles of their own.
        if ((!handle || handle === 'move') && !locked && this.startColDrag(w.x, w.y)) return;
        // Shift-clicking with a mouse adds to the selection or takes from it.
        if (handle === 'move' && mouse && this.keys.shift) handle = null;
        // A press on a to-do's box is a tick, not a pick-up: it is left to the tap.
        const onTodo = !handle && !!this.todoBoxAt(w.x, w.y);
        if (!handle && !onTodo) {
          // Pressing straight on a note, picture, text box or shape picks it up, so it can
          // be dragged in the same movement. With a pen or finger, ink is left to the lasso
          // loop, which has to be able to start on top of writing; a mouse picks ink up too.
          const hit = this.topmostAt(w.x, w.y);
          if (hit && !this.isLocked(hit) && (hit.type !== 'stroke' || mouse)) {
            const ids = this.pickIds(hit);
            if (mouse && this.keys.shift) {
              const had = this.selection.includes(ids[0]);
              this.select(
                had ? this.selection.filter((s) => !ids.includes(s)) : [...new Set([...this.selection, ...ids])],
              );
              if (had) return;
            } else if (!ids.every((i) => this.selection.includes(i))) {
              this.select(ids);
            }
            handle = 'move';
          }
        }
        if (handle && this.frame) {
          // Moving a frame moves what is in it; stretching it changes only the frame.
          let originals = handle === 'move' ? this.withContents(this.selected()) : this.withTableInk(this.selected());
          let added: Transforming['added'];
          if (handle === 'move' && mouse && this.keys.alt && !locked) {
            // Alt-drag: the originals stay, and copies of them are dragged away.
            const { copies, ids } = cloneElements(originals, 0, 0);
            added = copies.map((copy) => this.scene.add(copy) as Extract<Patch, { op: 'add' }>);
            this.select(this.selection.map((s) => ids.get(s)).filter((s): s is string => !!s));
            originals = copies;
          }
          this.transforming = {
            mode: handle,
            startX: w.x,
            startY: w.y,
            originals,
            current: originals.slice(),
            frame0: this.frame,
            changed: false,
            added,
            snap: this.snapping && handle !== 'rotate' ? this.snapTargetsBesides(originals) : undefined,
            bounds0: tightBounds(originals) ?? undefined,
          };
        } else if (mouse && !this.keys.alt) {
          // A mouse drags out a rectangle; Shift adds what it takes to the selection.
          this.marquee = { x0: w.x, y0: w.y, x1: w.x, y1: w.y, add: this.keys.shift };
        } else {
          this.lasso = [w.x, w.y];
          this.lassoLength = 0;
          // Held still instead of looping: pick up what is there, or offer the menu.
          if (!mouse) this.armLongPress();
        }
        return;
      }

      case 'shape':
        this.shapeDraft = this.shapeDraftFor(w.x, w.y, w.x, w.y);
        this.armLongPress();
        return;

      case 'text':
      case 'sticky':
      case 'table':
        // Placed on lift, so a pinch that starts here places nothing.
        return;

      case 'pen': {
        const at = this.inkPoint(p.x, p.y);
        this.builder = new StrokeBuilder(this.inkZoom());
        this.builder.add(at.x, at.y, p.t, p.pressure);
        this.live = {
          id: newId(),
          type: 'stroke',
          pen: tool.pen,
          color: tool.color,
          size: tool.size,
          points: this.builder.points,
        };
        this.holdX = p.x;
        this.holdY = p.y;
        // A line along the ruler is already straight, and resting on the edge is normal.
        if (!this.rulerEdge && !this.boxStroke) this.armLongPress();
        this.liveDirty = true;
        this.requestFrame();
      }
    }
  }

  protected strokeMove(p: PointerSample): void {
    if (this.handPan) {
      const next = panBy(this.camera, p.x - this.handPan.x, p.y - this.handPan.y);
      this.handPan = { x: p.x, y: p.y };
      const setup = this.pages();
      this.setCamera(setup ? this.pagesView(setup, next) : next);
      return;
    }
    if (this.offPage) return;
    const w = screenToWorld(this.camera, p.x, p.y);
    if (p.t > this.lastTouch.t) {
      this.lastTouch = { x: p.x, y: p.y, t: p.t };
      this.report({ kind: 'move', x: p.x, y: p.y });
    }

    if (this.rulerDrag && this.ruler) {
      this.ruler = {
        ...this.ruler,
        x: this.ruler.x + p.x - this.rulerDrag.x,
        y: this.ruler.y + p.y - this.rulerDrag.y,
      };
      this.rulerDrag = { x: p.x, y: p.y };
      this.liveDirty = true;
      this.requestFrame();
      return;
    }

    if (this.laserLive) {
      this.laserLive.points.push(w.x, w.y);
      this.liveDirty = true;
      this.requestFrame();
      return;
    }

    if (this.erasing) {
      this.eraseAlong(this.erasing.x, this.erasing.y, w.x, w.y);
      this.erasing.x = w.x;
      this.erasing.y = w.y;
      this.moveCursor(w.x, w.y);
      return;
    }

    if (this.transforming) {
      this.transformTo(w.x, w.y);
      return;
    }

    if (this.colDrag) {
      this.dragCol(w.x, w.y);
      return;
    }

    if (this.marquee) {
      this.marquee.x1 = w.x;
      this.marquee.y1 = w.y;
      this.liveDirty = true;
      this.requestFrame();
      return;
    }

    if (this.lasso) {
      const n = this.lasso.length;
      const step = Math.hypot(w.x - this.lasso[n - 2], w.y - this.lasso[n - 1]) * this.camera.zoom;
      if (step < 2) return;
      this.lassoLength += step;
      this.lasso.push(w.x, w.y);
      this.liveDirty = true;
      this.requestFrame();
      return;
    }

    if (this.frameDraft) {
      const start = screenToWorld(this.camera, this.downX, this.downY);
      let ex = w.x;
      let ey = w.y;
      if (this.keys.shift) {
        const side = Math.max(Math.abs(ex - start.x), Math.abs(ey - start.y));
        ex = start.x + Math.sign(ex - start.x || 1) * side;
        ey = start.y + Math.sign(ey - start.y || 1) * side;
      }
      this.frameDraft = {
        ...this.frameDraft,
        cx: (start.x + ex) / 2,
        cy: (start.y + ey) / 2,
        w: Math.abs(ex - start.x),
        h: Math.abs(ey - start.y),
      };
      this.liveDirty = true;
      this.requestFrame();
      return;
    }

    if (this.shapeDraft && this.tool.type === 'shape') {
      const start = screenToWorld(this.camera, this.downX, this.downY);
      this.shapeDraft = this.shapeDraftFor(start.x, start.y, w.x, w.y, this.shapeDraft.id);
      this.liveDirty = true;
      this.requestFrame();
      return;
    }

    if (!this.builder) return;

    if (this.snapped) {
      // Moving away again means the snap was not wanted: carry on freehand.
      if (Math.hypot(p.x - this.holdX, p.y - this.holdY) < UNSNAP_RADIUS) return;
      this.snapped = null;
    }
    const at = this.inkPoint(p.x, p.y);
    if (this.builder.add(at.x, at.y, p.t, p.pressure)) {
      this.liveDirty = true;
      this.requestFrame();
    }
    if (!this.rulerEdge && Math.hypot(p.x - this.holdX, p.y - this.holdY) > HOLD_RADIUS) {
      this.holdX = p.x;
      this.holdY = p.y;
      clearTimeout(this.holdTimer);
      this.holdTimer = setTimeout(this.onHold, HOLD_MS);
    }
  }

  protected strokeEnd(p: PointerSample): void {
    this.clearTimers();
    if (this.handPan) {
      this.handPan = null;
      const setup = this.pages();
      const dx = p.x - this.downX;
      if (setup && flowOf(setup) === 'flip' && this.atFit(setup, this.camera.zoom) && Math.abs(dx) > 60) {
        // Flipping at the fit: a sideways drag turns the page.
        this.turnBy(dx < 0 ? 1 : -1);
      } else if (setup) {
        this.settleOnPages();
      }
      this.persist('camera');
      return;
    }
    this.report({ kind: 'end' });
    if (this.offPage) {
      this.offPage = false;
      return;
    }
    const w = screenToWorld(this.camera, p.x, p.y);

    if (this.rulerDrag) {
      this.rulerDrag = null;
      this.lastEvent = 'ruler';
      return;
    }

    if (this.laserLive) {
      this.laserLive.endedAt = performance.now();
      this.laserLive = null;
      this.lastEvent = 'laser';
      if (!this.laserRaf) this.laserRaf = requestAnimationFrame(this.fadeLaser);
      return;
    }

    if (this.erasing) {
      this.strokeMove(p);
      const erased = this.erasing.patches.length > 0;
      this.finishErase(true);
      if (!erased && this.downKind === 'mouse' && Math.hypot(p.x - this.downX, p.y - this.downY) < TAP_SLOP) {
        this.pickOnClick(w.x, w.y);
      }
      return;
    }

    if (this.colDrag) {
      this.dragCol(w.x, w.y);
      const d = this.colDrag;
      this.colDrag = null;
      this.lastEvent = 'column width';
      if (d.current !== d.original) this.commit(this.tablePatches(d.original, d.current, d.inkBefore));
      return;
    }

    if (this.transforming) {
      this.transformTo(w.x, w.y);
      const t = this.transforming;
      this.transforming = null;
      this.connectHints = null;
      this.guides = [];
      this.lastEvent = t.mode;
      if (t.mode === 'move' && Math.hypot(p.x - this.downX, p.y - this.downY) < TAP_SLOP) {
        // It never really went anywhere: a tap, not a drag. Put it back exactly and treat
        // it as a tap, so tapping twice still opens a note for typing.
        if (t.added) t.current.forEach((el) => this.scene.remove(el));
        else t.current.forEach((el, i) => this.scene.replace(el, t.originals[i]));
        this.restoreLive();
        this.frame = t.frame0;
        this.sceneDirty = true;
        this.liveDirty = true;
        this.tapSelect(w.x, w.y, p.t);
        this.requestFrame();
        return;
      }
      if (t.changed || t.added) {
        const finals = this.fitOnPage(t.current);
        finals.forEach((el, i) => {
          if (el !== t.current[i]) this.scene.replace(t.current[i], el);
        });
        if (finals.some((el, i) => el !== t.current[i])) this.refreshFrame();
        if (t.added) this.commit(t.added.map((add, i): Patch => ({ ...add, el: finals[i] })));
        else this.commit(t.originals.map((before, i): Patch => ({ op: 'update', before, after: finals[i] })));
      }
      return;
    }

    if (this.marquee) {
      const m = this.marquee;
      this.marquee = null;
      this.liveDirty = true;
      if (Math.hypot(p.x - this.downX, p.y - this.downY) < TAP_SLOP) {
        this.tapSelect(w.x, w.y, p.t);
        return;
      }
      const r = {
        minX: Math.min(m.x0, m.x1),
        minY: Math.min(m.y0, m.y1),
        maxX: Math.max(m.x0, m.x1),
        maxY: Math.max(m.y0, m.y1),
      };
      const ids = this.scene.elements
        .filter((el) => !(el.type === 'stroke' && el.anchor) && within(boundsOf(el), r))
        .map((el) => el.id);
      this.lastEvent = `rectangle (${ids.length})`;
      const picked = expandToGroups(ids, this.scene.elements, this.enteredGroup);
      this.select(m.add ? [...new Set([...this.selection, ...picked])] : picked);
      return;
    }

    if (this.lasso) {
      const loop = this.lasso;
      // A fat stylus tip wanders a little during a tap; judge by where it ended up.
      const wasTap =
        this.lassoLength < TAP_LENGTH ||
        (Math.hypot(p.x - this.downX, p.y - this.downY) < TAP_SLOP && this.lassoLength < 60);
      this.lasso = null;
      this.liveDirty = true;
      if (wasTap) this.tapSelect(w.x, w.y, p.t);
      else this.lassoSelect(loop);
      return;
    }

    if (this.frameDraft) {
      const draft = this.frameDraft;
      this.frameDraft = null;
      this.liveDirty = true;
      if (Math.min(draft.w, draft.h) * this.camera.zoom < 16) {
        this.requestFrame();
        return;
      }
      // Frames sit under what they hold, so the whole page reads as before.
      this.lastEvent = 'frame';
      this.commit([this.scene.insert(draft, 0)]);
      this.select([draft.id]);
      this.request('placed');
      return;
    }

    if (this.shapeDraft) {
      const draft = this.shapeDraft;
      this.shapeDraft = null;
      this.connectHints = null;
      this.liveDirty = true;
      const big = Math.max(draft.w, draft.h) * this.camera.zoom >= 8;
      if (big) {
        this.lastEvent = draft.kind;
        this.commit([this.scene.add(this.fitOnPage([draft])[0])]);
        // Picked at once, so it can be moved or restyled without going for Select.
        this.select([draft.id]);
        this.request('placed');
      } else {
        if (Math.hypot(p.x - this.downX, p.y - this.downY) < TAP_SLOP) this.pickOnClick(w.x, w.y);
        this.requestFrame();
      }
      return;
    }

    if (this.tool.type === 'text' || this.tool.type === 'sticky' || this.tool.type === 'table') {
      if (Math.hypot(p.x - this.downX, p.y - this.downY) < TAP_LENGTH) this.placeOrEdit(w.x, w.y);
      return;
    }

    const live = this.live;
    const builder = this.builder;
    const snapped = this.snapped;
    this.live = null;
    this.builder = null;
    this.snapped = null;
    this.liveDirty = true;
    if (!live || !builder) {
      this.requestFrame();
      return;
    }
    // A mouse writes by dragging; a click without one on a note or picture picks it.
    if (
      !snapped &&
      this.downKind === 'mouse' &&
      Math.hypot(p.x - this.downX, p.y - this.downY) < TAP_SLOP &&
      this.pickOnClick(w.x, w.y)
    ) {
      this.requestFrame();
      return;
    }
    if (snapped) {
      this.lastEvent = 'snapped';
      this.commit([this.scene.add(snapped)]);
      return;
    }
    this.lastEvent = this.rulerEdge ? 'ruled stroke' : 'stroke';
    const at = this.inkPoint(p.x, p.y);
    builder.add(at.x, at.y, p.t, p.pressure);
    // A quick scratch over something erases it, scratch and all, as one undo step.
    if (this.scribbleOut(live, p.t)) return;
    const writing = !this.rulerEdge && isWriting(live.pen, live.points, this.inkZoom());
    if (writing && (this.letters.on || this.neat !== 'off' || this.linesOn())) {
      this.addWritingStroke(live);
      return;
    }
    // A drawing, a ruled line or a highlight ends the line of writing.
    this.closeWords();
    this.commit(this.addStroke(this.anchorStroke(live)));
  }

  // ── Fingers in pen mode, and pasting ────────────────────────────────────────

  /** A finger lands in pen mode: does it take hold of the selection? */
  protected fingerGrab(x: number, y: number): boolean {
    if (!this.frame || this.selection.length === 0 || this.editing) return false;
    if (this.state.selection?.locked) return false;
    return this.handleOn(x, y, { sides: this.sideHandles() }) !== null;
  }

  protected releaseFinger(): void {
    if (!this.fingerHeld) return;
    this.fingerHeld = false;
    const held = this.heldTool;
    this.heldTool = null;
    if (held) this.tool = held;
  }

  protected clearFingerHold(): void {
    if (!this.fingerHold) return;
    clearTimeout(this.fingerHold.timer);
    this.fingerHold = null;
  }

  /** A finger held still in pen mode: select what is under it, or offer Paste on paper. */
  protected onFingerHold(id: number): void {
    const hold = this.fingerHold;
    this.fingerHold = null;
    if (!hold || hold.id !== id || !this.downIds.has(id) || this.downIds.size !== 1) return;
    // The finger is taken from the page: lifting it is not a tap, and it no longer pans.
    this.arbiter.cancel(id, performance.now());
    const w = screenToWorld(this.camera, hold.x, hold.y);
    const hit = this.topmostAt(w.x, w.y);
    // Locked things are picked too, so they can be unlocked from the menu.
    if (hit) {
      this.lastEvent = 'finger hold';
      if (hit.type === 'table') {
        const cell = cellAt(hit, layoutTable(hit, canvasMeasure), w.x, w.y);
        if (cell) this.activeCell = { id: hit.id, row: cell[0], col: cell[1] };
      }
      this.select([hit.id]);
      this.openMenu(hold.x, hold.y);
      return;
    }
    this.openMenu(hold.x, hold.y);
  }

  /** Ask for the context menu at a screen point: for the selection, or for the paper. */
  protected openMenu(x: number, y: number): void {
    this.lastEvent = 'menu';
    this.pasteAt = { x, y };
    this.menuOnObject = this.selection.length > 0;
    this.request('context-menu');
  }

  protected closePasteMenu(): void {
    this.pasteArmed = false;
    if (!this.pasteAt) return;
    this.pasteAt = null;
    this.request('context-menu');
  }

  /** The menu was put away by the page around it. */
  dismissPasteMenu(): void {
    this.pasteArmed = false;
    this.pasteAt = null;
  }

  /** Where the menu was asked for (screen px) and whether it is about the selection. */
  menuPoint(): { x: number; y: number; onObject: boolean } | null {
    return this.pasteAt ? { ...this.pasteAt, onObject: this.menuOnObject } : null;
  }

  /** Where the menu was asked for, on screen: things pasted from it land there. */
  pastePoint(): { x: number; y: number } | null {
    return this.pasteAt;
  }

  /**
   * Typed text from the clipboard: a text box with its top-left at a point on screen
   * (or near the top-left of the view), in the text tool's font.
   */
  insertText(text: string, at?: { x: number; y: number }): TextElement | null {
    this.commitEditing();
    const d = this.textDefaults;
    const style = { font: d.font, weight: d.weight };
    const tidy = text
      .replace(/\r\n?/g, '\n')
      .replace(/\t/g, '    ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!tidy) return null;
    const margin = 16;
    const room = Math.max(160, this.width - margin * 2);
    const zoom = this.camera.zoom;
    // Markdown lists, to-dos and quotes come in as such. Their paragraphs stay whole: the
    // box wraps them at the screen's width rather than breaking their lines.
    const md = markdownText(tidy);
    let clean = md.text;
    let width: number | undefined;
    let box: { w: number; h: number };
    if (md.blocks) {
      const natural = layoutText({ text: clean, blocks: md.blocks, fontSize: d.fontSize, ...style }, canvasMeasure);
      width = natural.w > room ? room : undefined;
      box = width
        ? layoutText({ text: clean, blocks: md.blocks, fontSize: d.fontSize, width, ...style }, canvasMeasure)
        : natural;
    } else {
      // Long lines are wrapped to fit the screen; the text box keeps those line breaks.
      clean = wrapText(tidy, room, d.fontSize, canvasMeasure, style).join('\n');
      box = measureTextBox(clean, d.fontSize, canvasMeasure, style);
    }
    const wanted = at ?? { x: Math.min(this.width * 0.06, 24), y: this.height * 0.18 };
    // Kept on screen: a paste near the right edge moves left so its lines can be read.
    const point = {
      x: Math.max(margin, Math.min(wanted.x, this.width - margin - box.w)),
      y: Math.max(margin, Math.min(wanted.y, this.height - margin - box.h)),
    };
    const w = screenToWorld(this.camera, point.x, point.y);
    const el: TextElement = {
      id: newId(),
      type: 'text',
      cx: w.x + box.w / zoom / 2,
      cy: w.y + box.h / zoom / 2,
      w: box.w / zoom,
      h: box.h / zoom,
      rotation: 0,
      text: clean,
      color: this.tool.type === 'pen' ? this.tool.color : d.color,
      fontSize: Math.round((d.fontSize / zoom) * 100) / 100 || d.fontSize,
      font: d.font,
      weight: d.weight,
      ...(md.blocks ? { blocks: md.blocks } : {}),
      ...(width ? { width: width / zoom } : {}),
    };
    const fitted = this.fitOnPage([{ ...el, ...this.textBoxSize(el) }])[0] as TextElement;
    this.lastEvent = 'pasted text';
    this.commit([this.scene.add(fitted)]);
    this.select([fitted.id]);
    return fitted;
  }

  /** A text box's size for its text, its top-left kept. */
  protected textBoxSize(el: TextElement): Pick<TextElement, 'w' | 'h' | 'cx' | 'cy'> {
    const box = layoutText(el, canvasMeasure);
    const left = el.cx - el.w / 2;
    const top = el.cy - el.h / 2;
    return { w: box.w, h: box.h, cx: left + box.w / 2, cy: top + box.h / 2 };
  }

  /** A text box re-measured after a change, its (turned) top-left corner kept where `was` had it. */
  protected refitText(next: TextElement, was: TextElement): TextElement {
    const box = layoutText(next, canvasMeasure);
    const [left, top] = boxCorners(was)[0];
    const cos = Math.cos(was.rotation);
    const sin = Math.sin(was.rotation);
    return {
      ...next,
      w: box.w,
      h: box.h,
      cx: left + (box.w / 2) * cos - (box.h / 2) * sin,
      cy: top + (box.w / 2) * sin + (box.h / 2) * cos,
    };
  }

  protected topmostAt(x: number, y: number): SceneElement | null {
    const tol = 10 / this.camera.zoom;
    const els = this.scene.elements;
    for (let i = els.length - 1; i >= 0; i--) {
      const el = els[i];
      if (el.type === 'frame') {
        if (hitFrame(el, x, y, tol, this.camera.zoom)) return el;
        continue;
      }
      if (hitElement(el, x, y, tol)) return el;
    }
    return null;
  }
}
