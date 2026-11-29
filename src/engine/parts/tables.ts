/** Tables: cells, rows and columns, typing in a cell, and dragging a border. */
import { boxCorners } from '../geometry';
import { type Patch } from '../history';
import {
  deleteCol,
  deleteRow,
  insertCol,
  insertRow,
  resizeCol,
  setCellText,
  toggleHeader,
  type TableChange,
} from '../table/edit';
import { borderAt, CELL_PAD, cellAt, cellRect, layoutTable, toLocal, toWorld, type TableLayout } from '../table/layout';
import { wordMetrics, type FinishedWord } from '../ink/neaten';
import { AUTO_INK, PENS } from '../pens';
import { canvasMeasure } from '../text';
import {
  newId,
  type SceneElement,
  type StickyElement,
  type StrokeElement,
  type TableElement,
  type TextElement,
} from '../types';
import { pageOf, writingLeft, pageRect } from '../pageSetup';
import { screenToWorld } from '../viewport';
import type { SelectionInfo, TableAction, TableData } from '../engineTypes';
import { TypingPart } from './typing';

export abstract class TablesPart extends TypingPart {
  // ── Tables ──────────────────────────────────────────────────────────────────

  /**
   * Put a table in the view, sized to its contents and selected, ready for the row and
   * column buttons. Very wide tables are narrowed to about one and a half screens.
   */
  insertTable(data: TableData, at?: { x: number; y: number }): TableElement | null {
    this.commitEditing();
    if (!data.rows.length) return null;
    const zoom = this.camera.zoom;
    const fontSize = Math.round((15 / zoom) * 100) / 100;
    const cols = Math.max(1, ...data.rows.map((r) => r.length));
    const rows = data.rows.map((r) => Array.from({ length: cols }, (_, c) => r[c] ?? { text: '' }));
    const pad = fontSize * CELL_PAD;
    const style = { font: 'sans' as const, weight: 450 };
    const widths = Array.from({ length: cols }, (_, c) => {
      let widest = 0;
      for (const row of rows.slice(0, 80)) {
        const cell = row[c];
        if (!cell?.text || (cell.span && cell.span[1] > 1)) continue;
        const weight = cell.bold || (data.header && row === rows[0]) ? 650 : 450;
        for (const line of cell.text.split('\n')) {
          widest = Math.max(widest, canvasMeasure(line, fontSize, { ...style, weight }));
        }
      }
      // An empty column (a new table) gets room to write in.
      if (widest === 0) return 110 / zoom;
      return Math.min(320 / zoom, Math.max(60 / zoom, widest + pad * 2 + 2 / zoom));
    });
    const viewW = this.width / zoom;
    const viewH = this.height / zoom;
    // On pages, a table starts at the margin and spans the writing width.
    const setup = this.pages();
    const corner0 = at
      ? screenToWorld(this.camera, at.x, at.y)
      : { x: this.camera.x + viewW / 2, y: this.camera.y + viewH * 0.14 };
    const pageI = setup
      ? pageOf(setup, this.pageTotal(setup), { minX: corner0.x, minY: corner0.y, maxX: corner0.x, maxY: corner0.y })
      : 0;
    const pageBox = setup ? pageRect(setup, pageI) : null;
    const across = setup && pageBox ? pageBox.maxX - pageBox.minX - writingLeft(setup) - 12 * (96 / 25.4) : 0;
    if (setup && widths.every((w0) => w0 === 110 / zoom)) widths.fill(across / cols);
    // Fit the screen where it can: wide columns give way (their text wraps), narrow
    // ones keep their size. Tables too wide even then run off to the right.
    const target = setup ? across : Math.max(viewW - 48 / zoom, cols * (72 / zoom));
    let fitted = widths.slice();
    for (let pass = 0; pass < 8; pass++) {
      const total = fitted.reduce((a, b) => a + b, 0);
      if (total <= target) break;
      const floor = 72 / zoom;
      const wide = fitted.reduce((n, w) => n + (w > floor ? w - floor : 0), 0);
      if (wide <= 0) break;
      const k = Math.max(0, 1 - (total - target) / wide);
      fitted = fitted.map((w) => (w > floor ? floor + (w - floor) * k : w));
    }
    const colWidths = fitted.map((w) => Math.round(w * 100) / 100);
    const w = colWidths.reduce((a, b) => a + b, 0);
    const corner = at ? screenToWorld(this.camera, at.x, at.y) : null;
    const left =
      setup && pageBox
        ? pageBox.minX + writingLeft(setup)
        : corner
          ? corner.x
          : this.camera.x + Math.min(viewW * 0.06, 24 / zoom);
    const top = corner ? corner.y : this.camera.y + viewH * 0.14;
    const draft: TableElement = {
      id: newId(),
      type: 'table',
      cx: left + w / 2,
      cy: top,
      w,
      h: 0,
      rotation: 0,
      rows,
      colWidths,
      header: data.header,
      fontSize,
      color: AUTO_INK,
      fill: 'card',
    };
    const el = this.fitOnPage([this.fitTable(draft)])[0] as TableElement;
    this.lastEvent = `table ${rows.length}×${cols}`;
    this.commit([this.scene.add(el)]);
    this.activeCell = { id: el.id, row: 0, col: 0 };
    this.select([el.id]);
    this.request('created');
    return el;
  }

