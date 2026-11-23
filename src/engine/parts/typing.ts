/** Text boxes and sticky notes: the field typed into, and how the text is laid out. */
import { boxCorners } from '../geometry';
import { emptyTable, setCellText } from '../table/edit';
import { cellAt, cellRect, cellStyle, layoutTable, toWorld } from '../table/layout';
import { resolveColor } from '../pens';
import {
  canvasMeasure,
  fitSticky,
  layoutText,
  stickyInk,
  stickyScale,
  drawnSize,
  styleOf,
  TEXT_FONTS,
  LINE_HEIGHT,
  measureTextBox,
} from '../text';
import { isDarkColor, newId, type StickyElement, type TableElement, type TextElement } from '../types';
import { markupOf, readMarkup, type MarkKey, type TextMark } from '../richText';
import { STICKY_PRESETS } from '../style';
import { worldToScreen } from '../viewport';
import { FramingPart } from './framing';

export abstract class TypingPart extends FramingPart {
  // ── Text and sticky notes ───────────────────────────────────────────────────

  /** With the text or note tool: tap one to edit it, tap empty paper to add a new one. */
  protected placeOrEdit(x: number, y: number): void {
    const tool = this.tool;
    if (tool.type === 'table') {
      // A table tapped is typed in; empty paper gets a new one, typed into at once.
      const hit = this.topmostAt(x, y);
      if (hit && hit.type === 'table' && !hit.locked) {
        const cell = cellAt(hit, layoutTable(hit, canvasMeasure), x, y);
        this.activeCell = cell ? { id: hit.id, row: cell[0], col: cell[1] } : this.activeCell;
        this.select([hit.id]);
        this.request('use-lasso');
        this.startEditing(hit, false, cell ?? [0, 0]);
        return;
      }
      const at = worldToScreen(this.camera, x, y);
      const t = this.insertTable(emptyTable(tool.rows, tool.cols), at);
      if (t) this.startEditing(t, false, [0, 0]);
      return;
    }
    if (tool.type !== 'text' && tool.type !== 'sticky') return;

    const hit = this.topmostAt(x, y);
    if (hit && hit.type === tool.type && !hit.locked) {
      this.startEditing(hit, false);
      return;
    }
    if (hit && hit.type === 'table' && !hit.locked && tool.type === 'text') {
      const cell = cellAt(hit, layoutTable(hit, canvasMeasure), x, y);
      if (cell) {
        this.activeCell = { id: hit.id, row: cell[0], col: cell[1] };
        this.startEditing(hit, false, cell);
        return;
      }
    }

    let el: TextElement | StickyElement;
    if (tool.type === 'sticky') {
      const size = STICKY_PRESETS[tool.size ?? 'M'];
      el = {
        id: newId(),
        type: 'sticky',
        cx: x,
        cy: y,
        w: size.w,
        h: size.h,
        rotation: 0,
        text: '',
        color: tool.color,
        font: tool.font,
        scale: 1,
        ...(tool.weight && tool.weight !== 450 ? { weight: tool.weight } : {}),
        ...(tool.align && tool.align !== 'left' ? { align: tool.align } : {}),
        ...(tool.fontSize ? { fontSize: tool.fontSize } : {}),
      };
    } else {
      const box = measureTextBox('', tool.fontSize, canvasMeasure, { font: tool.font, weight: tool.weight });
      const at = this.textSpot(x, y, tool.fontSize);
      el = {
        id: newId(),
        type: 'text',
        cx: at.x + box.w / 2,
        cy: at.y,
        w: box.w,
        h: box.h,
        rotation: 0,
        text: '',
        color: tool.color,
        fontSize: tool.fontSize,
        font: tool.font,
        weight: tool.weight,
        ...(tool.align && tool.align !== 'left' ? { align: tool.align } : {}),
      };
    }
    this.scene.add(el);
    this.startEditing(el, true);
  }

