/** Text boxes and sticky notes: the field typed into, and how the text is laid out. */
import { MM, pageIndexAt, pageRect } from '../pageSetup';
import { caretOverflow, undoScroll } from '../caret';
import { highlightField } from '../spelling';
import { FieldHistory } from '../fieldHistory';
import { boxCorners } from '../geometry';
import { emptyTable, setCellText } from '../table/edit';
import { cellAt, cellRect, cellStyle, layoutTable, toWorld } from '../table/layout';
import { resolveColor } from '../pens';
import {
  canvasMeasure,
  fitSticky,
  layoutText,
  stickyInk,
  stickyLayout,
  stickyScale,
  drawnSize,
  styleOf,
  TEXT_FONTS,
  LINE_HEIGHT,
  measureTextBox,
} from '../text';
import { isDarkColor, newId, type StickyElement, type TableElement, type TextElement } from '../types';
import {
  flagsOf,
  marksFromFlags,
  markupOf,
  normalizeMarks,
  readMarkup,
  type MarkKey,
  type TextMark,
} from '../richText';
import {
  markdownText,
  normalizeBlocks,
  type Block,
  type BlockKind,
  type BlockLayout,
  type CalloutIcon,
  type CalloutTone,
} from '../blocks';
import {
  blockOf,
  caretOffset,
  decorateField,
  ensureFieldStyles,
  FIELD_CLASS,
  fieldMarkup,
  isEmptyParagraph,
  markdownBlock,
  paragraphAt,
  paragraphs,
  placeCaret,
  readField,
  selectedParagraphs,
  setBlock,
} from '../blockField';
import { STICKY_PRESETS } from '../style';
import { worldToScreen } from '../viewport';
import { FramingPart } from './framing';

/** Room kept free at a page's right edge, where typed lines wrap. */
const PAGE_RIGHT_MARGIN = 12 * MM;

export abstract class TypingPart extends FramingPart {
  // ── Text and sticky notes ───────────────────────────────────────────────────