  /** The one table selected, for copying or saving it. */
  selectedTable(): TableElement | null {
    const els = this.selected();
    return els.length === 1 && els[0].type === 'table' ? els[0] : null;
  }

  /** Add or remove a row or column next to the cell last tapped, or switch the header. */
  tableAction(action: TableAction): void {
    this.commitEditing();
    const t = this.selectedTable();
    if (!t || this.isLocked(t)) return;
    const { row, col } = this.cellOf(t);
    let change: TableChange;
    let next = { row, col };
    switch (action) {
      case 'row-above':
        change = insertRow(t, row);
        break;
      case 'row-below':
        change = insertRow(t, row + 1);
        next = { row: row + 1, col };
        break;
      case 'col-left':
        change = insertCol(t, col);
        break;
      case 'col-right':
        change = insertCol(t, col + 1);
        next = { row, col: col + 1 };
        break;
      case 'delete-row':
        change = deleteRow(t, row);
        next = { row: Math.max(0, Math.min(row, change.table.rows.length - 1)), col };
        break;
      case 'delete-col':
        change = deleteCol(t, col);
        next = { row, col: Math.max(0, Math.min(col, change.table.colWidths.length - 1)) };
        break;
      case 'header':
        change = toggleHeader(t);
        break;
    }
    const after = this.fitTable(change.table);
    const patches: Patch[] = [this.scene.replace(t, after)!, ...this.moveTableInk(t, after, change)];
    this.lastEvent = `table: ${action}`;
    this.activeCell = { id: t.id, ...next };
    this.commit(patches);
    this.refreshFrame();
  }

  /**
   * Type in the next cell: down a row (dr = 1) or across (dc = ±1, wrapping to the next
   * row). Tab past the last cell adds a row. With nothing being typed, starts on the cell
   * last tapped.
   */
  nextCell(dr: number, dc: number): void {
    const ed = this.editing;
    const t = (ed && this.scene.byId(ed.id)) ?? this.selectedTable();
    if (!t || t.type !== 'table' || this.isLocked(t)) return;
    if (!ed?.cell) {
      const { row, col } = this.cellOf(t);
      this.startEditing(t, false, [row, col]);
      return;
    }
    let [r, c] = ed.cell;
    this.commitEditing();
    let table = this.scene.byId(t.id) as TableElement;
    const cols = table.colWidths.length;
    if (dc) {
      c += dc;
      if (c >= cols) {
        c = 0;
        r++;
      } else if (c < 0) {
        c = cols - 1;
        r = Math.max(0, r - 1);
      }
    } else {
      r += dr;
    }
    if (r >= table.rows.length) {
      if (!dc) return;
      // Tab past the end: a new row to carry on in.
      const grown = this.fitTable(insertRow(table, table.rows.length).table);
      this.commit([this.scene.replace(table, grown)!]);
      table = grown;
    }
    this.activeCell = { id: table.id, row: r, col: c };
    this.startEditing(table, false, [r, c]);
  }

  protected onCellKey = (e: KeyboardEvent): void => {
    if (e.isComposing) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      this.nextCell(1, 0);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      this.nextCell(0, e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      this.editing?.field.blur();
    }
  };

  /** The cell last tapped in this table, kept inside it. */
  protected cellOf(t: TableElement): { row: number; col: number } {
    const a = this.activeCell?.id === t.id ? this.activeCell : { row: 0, col: 0 };
    return {
      row: Math.max(0, Math.min(a.row, t.rows.length - 1)),
      col: Math.max(0, Math.min(a.col, t.colWidths.length - 1)),
    };
  }