  protected startEditing(
    el: TextElement | StickyElement | TableElement,
    isNew: boolean,
    cell?: [number, number],
  ): void {
    this.commitEditing();
    const ta = document.createElement('div');
    const inTable = el.type === 'table' && cell;
    const source = inTable ? el.rows[cell[0]]?.[cell[1]] : el.type === 'table' ? null : el;
    ta.contentEditable = 'true';
    ta.innerHTML = markupOf(source?.text ?? '', source?.marks);
    ta.setAttribute('role', 'textbox');
    ta.setAttribute('aria-multiline', 'true');
    ta.setAttribute('aria-label', inTable ? 'Table cell' : el.type === 'sticky' ? 'Sticky note text' : 'Text');
    ta.spellcheck = false;
    ta.autocapitalize = 'sentences';
    Object.assign(ta.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      margin: '0',
      border: '0',
      outline: 'none',
      background: 'transparent',
      resize: 'none',
      overflow: 'hidden',
      boxSizing: 'border-box',
      transformOrigin: '0 0',
      fontFamily: TEXT_FONTS[styleOf(el).font].family,
      fontWeight: String(styleOf(el).weight),
      userSelect: 'text',
      webkitUserSelect: 'text',
      touchAction: 'manipulation',
      whiteSpace: el.type === 'text' && !el.width ? 'pre' : 'pre-wrap',
      textAlign: el.type === 'text' || el.type === 'sticky' ? (el.align ?? 'left') : 'left',
      overflowWrap: 'anywhere',
    });
    ta.addEventListener('input', this.onEditorInput);
    ta.addEventListener('blur', this.onEditorBlur);
    ta.addEventListener('keydown', this.onFieldKey);
    ta.addEventListener('beforeinput', this.onFieldBeforeInput);
    ta.addEventListener('paste', this.onFieldPaste);
    if (inTable) ta.addEventListener('keydown', this.onCellKey);
    this.host.appendChild(ta);
    window.visualViewport?.addEventListener('resize', this.keepEditorVisible);
    window.addEventListener('resize', this.keepEditorVisible);