  /** With the text or note tool: tap one to edit it, tap empty paper to add a new one. */
  protected placeOrEdit(x: number, y: number): void {
    const tool = this.tool;
    if (tool.type === 'table') {
      // A table tapped is typed in; empty paper gets a new one, typed into at once.
      const hit = this.topmostAt(x, y);
      if (hit && hit.type === 'table' && !this.isLocked(hit)) {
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
    if (this.tickTodoAt(x, y)) return;

    const hit = this.topmostAt(x, y);
    // Either tool types into a text box or note it lands on, rather than stacking a new one.
    if (hit && (hit.type === 'text' || hit.type === 'sticky') && !this.isLocked(hit)) {
      this.startEditing(hit, false);
      return;
    }
    if (hit && hit.type !== 'table' && this.pickOnClick(x, y)) return;
    if (hit && hit.type === 'table' && !this.isLocked(hit) && tool.type === 'text') {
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

  /** The to-do box at a world point, in the topmost text box or note there; null when there is none. */
  protected todoBoxAt(x: number, y: number): { el: TextElement | StickyElement; paragraph: number } | null {
    const el = this.topmostAt(x, y);
    if (!el || this.isLocked(el) || this.viewOnly || (el.type !== 'text' && el.type !== 'sticky') || !el.blocks)
      return null;
    if (!el.blocks.some((b) => b?.kind === 'todo')) return null;
    // The point in the element's own frame, its middle at 0.
    const cos = Math.cos(-el.rotation);
    const sin = Math.sin(-el.rotation);
    const dx = x - el.cx;
    const dy = y - el.cy;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    let layout: BlockLayout;
    let left: number;
    let top: number;
    let size: number;
    if (el.type === 'text') {
      layout = layoutText(el, canvasMeasure).layout;
      left = -el.w / 2;
      top = -el.h / 2;
      size = el.fontSize;
    } else {
      const fit = stickyLayout(el, canvasMeasure);
      layout = fit.layout;
      left = -el.w / 2 + fit.pad;
      const textH = fit.layout.h;
      top = el.valign === 'middle' ? Math.max(-textH / 2, -el.h / 2 + fit.pad) : -el.h / 2 + fit.pad;
      size = fit.fontSize;
    }
    // A little slop round the box, for a fingertip.
    const slop = Math.max(size * 0.35, 6 / this.camera.zoom);
    for (const m of layout.markers) {
      if (m.kind !== 'todo') continue;
      const bx = left + m.x;
      const by = top + m.y - m.size / 2;
      if (lx >= bx - slop && lx <= bx + m.size + slop && ly >= by - slop && ly <= by + m.size + slop) {
        return { el, paragraph: m.paragraph };
      }
    }
    return null;
  }

  /**
   * Tick (or untick) the to-do whose box is at a world point: one undo step, saved and
   * sent like any other change. False when there is no to-do box there.
   */
  protected tickTodoAt(x: number, y: number): boolean {
    const hit = this.todoBoxAt(x, y);
    if (!hit) return false;
    const { el, paragraph } = hit;
    const was = el.blocks?.[paragraph];
    if (!was) return false;
    const blocks = el.blocks!.map((b, i) =>
      i === paragraph && b ? ({ ...b, done: b.done ? undefined : true } as Block) : b,
    );
    const next = { ...el, blocks: normalizeBlocks(el.text, blocks) };
    this.lastEvent = was.done ? 'untick' : 'tick';
    const patch = this.scene.replace(el, next);
    if (patch) this.commit([patch]);
    return true;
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
    // Text boxes and notes have a paragraph per <div>, so each can be a list item, quote
    // or callout; a table cell's lines are just separated by <br>.
    const blockField = el.type !== 'table';
    if (blockField) {
      ensureFieldStyles();
      ta.className = FIELD_CLASS;
      ta.innerHTML = fieldMarkup(el.text, el.marks, el.blocks);
    } else {
      ta.innerHTML = markupOf(source?.text ?? '', source?.marks);
    }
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
    ta.addEventListener('input', blockField ? this.onFieldInput : this.onEditorInput);
    ta.addEventListener('blur', this.onEditorBlur);
    ta.addEventListener('keydown', this.onFieldKey);
    ta.addEventListener('beforeinput', this.onFieldBeforeInput);
    ta.addEventListener('paste', this.onFieldPaste);
    if (inTable) ta.addEventListener('keydown', this.onCellKey);
    if (blockField) ta.addEventListener('pointerdown', this.onFieldPointer);
    this.host.appendChild(ta);
    window.visualViewport?.addEventListener('resize', this.keepEditorVisible);
    window.addEventListener('resize', this.keepEditorVisible);
    document.addEventListener('scroll', this.unscroll, true);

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
    // Styled words stay as tags (<b>, <i>…), which is what the field reads back; a new
    // paragraph is a <div>, like the ones the field is made of.
    try {
      document.execCommand('styleWithCSS', false, 'false');
      document.execCommand('defaultParagraphSeparator', false, 'div');
    } catch {
      // Not supported: tags and divs are the usual defaults anyway.
    }
    if (blockField) {
      placeCaret(ta, paragraphs(ta).length - 1, Infinity);
      this.editing.history = new FieldHistory(ta);
      this.lightField();
      return;
    }
    const range = document.createRange();
    range.selectNodeContents(ta);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    this.editing.history = new FieldHistory(ta);
  }

  /**
   * In a text box or note, Enter starts a new paragraph of the same kind, Backspace at the
   * start of a list item or quote takes its format off, and Tab indents list items. In a
   * table, Shift+Enter makes a new line (Enter moves on).
   */
  protected onFieldKey = (e: KeyboardEvent): void => {
    if (e.isComposing) return;
    // Undo and redo are the field's own (see fieldHistory.ts), never the browser's.
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || key === 'y')) {
      e.preventDefault();
      this.undoTyping(key === 'y' || e.shiftKey);
      return;
    }
    if (this.editing && !this.editing.cell) {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.blockEnter();
        return;
      }
      if (e.key === 'Backspace' && this.blockBackspace()) {
        e.preventDefault();
        return;
      }
      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && this.indentBlock(e.shiftKey ? -1 : 1)) {
        e.preventDefault();
        return;
      }
    } else if (e.key === 'Enter' && e.shiftKey) {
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

  /**
   * Phone keyboards send a new paragraph without a key press: in a table it moves to the
   * next cell, elsewhere it is Enter.
   */
  protected onFieldBeforeInput = (e: InputEvent): void => {
    // Undo from the browser's menu, or a phone's shake or keyboard button.
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
      e.preventDefault();
      this.undoTyping(e.inputType === 'historyRedo');
      return;
    }
    this.fieldInput = { kind: e.inputType, data: e.data };
    const cell = !!this.editing?.cell;
    if (e.inputType === 'insertParagraph' || (!cell && e.inputType === 'insertLineBreak')) {
      e.preventDefault();
      if (cell) this.nextCell(1, 0);
      else this.blockEnter();
      return;
    }
  };

  /** Typing in a text box or note: a Markdown prefix just finished turns its line into a block. */
  protected onFieldInput = (e: Event): void => {
    const type = (e as InputEvent).inputType;
    if ((type === 'insertText' || type === 'insertCompositionText') && this.markdownShortcut()) return;
    this.onEditorInput();
  };

  /** A new paragraph at the caret, of the same kind; an empty list item steps out a level, or out of the list. */
  protected blockEnter(): void {
    const ed = this.editing;
    const sel = window.getSelection();
    if (!ed || !sel?.rangeCount) return;
    const p = paragraphAt(ed.field, sel.anchorNode, sel.anchorOffset);
    const b = p ? blockOf(p) : null;
    if (p && b && isEmptyParagraph(p)) {
      setBlock(p, b.level ? { ...b, level: b.level - 1 } : null);
    } else {
      document.execCommand('insertParagraph');
      const q = paragraphAt(ed.field, sel.anchorNode, sel.anchorOffset);
      // A new to-do starts unticked; the browser may or may not have copied the kind over.
      if (q && q !== p) setBlock(q, b ? { ...b, done: undefined } : null);
    }
    this.onEditorInput();
  }

  /** Backspace at the very start of a formatted paragraph: out a level, or back to plain. */
  protected blockBackspace(): boolean {
    const ed = this.editing;
    const sel = window.getSelection();
    if (!ed || !sel?.rangeCount) return false;
    const p = paragraphAt(ed.field, sel.anchorNode, sel.anchorOffset);
    const b = p ? blockOf(p) : null;
    if (!p || !b || caretOffset(p) !== 0) return false;
    setBlock(p, b.level ? { ...b, level: b.level - 1 } : null);
    this.onEditorInput();
    this.announceFormat();
    return true;
  }

  /**
   * "- ", "1. ", "[] " or "> " just typed at the start of a plain paragraph: it becomes
   * that kind. Checked after the input lands, so it works however the keyboard sent the
   * space (key by key, a whole word, or through a phone keyboard's composition).
   */
  protected markdownShortcut(): boolean {
    const ed = this.editing;
    const sel = window.getSelection();
    if (!ed || ed.cell || !sel?.rangeCount || !sel.isCollapsed) return false;
    const p = paragraphAt(ed.field, sel.anchorNode, sel.anchorOffset);
    if (!p || blockOf(p)) return false;
    const off = caretOffset(p);
    if (off === null || off < 2 || off > 5) return false;
    const typed = (p.textContent ?? '').slice(0, off);
    // Browsers keep a trailing space in editable text as a non-breaking one.
    if (!/[ \u00a0]$/.test(typed)) return false;
    const b = markdownBlock(typed.slice(0, -1));
    if (!b) return false;
    // The prefix goes the way typing does, so the field's own undo can bring it back.
    const at = sel.getRangeAt(0);
    const range = document.createRange();
    range.setStart(p, 0);
    range.setEnd(at.startContainer, at.startOffset);
    sel.removeAllRanges();
    sel.addRange(range);
    if (!document.execCommand?.('delete')) range.deleteContents();
    // Deleting a paragraph's whole text can leave the browser a new paragraph in its place.
    const now = p.isConnected ? p : paragraphAt(ed.field, sel.anchorNode, sel.anchorOffset);
    if (now) setBlock(now, b);
    this.onEditorInput();
    this.announceFormat();
    return true;
  }

  /** A tap on a to-do's box while typing ticks it, and leaves the caret where it was. */
  protected onFieldPointer = (e: PointerEvent): void => {
    const ed = this.editing;
    if (!ed) return;
    const p = paragraphAt(ed.field, e.target as Node);
    const b = p ? blockOf(p) : null;
    if (!p || b?.kind !== 'todo') return;
    const x = (e.clientX - p.getBoundingClientRect().left) / this.camera.zoom;
    if (x > parseFloat(p.style.paddingLeft || '0')) return;
    e.preventDefault();
    e.stopPropagation();
    setBlock(p, { ...b, done: b.done ? undefined : true });
    this.onEditorInput();
    this.announceFormat();
  };

  /**
   * Pasted text keeps its bold, italic, underline and strikethrough, and (in a text box or
   * note) its lists, to-dos and quotes; nothing else.
   */
  protected onFieldPaste = (e: ClipboardEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    const html = e.clipboardData?.getData('text/html');
    const plain = e.clipboardData?.getData('text/plain') ?? '';
    let rich: { text: string; marks: TextMark[] | undefined; blocks?: (Block | null)[] } = {
      text: plain.replace(/\r\n?/g, '\n'),
      marks: undefined,
    };
    if (html) {
      const read = readMarkup(new DOMParser().parseFromString(html, 'text/html').body);
      if (read.text.trim()) rich = read;
    } else if (!this.editing?.cell) {
      rich = { ...rich, ...markdownText(rich.text) };
    }
    const text = rich.text.replace(/\n+$/, '');
    if (!text) return;
    if (this.editing && !this.editing.cell && (text.includes('\n') || rich.blocks)) {
      this.pasteParagraphs({ text, marks: rich.marks, blocks: normalizeBlocks(text, rich.blocks) });
      return;
    }
    document.execCommand('insertHTML', false, markupOf(text, rich.marks).replace(/<br>$/, ''));
  };

  /** Paragraphs pasted in at the caret: the first joins the caret's paragraph, the rest follow it. */
  protected pasteParagraphs(add: { text: string; marks?: TextMark[]; blocks?: (Block | null)[] }): void {
    const ed = this.editing;
    const sel = window.getSelection();
    if (!ed || !sel?.rangeCount) return;
    if (!sel.isCollapsed) document.execCommand?.('delete');
    const divs = paragraphs(ed.field);
    const p = paragraphAt(ed.field, sel.anchorNode, sel.anchorOffset) ?? divs[divs.length - 1];
    const index = divs.indexOf(p);
    const off = caretOffset(p) ?? (p.textContent ?? '').length;
    const cur = readField(ed.field);
    const paras = cur.text.split('\n');
    const at = paras.slice(0, index).reduce((n, t) => n + t.length + 1, 0) + off;
    const text = cur.text.slice(0, at) + add.text + cur.text.slice(at);
    // Styles: the pasted ones slot in at the caret, the rest move along.
    const was = flagsOf(cur.text.length, cur.marks);
    const flags = new Uint8Array(text.length);
    flags.set(was.subarray(0, at), 0);
    flags.set(flagsOf(add.text.length, add.marks), at);
    flags.set(was.subarray(at), at + add.text.length);
    const pasted = add.text.split('\n');
    const before = cur.blocks ?? [];
    const own = add.blocks ?? [];
    // An empty paragraph takes the first pasted one's kind; otherwise it keeps its own.
    const first = (paras[index] ?? '').length ? (before[index] ?? null) : (own[0] ?? before[index] ?? null);
    const blocks: (Block | null)[] = [
      ...paras.slice(0, index).map((_, k) => before[k] ?? null),
      first,
      ...pasted.slice(1).map((_, k) => own[k + 1] ?? null),
      ...paras.slice(index + 1).map((_, k) => before[index + 1 + k] ?? null),
    ];
    ed.field.innerHTML = fieldMarkup(
      text,
      normalizeMarks(text.length, marksFromFlags(flags)),
      normalizeBlocks(text, blocks),
    );
    const last = pasted[pasted.length - 1].length + (pasted.length === 1 ? off : 0);
    placeCaret(ed.field, index + pasted.length - 1, last);
    this.onEditorInput();
  }

  /** Bold, italic, underline or strike the words selected while typing (or what is typed next). */
  formatText(key: MarkKey): void {
    const ed = this.editing;
    if (!ed) return;
    if (document.activeElement !== ed.field) ed.field.focus({ preventScroll: true });
    const command = { b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough' }[key];
    document.execCommand(command);
    this.onEditorInput();
  }

  /**
   * Turn the paragraphs at the caret (or in the selection) into a kind of paragraph, or
   * back to plain if they all are that kind already. List items keep their level.
   */
  formatBlock(kind: BlockKind | 'plain'): void {
    const ed = this.editing;
    if (!ed || ed.cell) return;
    if (document.activeElement !== ed.field) ed.field.focus({ preventScroll: true });
    const divs = selectedParagraphs(ed.field);
    if (!divs.length) return;
    const all = kind !== 'plain' && divs.every((d) => blockOf(d)?.kind === kind);
    const callout = divs.map(blockOf).find((b) => b?.kind === 'callout');
    for (const d of divs) {
      const was = blockOf(d);
      if (kind === 'plain' || all) setBlock(d, null);
      else setBlock(d, { kind, level: was?.level, icon: callout?.icon, tone: callout?.tone });
    }
    this.onEditorInput();
    this.announceFormat();
  }

  /** List items and to-dos at the caret (or in the selection) in or out a level. False when none are list items. */
  indentBlock(delta: 1 | -1): boolean {
    const ed = this.editing;
    if (!ed || ed.cell) return false;
    const divs = selectedParagraphs(ed.field).filter((d) => {
      const k = blockOf(d)?.kind;
      return k === 'bullet' || k === 'number' || k === 'todo';
    });
    if (!divs.length) return false;
    for (const d of divs) {
      const b = blockOf(d)!;
      setBlock(d, { ...b, level: Math.max(0, Math.min(3, (b.level ?? 0) + delta)) });
    }
    this.onEditorInput();
    this.announceFormat();
    return true;
  }

  /** A new icon or tint for the callout the caret is in: the whole callout, all its paragraphs. */
  setCallout(patch: { icon?: CalloutIcon; tone?: CalloutTone }): void {
    const ed = this.editing;
    const sel = window.getSelection();
    if (!ed || ed.cell || !sel?.rangeCount) return;
    if (document.activeElement !== ed.field) ed.field.focus({ preventScroll: true });
    const divs = paragraphs(ed.field);
    const p = paragraphAt(ed.field, sel.anchorNode, sel.anchorOffset);
    const at = p ? divs.indexOf(p) : -1;
    const b = p ? blockOf(p) : null;
    if (at < 0 || b?.kind !== 'callout') return;
    const tone = b.tone ?? 'yellow';
    const same = (d: HTMLElement) => {
      const o = blockOf(d);
      return o?.kind === 'callout' && (o.tone ?? 'yellow') === tone;
    };
    let i = at;
    let j = at;
    while (i > 0 && same(divs[i - 1])) i--;
    while (j < divs.length - 1 && same(divs[j + 1])) j++;
    for (let k = i; k <= j; k++) setBlock(divs[k], { ...blockOf(divs[k])!, ...patch });
    this.onEditorInput();
    this.announceFormat();
  }

  /**
   * A paragraph's format changed without the caret moving: say so the way the caret
   * moving does, so the format bar and the options panel show it.
   */
  protected announceFormat(): void {
    document.dispatchEvent(new Event('selectionchange'));
  }

  /** The paragraph format at the caret, for the formatting bar; null in plain text or a table cell. */
  blockState(): Block | null {
    const ed = this.editing;
    const sel = window.getSelection();
    if (!ed || ed.cell || !sel?.rangeCount) return null;
    const p = paragraphAt(ed.field, sel.anchorNode, sel.anchorOffset);
    return p ? blockOf(p) : null;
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
    ed?.history?.record(this.fieldInput?.kind, this.fieldInput?.data);
    this.fieldInput = null;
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
    const { text, marks, blocks } = readField(ed.field);

    let next: TextElement | StickyElement;
    if (el.type === 'text') {
      // The box grows down and to the right; its top-left corner stays put. On a page it
      // wraps at the page's right margin rather than running off the paper.
      let width = el.width;
      const room = width ? null : this.roomOnPage(el);
      if (room !== null && layoutText({ ...el, text, marks, blocks }, canvasMeasure).w > room) width = room;
      const box = layoutText({ ...el, text, marks, blocks, width }, canvasMeasure);
      const [left, top] = boxCorners(el)[0];
      const cos = Math.cos(el.rotation);
      const sin = Math.sin(el.rotation);
      next = {
        ...el,
        text,
        marks,
        blocks,
        ...(width ? { width } : {}),
        w: box.w,
        h: box.h,
        cx: left + (box.w / 2) * cos - (box.h / 2) * sin,
        cy: top + (box.w / 2) * sin + (box.h / 2) * cos,
      };
    } else {
      next = { ...el, text, marks, blocks };
    }
    if (!marks) delete next.marks;
    if (!blocks) delete next.blocks;
    this.scene.replace(el, next);
    this.followLive([next.id]);
    this.layoutEditor();
    this.keepEditorVisible();
    this.lightField();
    this.sceneDirty = true;
    this.requestFrame();
  };

  /**
   * Light spelling and grammar problems in the field being typed in, while its text is
   * still as it was checked; they come back once the checker has read the new text.
   */
  protected lightField(): void {
    const ed = this.editing;
    const el = ed && !ed.cell ? this.scene.byId(ed.id) : null;
    if (!ed || !el || (el.type !== 'text' && el.type !== 'sticky')) {
      highlightField(null, []);
      return;
    }
    highlightField(
      ed.field,
      this.problems.filter((p) => p.id === el.id && !p.cell && p.text === el.text),
    );
  }

  /**
   * How wide a text box may grow from its left edge before it reaches the right margin of
   * the page it starts on; null off the pages, or for a box turned at an angle.
   */
  protected roomOnPage(el: TextElement): number | null {
    const setup = this.pages();
    if (!setup || el.rotation) return null;
    const [left, top] = boxCorners(el)[0];
    const page = pageRect(setup, pageIndexAt(setup, left, top));
    if (left < page.minX || left > page.maxX || top < page.minY || top > page.maxY) return null;
    return Math.max(el.fontSize * 2, page.maxX - PAGE_RIGHT_MARGIN - left);
  }

  /** Undo (or redo) a step of typing in the open field, and let the text box follow. */
  protected undoTyping(redo: boolean): void {
    const history = this.editing?.history;
    if (!history || !(redo ? history.redo() : history.undo())) return;
    this.onEditorInput();
  }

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
        marks: el.marks,
        blocks: el.blocks,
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
      decorateField(ed.field, fit.fontSize, { dark: isDarkColor(el.color), ink: s.color });
    } else {
      // A little spare width so the caret never forces a wrap (unless it wraps by design).
      s.width = el.width ? `${el.w}px` : `${el.w + el.fontSize}px`;
      // A box can start wrapping as it is typed (at a page's edge).
      s.whiteSpace = el.width ? 'pre-wrap' : 'pre';
      s.textAlign = el.align ?? 'left';
      // As tall as its text lays out, even if the box was stored at another height.
      s.height = `${Math.max(el.h, layoutText(el, canvasMeasure).h)}px`;
      s.padding = '0';
      const style = styleOf(el);
      s.fontSize = `${drawnSize(el.fontSize, style)}px`;
      s.lineHeight = `${el.fontSize * LINE_HEIGHT}px`;
      s.fontFamily = TEXT_FONTS[style.font].family;
      s.fontWeight = String(style.weight);
      s.color = resolveColor(el.color, dark);
      s.caretColor = s.color;
      decorateField(ed.field, el.fontSize, { dark, ink: s.color, spare: el.width ? 0 : el.fontSize });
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
    if (over > 0) {
      const before = this.keyboardPan?.before ?? this.camera;
      const after = { ...this.camera, y: this.camera.y + over / this.camera.zoom };
      this.setCamera(after);
      this.keyboardPan = { before, after };
    }
    this.followCaret();
  };

  /**
   * A line typed past the edge of the screen: slide the page along so the caret stays in
   * sight, left, right or top, as the keyboard's pan does for the bottom. Left alone, the
   * browser would scroll the editor itself sideways instead, leaving a blank strip.
   */
  protected followCaret(): void {
    if (!this.editing) return;
    const { dx, dy } = caretOverflow(this.editing.field, this.host.getBoundingClientRect());
    if (dx === 0 && dy === 0) return;
    const cam = this.camera;
    this.setCamera({ ...cam, x: cam.x + dx / cam.zoom, y: cam.y + dy / cam.zoom });
  }

  /** Anything around the canvas that the browser scrolled to show the caret goes back. */
  protected unscroll = (e: Event): void => undoScroll(e, this.host);

  protected commitEditing(): void {
    const ed = this.editing;
    if (!ed) return;
    this.editing = null;
    queueMicrotask(() => this.syncState());
    window.visualViewport?.removeEventListener('resize', this.keepEditorVisible);
    window.removeEventListener('resize', this.keepEditorVisible);
    document.removeEventListener('scroll', this.unscroll, true);
    // The page moved only for the keyboard: put it back, unless the person moved it since.
    const pan = this.keyboardPan;
    this.keyboardPan = null;
    if (pan && this.camera.x === pan.after.x && this.camera.y === pan.after.y && this.camera.zoom === pan.after.zoom) {
      this.animateTo(pan.before, 260);
    }
    ed.field.removeEventListener('blur', this.onEditorBlur);
    ed.field.removeEventListener('input', this.onEditorInput);
    ed.field.removeEventListener('input', this.onFieldInput);
    ed.field.removeEventListener('keydown', this.onCellKey);
    ed.field.removeEventListener('keydown', this.onFieldKey);
    ed.field.removeEventListener('beforeinput', this.onFieldBeforeInput);
    ed.field.removeEventListener('paste', this.onFieldPaste);
    ed.field.removeEventListener('pointerdown', this.onFieldPointer);
    ed.field.remove();
    highlightField(null, []);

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
          this.history.commit(this.withConnectors([{ op: 'add', el, index: this.scene.elements.indexOf(el) }]));
        }
      } else if (ed.original) {
        if (emptyText) {
          this.scene.replace(el, ed.original);
          const removed = this.scene.remove(ed.original);
          if (removed) this.history.commit(this.withConnectors([removed]));
        } else if (
          ed.original.type !== 'table' &&
          (el.text !== ed.original.text ||
            JSON.stringify(el.marks) !== JSON.stringify(ed.original.marks) ||
            JSON.stringify(el.blocks) !== JSON.stringify(ed.original.blocks))
        ) {
          this.history.commit(this.withConnectors([{ op: 'update', before: ed.original, after: el }]));
        }
      }
    }
    this.lastEvent = 'text';
    // Typed with the Text or Note tool: the box stays picked, and Select comes back to hand.
    const handBack = ed.isNew || this.tool.type === 'text' || this.tool.type === 'sticky';
    if (handBack && el && this.scene.byId(el.id)) this.selection = [el.id];
    this.refreshFrame();
    this.afterDocChange();
    if (handBack) this.request('placed');
  }
}
