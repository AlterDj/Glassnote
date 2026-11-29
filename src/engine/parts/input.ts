/** DOM events, the mouse and its cursor, and active pens. */
import { boundsOf } from '../geometry';
import { LIFT_DEFAULT, looksLikePen, noteInput, penContact, penPressure } from '../input/pen';
import { tightBounds, HANDLE_REACH_FINE, resizeCursor } from '../select';
import { stretchable } from '../resize';
import { shortcutFor } from '../input/shortcuts';
import { rulerZone, turnRuler } from '../tools/ruler';
import { type Box, type ToolConfig } from '../types';
import { flowOf } from '../pageSetup';
import { insideBox } from '../zoomBox';
import { outerGroupOf } from '../groups';
import { panBy, screenToWorld, zoomAt } from '../viewport';
import { PRESS_MS, PRESS_SLOP, ROTATE_CURSOR, realPressure } from './shared';
import { TouchPart } from './touch';

export abstract class InputPart extends TouchPart {
  // ── DOM events ──────────────────────────────────────────────────────────────

  protected local(e: { clientX: number; clientY: number }) {
    return { x: e.clientX - this.originX, y: e.clientY - this.originY };
  }

  protected capture(id: number): void {
    try {
      this.host.setPointerCapture(id);
    } catch {
      // The pointer is already gone; nothing to capture.
    }
  }

  /** Where the canvas sits in the window; checked at each touch, as a transition may have moved it. */
  protected syncOrigin(): void {
    const rect = this.host.getBoundingClientRect();
    this.originX = rect.left;
    this.originY = rect.top;
  }

  protected onPointerDown = (e: PointerEvent): void => {
    this.syncOrigin();
    this.keys = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
    if (this.editing) {
      // Touches inside the text field belong to it; a touch anywhere else finishes typing.
      if (!this.editing.field.contains(e.target as Node)) this.commitEditing();
      return;
    }
    this.stopMotion();
    const { x, y } = this.local(e);

    if (e.pointerType === 'mouse') {
      this.clearHover();
      if (e.button === 2) {
        // The right button: its context menu follows.
        this.rightDownAt = performance.now();
        return;
      }
      if (e.button === 1 || (e.button === 0 && this.spaceHeld)) {
        e.preventDefault();
        this.mousePan = { id: e.pointerId, x, y };
        this.capture(e.pointerId);
        this.setCursor('grabbing');
        return;
      }
      if (e.button !== 0) return;
    }

    // The zoom box: a touch in it writes on the page through it; one on the target
    // rectangle on the page moves it.
    if (this.box) {
      if (insideBox(this.box.rect, x, y)) {
        const takes = this.boxIds.size === 0 && (looksLikePen(e) || !this.arbiter.config.penOnly);
        if (!takes) return;
        this.boxIds.add(e.pointerId);
      } else if (this.startTargetDrag(e, x, y)) {
        return;
      }
    }

    noteInput(e);
    const pen = looksLikePen(e);
    if (pen) {
      this.penIds.add(e.pointerId);
      this.penDown(e);
    }

    this.capture(e.pointerId);
    this.downIds.add(e.pointerId);
    if (pen && !penContact(penPressure(e), false, this.liftAt(), 0)) {
      // Down by the pointer's account, but not on the glass: nothing is drawn yet.
      this.airborne.add(e.pointerId);
      this.lastEvent = 'pen in the air';
      this.reportDebug(e, 1);
      return;
    }
    const kind = pen ? 'pen' : e.pointerType === 'mouse' ? 'mouse' : 'touch';
    const at = this.mapIn(e.pointerId, x, y);
    this.arbiter.down({
      id: e.pointerId,
      x: at.x,
      y: at.y,
      t: e.timeStamp,
      kind,
      contact: kind === 'touch' ? Math.max(e.width, e.height) : 0,
      pressure: realPressure(e),
    });
    this.clearFingerHold();
    if (kind === 'touch' && this.arbiter.config.penOnly && this.downIds.size === 1 && this.arbiter.mode === 'gesture') {
      const id = e.pointerId;
      this.fingerHold = { id, x, y, timer: setTimeout(() => this.onFingerHold(id), PRESS_MS) };
    }
    this.reportDebug(e, 1);
  };