    this.editing = {
      id: el.id,
      isNew,
      original: isNew ? null : el,
      field: ta,
      cell: inTable ? cell : undefined,
      inkBefore: inTable ? this.tableInk(el.id) : undefined,
    };
    this.syncState();
    this.layoutEditor();
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
    ta.focus({ preventScroll: true });
    // Styled words stay as tags (<b>, <i>…), which is what the field reads back.
    try {
      document.execCommand('styleWithCSS', false, 'false');
    } catch {
      // Not supported: tags are the default anyway.
    }
    const range = document.createRange();
    range.selectNodeContents(ta);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  /** Enter makes a new line in the field (in a table, Shift+Enter does; Enter moves on). */
  protected onFieldKey = (e: KeyboardEvent): void => {
    if (e.isComposing) return;
    if (e.key === 'Enter' && (!this.editing?.cell || e.shiftKey)) {
      e.preventDefault();
      document.execCommand('insertLineBreak');
      return;
    }
    // Strikethrough has no key of its own in browsers; Ctrl+B, I and U they do themselves.
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'x') {
      e.preventDefault();
      this.formatText('s');
    }
  };

  /** Phone keyboards send a new paragraph without a key press: it becomes a new line. */
  protected onFieldBeforeInput = (e: InputEvent): void => {
    if (e.inputType !== 'insertParagraph') return;
    e.preventDefault();
    if (this.editing?.cell) this.nextCell(1, 0);
    else document.execCommand('insertLineBreak');
  };

  /** Pasted text keeps its bold, italic, underline and strikethrough, and nothing else. */
  protected onFieldPaste = (e: ClipboardEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    const html = e.clipboardData?.getData('text/html');
    const plain = e.clipboardData?.getData('text/plain') ?? '';
    let rich: { text: string; marks: TextMark[] | undefined } = {
      text: plain.replace(/\r\n?/g, '\n'),
      marks: undefined,
    };
    if (html) {
      const read = readMarkup(new DOMParser().parseFromString(html, 'text/html').body);
      if (read.text.trim()) rich = read;
    }
    const text = rich.text.replace(/\n+$/, '');
    if (!text) return;
    document.execCommand('insertHTML', false, markupOf(text, rich.marks).replace(/<br>$/, ''));
  };

  /** Bold, italic, underline or strike the words selected while typing (or what is typed next). */
  formatText(key: MarkKey): void {
    const ed = this.editing;
    if (!ed) return;
    if (document.activeElement !== ed.field) ed.field.focus({ preventScroll: true });
    const command = { b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough' }[key];
    document.execCommand(command);
    this.onEditorInput();
  }

  /** Which styles the words at the caret have, for the formatting bar. */
  formatState(): Record<MarkKey, boolean> {
    const q = (c: string) => {
      try {
        return document.queryCommandState(c);
      } catch {
        return false;
      }
    };
    return { b: q('bold'), i: q('italic'), u: q('underline'), s: q('strikeThrough') };
  }

  protected onEditorInput = (): void => {
    const ed = this.editing;
    const el = ed && this.scene.byId(ed.id);
    if (ed && el?.type === 'table' && ed.cell) {
      // The row grows or shrinks with its text, and handwriting below moves with it.
      const read = readMarkup(ed.field);
      const typed = setCellText(el, ed.cell[0], ed.cell[1], read.text).table;
      const [r, c] = ed.cell;
      typed.rows[r][c] = { ...typed.rows[r][c], marks: read.marks };
      if (!read.marks) delete typed.rows[r][c].marks;
      const next = this.fitTable(typed);
      this.applyTable(el, next);
      this.layoutEditor();
      this.keepEditorVisible();
      this.sceneDirty = true;
      this.requestFrame();
      return;
    }
    if (!ed || !el || (el.type !== 'text' && el.type !== 'sticky')) return;
    const { text, marks } = readMarkup(ed.field);

    let next: TextElement | StickyElement;
    if (el.type === 'text') {
      // The box grows down and to the right; its top-left corner stays put.
      const box = layoutText({ ...el, text, marks }, canvasMeasure);
      const [left, top] = boxCorners(el)[0];
      const cos = Math.cos(el.rotation);
      const sin = Math.sin(el.rotation);
      next = {
        ...el,
        text,
        marks,
        w: box.w,
        h: box.h,
        cx: left + (box.w / 2) * cos - (box.h / 2) * sin,
        cy: top + (box.w / 2) * sin + (box.h / 2) * cos,
      };
    } else {
      next = { ...el, text, marks };
    }
    if (!marks) delete next.marks;
    this.scene.replace(el, next);
    this.layoutEditor();
    this.keepEditorVisible();
    this.sceneDirty = true;
    this.requestFrame();
  };

  protected onEditorBlur = (): void => {
    this.commitEditing();
  };

  /** Keep the text field sitting exactly over its element as the view moves and the text grows. */
  protected layoutEditor(): void {
    const ed = this.editing;
    const el = ed && this.scene.byId(ed.id);
    if (ed && el?.type === 'table' && ed.cell) {
      const s = ed.field.style;
      const cam = this.camera;
      const L = layoutTable(el, canvasMeasure);
      const [r, c] = ed.cell;
      const rect = cellRect(L, r, c);
      const style = cellStyle(el, r, c);
      s.width = `${rect.w}px`;
      s.height = `${rect.h}px`;
      s.padding = `${L.pad}px`;
      s.fontSize = `${drawnSize(el.fontSize, style)}px`;
      s.lineHeight = `${el.fontSize * LINE_HEIGHT}px`;
      s.fontFamily = TEXT_FONTS[style.font].family;
      s.fontWeight = String(style.weight);
      s.color = resolveColor(el.color, isDarkColor(this.paper.color));
      s.caretColor = s.color;
      s.background = isDarkColor(this.paper.color) ? 'rgba(255,255,255,0.06)' : 'rgba(20,22,34,0.04)';
      const [left, top] = toWorld(el, rect.x, rect.y);
      const sx = (left - cam.x) * cam.zoom;
      const sy = (top - cam.y) * cam.zoom;
      s.transform = `translate(${sx}px, ${sy}px) rotate(${el.rotation}rad) scale(${cam.zoom})`;
      return;
    }
    if (!ed || !el || (el.type !== 'text' && el.type !== 'sticky')) return;
    const s = ed.field.style;
    const cam = this.camera;
    const dark = isDarkColor(this.paper.color);

    if (el.type === 'sticky') {
      const style = styleOf(el);
      const fit = fitSticky(el.text, el.w, el.h, canvasMeasure, style, {
        scale: stickyScale(el),
        fontSize: el.fontSize,
      });
      s.width = `${el.w}px`;
      s.height = `${el.h}px`;
      s.padding = `${fit.pad}px`;
      s.fontSize = `${drawnSize(fit.fontSize, style)}px`;
      s.lineHeight = `${fit.fontSize * LINE_HEIGHT}px`;
      s.fontFamily = TEXT_FONTS[style.font].family;
      s.fontWeight = String(style.weight);
      s.color = stickyInk(el.color);
      s.caretColor = s.color;
      s.textAlign = el.align ?? 'left';
    } else {
      // A little spare width so the caret never forces a wrap (unless it wraps by design).
      s.width = el.width ? `${el.w}px` : `${el.w + el.fontSize}px`;
      s.textAlign = el.align ?? 'left';
      s.height = `${el.h}px`;
      s.padding = '0';
      const style = styleOf(el);
      s.fontSize = `${drawnSize(el.fontSize, style)}px`;
      s.lineHeight = `${el.fontSize * LINE_HEIGHT}px`;
      s.fontFamily = TEXT_FONTS[style.font].family;
      s.fontWeight = String(style.weight);
      s.color = resolveColor(el.color, dark);
      s.caretColor = s.color;
    }
    const [left, top] = boxCorners(el)[0];
    const sx = (left - cam.x) * cam.zoom;
    const sy = (top - cam.y) * cam.zoom;
    s.transform = `translate(${sx}px, ${sy}px) rotate(${el.rotation}rad) scale(${cam.zoom})`;
  }

  /** Finish typing: keep the result as one undoable step, or drop an empty text box. */
  /**
   * The on-screen keyboard covers the bottom of the screen: move the page up just enough
   * that the box being typed in sits above it.
   */
  protected keepEditorVisible = (): void => {
    const ed = this.editing;
    const el = ed && this.scene.byId(ed.id);
    if (!ed || !el || (el.type !== 'text' && el.type !== 'sticky' && el.type !== 'table')) return;
    const vv = window.visualViewport;
    const hostTop = this.host.getBoundingClientRect().top;
    // The bottom of what can be seen, in the canvas's own pixels.
    const visible = (vv ? vv.offsetTop + vv.height : window.innerHeight) - hostTop;
    let bottom = -Infinity;
    for (const [, y] of this.editorCorners(el, ed.cell))
      bottom = Math.max(bottom, (y - this.camera.y) * this.camera.zoom);
    const margin = 24;
    const over = bottom + margin - visible;
    if (over <= 0) return;
    const before = this.keyboardPan?.before ?? this.camera;
    const after = { ...this.camera, y: this.camera.y + over / this.camera.zoom };
    this.setCamera(after);
    this.keyboardPan = { before, after };
  };

  protected commitEditing(): void {
    const ed = this.editing;
    if (!ed) return;
    this.editing = null;
    queueMicrotask(() => this.syncState());
    window.visualViewport?.removeEventListener('resize', this.keepEditorVisible);
    window.removeEventListener('resize', this.keepEditorVisible);
    // The page moved only for the keyboard: put it back, unless the person moved it since.
    const pan = this.keyboardPan;
    this.keyboardPan = null;
    if (pan && this.camera.x === pan.after.x && this.camera.y === pan.after.y && this.camera.zoom === pan.after.zoom) {
      this.animateTo(pan.before, 260);
    }
    ed.field.removeEventListener('blur', this.onEditorBlur);
    ed.field.removeEventListener('input', this.onEditorInput);
    ed.field.removeEventListener('keydown', this.onCellKey);
    ed.field.removeEventListener('keydown', this.onFieldKey);
    ed.field.removeEventListener('beforeinput', this.onFieldBeforeInput);
    ed.field.removeEventListener('paste', this.onFieldPaste);
    ed.field.remove();

    const table = this.scene.byId(ed.id);
    if (table?.type === 'table' && ed.original?.type === 'table') {
      // One undo step for the cell, with any handwriting its row moved.
      if (table !== ed.original) this.commit(this.tablePatches(ed.original, table, ed.inkBefore ?? []), true);
      this.lastEvent = 'cell';
      this.refreshFrame();
      this.afterDocChange();
      return;
    }

    let el = this.scene.byId(ed.id);
    if (el && (el.type === 'text' || el.type === 'sticky')) {
      // A text box typed past the page's edge comes back onto it.
      const fitted = this.fitOnPage([el])[0];
      if (fitted !== el) {
        this.scene.replace(el, fitted);
        el = fitted;
      }
    }
    if (el && (el.type === 'text' || el.type === 'sticky')) {
      const emptyText = el.type === 'text' && el.text.trim() === '';
      if (ed.isNew) {
        if (emptyText) {
          this.scene.remove(el);
        } else {
          this.history.commit([{ op: 'add', el, index: this.scene.elements.indexOf(el) }]);
        }
      } else if (ed.original) {
        if (emptyText) {
          this.scene.replace(el, ed.original);
          const removed = this.scene.remove(ed.original);
          if (removed) this.history.commit([removed]);
        } else if (
          ed.original.type !== 'table' &&
          (el.text !== ed.original.text || JSON.stringify(el.marks) !== JSON.stringify(ed.original.marks))
        ) {
          this.history.commit([{ op: 'update', before: ed.original, after: el }]);
        }
      }
    }
    this.lastEvent = 'text';
    if (ed.isNew && el && this.scene.byId(el.id)) this.selection = [el.id];
    this.refreshFrame();
    this.afterDocChange();
    if (ed.isNew) this.request('placed');
  }
}