  protected tableInfo(els: SceneElement[]): SelectionInfo['table'] {
    if (els.length !== 1 || els[0].type !== 'table') return null;
    const t = els[0];
    const { row, col } = this.cellOf(t);
    const typing = this.editing?.id === t.id && !!this.editing.cell;
    return {
      rows: t.rows.length,
      cols: t.colWidths.length,
      header: t.header,
      row,
      col,
      fill: t.fill ?? 'card',
      typing,
    };
  }

  /** A table resized to its contents, its top-left corner where it was. */
  protected fitTable(t: TableElement): TableElement {
    const L = layoutTable(t, canvasMeasure);
    const [left, top] = toWorld(t, 0, 0);
    const w = L.width;
    const h = L.height;
    const cos = Math.cos(t.rotation);
    const sin = Math.sin(t.rotation);
    return { ...t, w, h, cx: left + (w / 2) * cos - (h / 2) * sin, cy: top + (w / 2) * sin + (h / 2) * cos };
  }

  /** Handwriting written in a table. */
  protected tableInk(id: string): StrokeElement[] {
    return this.scene.elements.filter((el): el is StrokeElement => el.type === 'stroke' && el.anchor?.table === id);
  }

  /** These elements, plus the handwriting in any table among them. */
  protected withTableInk(els: SceneElement[]): SceneElement[] {
    const ids = new Set(els.map((el) => el.id));
    const out = els.slice();
    for (const el of els) {
      if (el.type !== 'table') continue;
      for (const ink of this.tableInk(el.id)) if (!ids.has(ink.id)) out.push(ink);
    }
    return out;
  }

  /** The table changed (live, no undo step): its handwriting follows its cells. */
  protected applyTable(before: TableElement, after: TableElement): void {
    this.scene.replace(before, after);
    this.moveTableInk(before, after);
  }