  protected onPointerMove = (e: PointerEvent): void => {
    if (this.pointerListeners.size) {
      const at = this.local(e);
      const w = screenToWorld(this.camera, at.x, at.y);
      for (const fn of this.pointerListeners) fn(w);
    }
    if (this.mousePan && e.pointerId === this.mousePan.id) {
      const { x, y } = this.local(e);
      this.setCamera(panBy(this.camera, x - this.mousePan.x, y - this.mousePan.y));
      this.mousePan.x = x;
      this.mousePan.y = y;
      return;
    }
    if (this.targetDrag && this.targetDrag.id === e.pointerId) {
      const at = this.local(e);
      this.dragTarget(at.x, at.y);
      return;
    }
    if (!this.downIds.has(e.pointerId)) {
      const at = this.local(e);
      const over = this.box && insideBox(this.box.rect, at.x, at.y);
      if (looksLikePen(e) && e.buttons === 0 && !over) this.penHover(e);
      else if (e.pointerType === 'mouse' && e.buttons === 0) {
        this.keys = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
        this.mouseHover(at.x, at.y);
      }
      return;
    }
    this.keys = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };

    const hold = this.fingerHold;
    if (hold && hold.id === e.pointerId) {
      const at = this.local(e);
      if (Math.hypot(at.x - hold.x, at.y - hold.y) > PRESS_SLOP) this.clearFingerHold();
    }

    // The screen samples touch faster than frames are delivered; coalesced events
    // carry every intermediate sample, which keeps fast strokes smooth.
    const coalesced = e.getCoalescedEvents?.();
    const events = coalesced && coalesced.length > 0 ? coalesced : [e];
    const pen = this.penIds.has(e.pointerId);
    for (const ev of events) {
      const local = this.local(ev);
      const { x, y } = this.mapIn(e.pointerId, local.x, local.y);
      if (pen && this.penLift(ev, x, y)) continue;
      this.arbiter.move({ id: e.pointerId, x, y, t: ev.timeStamp, pressure: realPressure(ev) });
    }
    this.reportDebug(e, events.length);
  };

  protected onPointerUp = (e: PointerEvent): void => {
    if (this.mousePan && e.pointerId === this.mousePan.id) {
      this.mousePan = null;
      this.persist('camera');
      this.refreshCursor();
      return;
    }
    if (this.fingerHold?.id === e.pointerId) this.clearFingerHold();
    if (this.targetDrag?.id === e.pointerId) {
      this.targetDrag = null;
      return;
    }
    if (!this.downIds.delete(e.pointerId)) return;
    const local = this.local(e);
    const { x, y } = this.mapIn(e.pointerId, local.x, local.y);
    this.boxIds.delete(e.pointerId);
    if (!this.airborne.delete(e.pointerId)) {
      this.arbiter.up({ id: e.pointerId, x, y, t: e.timeStamp, pressure: realPressure(e) });
    }
    if (this.penIds.delete(e.pointerId)) this.penUp();
    this.reportDebug(e, 0);
  };

  protected onPointerCancel = (e: PointerEvent): void => {
    if (this.mousePan && e.pointerId === this.mousePan.id) {
      this.mousePan = null;
      return;
    }
    if (this.targetDrag?.id === e.pointerId) this.targetDrag = null;
    this.boxIds.delete(e.pointerId);
    if (!this.downIds.delete(e.pointerId)) return;
    this.lastEvent = 'touch taken by system';
    if (!this.airborne.delete(e.pointerId)) this.arbiter.cancel(e.pointerId, e.timeStamp);
    if (this.penIds.delete(e.pointerId)) this.penUp();
    this.reportDebug(e, 0);
  };

  protected onPointerLeave = (e: PointerEvent): void => {
    for (const fn of this.pointerListeners) fn(null);
    if (e.pointerType === 'pen') this.clearHover();
    if (e.pointerType === 'mouse') {
      this.lastMouse = null;
      this.clearHover();
      if (this.hoverId || (this.cursor && !this.erasing)) {
        this.hoverId = null;
        if (!this.erasing) this.cursor = null;
        this.liveDirty = true;
        this.requestFrame();
      }
    }
  };

  // ── The mouse: what is under it, and the cursor ─────────────────────────────

  /**
   * Which side handles the one selected thing has: all four for what stretches, the
   * left and right for a text box (they set the width its text wraps in), else none.
   */
  protected sideHandles(): boolean | 'ew' {
    // Several things: their sides spread them out or draw them together.
    if (this.selection.length > 1) return !this.state.selection?.locked;
    if (this.selection.length !== 1) return false;
    const el = this.scene.byId(this.selection[0]);
    if (!el || this.isLocked(el)) return false;
    if (stretchable(el)) return true;
    return el.type === 'text' ? 'ew' : false;
  }

  protected setCursor(css: string): void {
    if (css === this.cursorCss) return;
    this.cursorCss = css;
    this.host.style.cursor = css;
  }

  /** Check the cursor again where the mouse is, after something changed under it. */
  protected refreshCursor(): void {
    if (this.lastMouse) this.setCursor(this.cursorFor(this.lastMouse.x, this.lastMouse.y));
    else this.setCursor(this.spaceHeld || this.tool.type === 'hand' ? 'grab' : '');
  }

  /** The cursor for a screen point: what pressing there would do. '' is the pen's dot. */
  protected cursorFor(sx: number, sy: number): string {
    if (this.mousePan || this.handPan) return 'grabbing';
    const tool = this.tool;
    if (tool.type === 'hand' || this.spaceHeld) return 'grab';
    if (this.ruler && rulerZone(this.ruler, sx, sy) === 'body') return 'move';
    const w = screenToWorld(this.camera, sx, sy);
    const writes =
      tool.type === 'pen' ||
      tool.type === 'shape' ||
      tool.type === 'text' ||
      tool.type === 'sticky' ||
      tool.type === 'table';
    if (writes && !this.onAPage(w.x, w.y)) return 'default';
    switch (tool.type) {
      case 'lasso': {
        if ((this.frame || this.singleLine()) && !this.state.selection?.locked) {
          const h = this.handleOn(sx, sy, {
            sides: this.sideHandles(),
            reach: HANDLE_REACH_FINE,
            rotate: !this.hasFrameSelected(),
          });
          if (h === 'rotate') return ROTATE_CURSOR;
          if (h === 'move') return 'move';
          if (h === 'start' || h === 'end') return 'crosshair';
          if (h && this.frame) return resizeCursor(h, this.frame.rotation);
        }
        const hit = this.topmostAt(w.x, w.y);
        return hit && !this.isLocked(hit) ? 'move' : 'default';
      }
      case 'eraser':
        return 'none';
      case 'shape':
      case 'sticky':
      case 'table':
        return 'crosshair';
      case 'text':
        return 'text';
      case 'frame':
        return this.pages() ? 'not-allowed' : 'crosshair';
      default:
        return '';
    }
  }

  /**
   * A mouse moves over the page with no button down: a preview of the pen's tip, the
   * eraser's reach, an outline round what Select would pick, and the right cursor.
   */
  protected mouseHover(sx: number, sy: number): void {
    this.lastMouse = { x: sx, y: sy };
    const w = screenToWorld(this.camera, sx, sy);
    const tool = this.tool;
    let dirty = false;
    if (tool.type === 'pen' && !this.editing && this.onAPage(w.x, w.y)) {
      this.hover = { x: w.x, y: w.y, r: tool.size / 2, color: tool.color };
      dirty = true;
    } else if (this.hover) {
      this.hover = null;
      dirty = true;
    }
    if (tool.type === 'eraser') {
      this.cursor = { x: w.x, y: w.y, r: tool.radius / this.camera.zoom };
      dirty = true;
    } else if (this.cursor && !this.erasing) {
      this.cursor = null;
      dirty = true;
    }
    this.connectHover(w.x, w.y);
    let over: string | null = null;
    if (tool.type === 'lasso' && !this.editing) {
      const hit = this.topmostAt(w.x, w.y);
      if (hit && !this.selection.includes(hit.id)) over = hit.id;
    }
    if (over !== this.hoverId) {
      this.hoverId = over;
      dirty = true;
    }
    this.setCursor(this.cursorFor(sx, sy));
    if (dirty) {
      this.liveDirty = true;
      this.requestFrame();
    }
  }

  /** The outline round what a mouse resting with Select in hand is over. */
  protected hoverOutline(): Box | null {
    if (!this.hoverId) return null;
    const el = this.scene.byId(this.hoverId);
    if (!el) return null;
    const outer = outerGroupOf(el);
    if (outer && outer !== this.enteredGroup) {
      const b = tightBounds(this.scene.elements.filter((e) => e.groupIds?.includes(outer)));
      if (b)
        return {
          cx: (b.minX + b.maxX) / 2,
          cy: (b.minY + b.maxY) / 2,
          w: b.maxX - b.minX,
          h: b.maxY - b.minY,
          rotation: 0,
        };
    }
    if (el.type !== 'stroke') return { cx: el.cx, cy: el.cy, w: el.w, h: el.h, rotation: el.rotation };
    const b = boundsOf(el);
    return {
      cx: (b.minX + b.maxX) / 2,
      cy: (b.minY + b.maxY) / 2,
      w: b.maxX - b.minX,
      h: b.maxY - b.minY,
      rotation: 0,
    };
  }

  // ── Active pens ─────────────────────────────────────────────────────────────

  /**
   * A pen touches down. The first one switches the page to pen mode. The eraser end, or
   * the side button, picks a different tool for just this stroke.
   */
  protected liftAt(): number {
    return this.stylus.liftAt ?? LIFT_DEFAULT;
  }

  /**
   * A pen sample while the pen says it is down: lift off when it stops pressing, land
   * again when it presses. True when the sample was used up here (the pen is in the air,
   * or has just landed and started a new line).
   */
  protected penLift(ev: PointerEvent, x: number, y: number): boolean {
    const id = ev.pointerId;
    const air = this.airborne.has(id);
    const touching = penContact(penPressure(ev), !air, this.liftAt());
    if (!air && !touching) {
      this.arbiter.up({ id, x, y, t: ev.timeStamp });
      this.airborne.add(id);
      this.lastEvent = 'pen lifted';
      this.penHover(ev);
      return true;
    }
    if (air && touching) {
      this.airborne.delete(id);
      this.clearHover();
      this.arbiter.down({ id, x, y, t: ev.timeStamp, kind: 'pen', contact: 0, pressure: realPressure(ev) });
      return true;
    }
    if (air) {
      this.penHover(ev);
      return true;
    }
    return false;
  }

  protected penDown(e: PointerEvent): void {
    this.clearHover();
    this.penButtons = e.buttons;
    this.notePen();
    if (this.heldTool || this.arbiter.mode === 'stroke') return;
    const eraserEnd = (e.buttons & 32) !== 0 || e.button === 5;
    const barrel = (e.buttons & 2) !== 0;
    const eraser: ToolConfig = { type: 'eraser', ...this.stylus.eraser };
    const override: ToolConfig | null = eraserEnd
      ? eraser
      : barrel && this.stylus.barrel === 'eraser'
        ? eraser
        : barrel && this.stylus.barrel === 'lasso'
          ? { type: 'lasso' }
          : null;
    if (!override) return;
    this.heldTool = this.tool;
    this.tool = override;
    this.lastEvent = eraserEnd ? 'pen eraser end' : `pen button: ${this.stylus.barrel}`;
  }

  /** The pen lifts: a button stroke hands back the tool that was in hand. */
  protected penUp(): void {
    const held = this.heldTool;
    if (!held) return;
    const wasLasso = this.tool.type === 'lasso';
    this.heldTool = null;
    this.tool = held;
    this.cursor = null;
    this.liveDirty = true;
    this.requestFrame();
    // Something was picked up with the button: switch to the lasso so it can be moved.
    if (wasLasso && this.selection.length > 0) this.request('use-lasso');
  }

  /** The pen hovers: show where its ink would land; the side button may undo. */
  protected penHover(e: PointerEvent): void {
    // Surface pens hover before they touch: that is enough to know a pen is here.
    this.notePen();
    this.arbiter.penHover(e.timeStamp);
    const pressed = (e.buttons & 2) !== 0 && (this.penButtons & 2) === 0;
    this.penButtons = e.buttons;
    if (pressed && this.stylus.barrel === 'undo') this.undo();

    const tool = this.tool;
    if (tool.type !== 'pen' || this.editing) return this.clearHover();
    const { x, y } = this.local(e);
    const w = screenToWorld(this.camera, x, y);
    this.hover = { x: w.x, y: w.y, r: tool.size / 2, color: tool.color };
    this.liveDirty = true;
    this.requestFrame();
    clearTimeout(this.hoverTimer);
    this.hoverTimer = setTimeout(() => this.clearHover(), 400);
  }

  protected clearHover(): void {
    clearTimeout(this.hoverTimer);
    if (!this.hover) return;
    this.hover = null;
    this.liveDirty = true;
    this.requestFrame();
  }

  protected onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.stopMotion();
    const { x, y } = this.local(e);
    if (this.ruler && rulerZone(this.ruler, x, y) === 'body') {
      // With a mouse, the wheel turns the ruler under the cursor.
      this.ruler = turnRuler(this.ruler, x, y, (e.deltaY > 0 ? 1 : -1) * (Math.PI / 180));
      this.liveDirty = true;
      this.requestFrame();
      return;
    }
    // Wheels may count in lines or pages rather than pixels.
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.height : 1;
    let dx = e.deltaX * unit;
    let dy = e.deltaY * unit;
    const zooming = e.ctrlKey || e.metaKey;
    // Shift turns a mouse wheel sideways.
    if (e.shiftKey && !zooming && dx === 0) {
      dx = dy;
      dy = 0;
    }
    // Trackpad pinch arrives as ctrl+wheel in small steps; a mouse wheel's notch is big,
    // so each notch zooms a fixed tenth.
    const factor = Math.abs(dy) >= 50 ? (dy > 0 ? 1 / 1.1 : 1.1) : Math.exp(-dy * 0.01);
    const next = zooming ? zoomAt(this.camera, x, y, factor) : panBy(this.camera, -dx, -dy);
    // On pages, the wheel stops at the first and last page instead of running off them.
    const setup = this.pages();
    if (setup && flowOf(setup) === 'flip' && !(e.ctrlKey || e.metaKey) && this.atFit(setup, this.camera.zoom)) {
      // Flipping at the fit: a wheel or two-finger swipe turns the page, one turn at a time.
      this.wheelTurn += Math.abs(dx) > Math.abs(dy) ? dx : dy;
      const now = performance.now();
      if (Math.abs(this.wheelTurn) > 60 && now - this.wheelTurnT > 380) {
        this.wheelTurnT = now;
        this.turnBy(this.wheelTurn > 0 ? 1 : -1);
        this.wheelTurn = 0;
      }
      return;
    }
    this.setCamera(setup ? this.pagesView(setup, next) : next);
    this.persist('camera');
  };

  protected wheelTurn = 0;

  protected wheelTurnT = 0;

  /** Go on (or back) a page, or a pair of pages when two show side by side. */
  turnBy(direction: 1 | -1): void {
    const setup = this.pages();
    if (!setup) return;
    const i = this.pageInView()?.index ?? 0;
    const step = this.spread(setup) ? 2 : 1;
    const from = flowOf(setup) === 'flip' ? this.flipStart(setup, i) : i;
    this.goToPage(from + direction * step);
  }

  protected onContextMenu = (e: Event): void => {
    e.preventDefault();
    // Only a right click opens the menu here; a long touch opens it by holding still.
    if (performance.now() - this.rightDownAt > 1500 || this.editing) return;
    this.rightDownAt = 0;
    const { x, y } = this.local(e as MouseEvent);
    const w = screenToWorld(this.camera, x, y);
    // Right-clicking something not already selected selects it, as Excalidraw does.
    const onSelection = this.handleOn(x, y, { reach: HANDLE_REACH_FINE });
    if (!onSelection) {
      const hit = this.topmostAt(w.x, w.y);
      this.select(hit ? this.pickIds(hit) : []);
    }
    this.openMenu(x, y);
  };

  protected onKeyDown = (e: KeyboardEvent): void => {
    this.keys = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
    if (this.editing) {
      if (e.key === 'Escape') this.commitEditing();
      return;
    }
    // Typing in a control elsewhere on the page is not a canvas shortcut.
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;

    // Escape with nothing picked puts Select back in hand, whatever tool was out.
    if (e.key === 'Escape' && this.selection.length === 0 && this.tool.type !== 'lasso') {
      this.request('use-lasso');
      return;
    }

    if (e.code === 'Space') {
      if (!this.spaceHeld) {
        this.spaceHeld = true;
        this.refreshCursor();
      }
      return;
    }
    // On pages, Page Up and Page Down turn the pages, and the arrows too when flipping
    // with nothing selected (with something selected, they move it).
    const setup = this.pages();
    if (setup) {
      const arrows = flowOf(setup) === 'flip' && this.selection.length === 0;
      const next = e.key === 'PageDown' || (arrows && e.key === 'ArrowRight');
      const back = e.key === 'PageUp' || (arrows && e.key === 'ArrowLeft');
      if (next || back) {
        e.preventDefault();
        this.turnBy(next ? 1 : -1);
        return;
      }
    }

    if (!setup && (e.key === 'PageDown' || e.key === 'PageUp') && this.stepFrame(e.key === 'PageDown' ? 1 : -1)) {
      e.preventDefault();
      return;
    }

    const cut = shortcutFor(e);
    if (!cut) return;
    const has = this.selection.length > 0;
    const free = has && !this.state.selection?.locked;
    const run = (ok: boolean, fn: () => void) => {
      if (!ok) return;
      e.preventDefault();
      fn();
    };
    switch (cut.kind) {
      case 'undo':
        return run(true, () => this.undo());
      case 'redo':
        return run(true, () => this.redo());
      case 'duplicate':
        return run(free, () => this.duplicateSelection());
      case 'selectAll':
        return run(true, () => this.selectAll());
      case 'delete':
        return run(free, () => this.deleteSelection());
      case 'zoomIn':
        return run(true, () => this.zoomBy(1.25));
      case 'zoomOut':
        return run(true, () => this.zoomBy(0.8));
      case 'zoomReset':
        return run(true, () => this.zoomTo(1));
      case 'fitAll':
        return run(true, () => this.fitContent());
      case 'fitSelection':
        return run(true, () => this.fitSelection());
      case 'forward':
        return run(free, () => this.bringForward());
      case 'backward':
        return run(free, () => this.sendBackward());
      case 'front':
        return run(free, () => this.bringToFront());
      case 'back':
        return run(free, () => this.sendToBack());
      case 'lock':
        return run(has, () => this.toggleLock());
      case 'nudge':
        return run(free, () => this.nudgeSelection(cut.dx, cut.dy));
      case 'edit':
        return run(has, () => this.editSelected());
      case 'deselect':
        if (has) this.select([]);
        return;
      case 'group':
        return run(free, () => this.groupSelection());
      case 'ungroup':
        return run(free, () => this.ungroupSelection());
      case 'flipX':
        return run(free, () => this.flipSelection('x'));
      case 'flipY':
        return run(free, () => this.flipSelection('y'));
      case 'align':
        return run(free, () => this.alignSelection(cut.how));
      case 'copyStyle':
        return run(has, () => this.copyStyle());
      case 'pasteStyle':
        return run(free, () => this.pasteStyle());
      default:
        // Tools and help belong to the interface.
        return;
    }
  };

  protected onKeyUp = (e: KeyboardEvent): void => {
    this.keys = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
    if (e.code === 'Space') {
      this.spaceHeld = false;
      this.refreshCursor();
    }
  };

  protected reportDebug(e: PointerEvent, samples: number): void {
    if (!this.debugListener) return;
    const now = e.timeStamp;
    for (let i = 0; i < samples; i++) this.sampleTimes.push(now);
    while (this.sampleTimes.length > 0 && now - this.sampleTimes[0] > 1000) this.sampleTimes.shift();
    this.debugListener({
      kind: e.pointerType,
      contact: Math.round(Math.max(e.width, e.height)),
      pressure: Math.round(e.pressure * 100) / 100,
      mode: this.arbiter.mode,
      pointers: this.downIds.size,
      samplesPerSec: this.sampleTimes.length,
      last: this.lastEvent,
    });
  }
}