  /**
   * Move a table's handwriting to where its cells now are. `change` says where old rows
   * and columns went; ink in a deleted one is deleted. Returns the patches for undo.
   */
  protected moveTableInk(before: TableElement, after: TableElement, change?: TableChange): Patch[] {
    const L0 = layoutTable(before, canvasMeasure);
    const L1 = layoutTable(after, canvasMeasure);
    const patches: Patch[] = [];
    for (const ink of this.tableInk(before.id)) {
      const a = ink.anchor!;
      const r = change ? change.row(a.row) : a.row;
      const c = change ? change.col(a.col) : a.col;
      if (r === null || c === null || r >= after.rows.length || c >= after.colWidths.length) {
        const removed = this.scene.remove(ink);
        if (removed) patches.push(removed);
        continue;
      }
      const o0 = cellRect(L0, Math.min(a.row, before.rows.length - 1), Math.min(a.col, before.colWidths.length - 1));
      const o1 = cellRect(L1, r, c);
      const [x0, y0] = toWorld(before, o0.x, o0.y);
      const [x1, y1] = toWorld(after, o1.x, o1.y);
      const dx = x1 - x0;
      const dy = y1 - y0;
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01 && r === a.row && c === a.col) continue;
      const points = ink.points.slice();
      for (let i = 0; i < points.length; i += 3) {
        points[i] = Math.round((points[i] + dx) * 100) / 100;
        points[i + 1] = Math.round((points[i + 1] + dy) * 100) / 100;
      }
      const moved: StrokeElement = { ...ink, points, anchor: { table: after.id, row: r, col: c } };
      const p = this.scene.replace(ink, moved);
      if (p) patches.push(p);
    }
    return patches;
  }

  /** Undo patches for a table edit done live: the table, and the handwriting it moved. */
  protected tablePatches(original: TableElement, current: TableElement, inkBefore: StrokeElement[]): Patch[] {
    const patches: Patch[] = [{ op: 'update', before: original, after: current }];
    for (const ink of inkBefore) {
      const now = this.scene.byId(ink.id);
      if (now && now !== ink) patches.push({ op: 'update', before: ink, after: now });
    }
    return patches;
  }

  /** How tall each row's handwriting needs the row to be. */
  protected inkRows(t: TableElement): number[] {
    const L = layoutTable({ ...t, inkRows: undefined }, canvasMeasure);
    const rows = new Array<number>(t.rows.length).fill(0);
    for (const ink of this.tableInk(t.id)) {
      const r = ink.anchor!.row;
      if (r >= rows.length) continue;
      let bottom = -Infinity;
      for (let i = 0; i < ink.points.length; i += 3) {
        bottom = Math.max(bottom, toLocal(t, ink.points[i], ink.points[i + 1])[1]);
      }
      rows[r] = Math.max(rows[r], bottom - L.rowY[r] + L.pad + ink.size / 2);
    }
    return rows;
  }

  /** If a finished stroke was written inside a table cell, it belongs to that cell. */
  protected anchorStroke(stroke: StrokeElement): StrokeElement {
    if (PENS[stroke.pen].tints) return stroke;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < stroke.points.length; i += 3) {
      minX = Math.min(minX, stroke.points[i]);
      maxX = Math.max(maxX, stroke.points[i]);
      minY = Math.min(minY, stroke.points[i + 1]);
      maxY = Math.max(maxY, stroke.points[i + 1]);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    for (let i = this.scene.elements.length - 1; i >= 0; i--) {
      const el = this.scene.elements[i];
      if (el.type !== 'table' || el.locked) continue;
      const cell = cellAt(el, layoutTable(el, canvasMeasure), cx, cy);
      if (cell) return { ...stroke, anchor: { table: el.id, row: cell[0], col: cell[1] } };
    }
    return stroke;
  }

  /** Add a stroke; one written in a table grows its row to fit. Patches for one undo step. */
  protected addStroke(stroke: StrokeElement): Patch[] {
    const patches = [this.scene.add(stroke)];
    const t = stroke.anchor && this.scene.byId(stroke.anchor.table);
    if (t?.type !== 'table') return patches;
    const after = this.fitTable({ ...t, inkRows: this.inkRows(t) });
    patches.push(this.scene.replace(t, after)!, ...this.moveTableInk(t, after));
    return patches;
  }

  /** A word written in a cell with Write as letters on becomes the cell's text. */
  protected wordIntoCell(word: FinishedWord, strokes: StrokeElement[], text: string): void {
    const t = this.scene.byId(strokes[0].anchor!.table);
    if (t?.type !== 'table') return;
    const { row, col } = strokes[0].anchor!;
    const patches: Patch[] = [];
    for (const el of strokes) {
      const removed = this.scene.remove(el);
      if (removed) patches.push(removed);
    }
    const old = t.rows[row]?.[col]?.text ?? '';
    const typed = setCellText(t, row, col, old ? `${old} ${text}` : text).table;
    const after = this.fitTable({ ...typed, inkRows: this.inkRows(typed) });
    patches.push(this.scene.replace(t, after)!, ...this.moveTableInk(t, after));
    this.lastEvent = `letters into cell: ${text}`;
    this.commit(patches, true);
    this.words.settle(word.ids, wordMetrics(strokes.map((s) => s.points)));
  }

  /** The corners of what is being typed in: a cell, or the whole box. */
  protected editorCorners(el: TextElement | StickyElement | TableElement, cell?: [number, number]): [number, number][] {
    if (el.type !== 'table' || !cell) return boxCorners(el);
    const rect = cellRect(layoutTable(el, canvasMeasure), cell[0], cell[1]);
    return [
      toWorld(el, rect.x, rect.y),
      toWorld(el, rect.x + rect.w, rect.y),
      toWorld(el, rect.x + rect.w, rect.y + rect.h),
      toWorld(el, rect.x, rect.y + rect.h),
    ];
  }

  /** Pressing on a selected table's column border starts dragging it. */
  protected startColDrag(x: number, y: number): boolean {
    const t = this.selectedTable();
    if (!t || this.isLocked(t)) return false;
    const L: TableLayout = layoutTable(t, canvasMeasure);
    const border = borderAt(t, L, x, y, 10 / this.camera.zoom);
    if (!border) return false;
    this.colDrag = { original: t, current: t, border, startX: toLocal(t, x, y)[0], inkBefore: this.tableInk(t.id) };
    this.lastEvent = 'column border';
    return true;
  }

  protected dragCol(x: number, y: number): void {
    const d = this.colDrag;
    if (!d) return;
    const lx = toLocal(d.original, x, y)[0];
    const width = d.original.colWidths[d.border - 1] + (lx - d.startX);
    const next = this.fitTable(resizeCol(d.original, d.border, width).table);
    this.applyTable(d.current, next);
    d.current = next;
    this.refreshFrame();
    this.sceneDirty = true;
    this.requestFrame();
  }
}
