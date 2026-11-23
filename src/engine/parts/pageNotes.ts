/** Pages notes: the column of pages, keeping the view on them, and page headers. */
import { transformElement, type Similarity } from '../elements';
import { boundsOf, intersects, unionBounds } from '../geometry';
import { type Patch } from '../history';
import { type PointerSample } from '../input/arbiter';
import { newId, type Bounds, type Paper, type SceneElement } from '../types';
import {
  activePages,
  flowOf,
  ghostRect,
  headerDate,
  pageAt,
  pageIndexAt,
  pageOf,
  pagePitch,
  ruleNear,
  writingLeft,
  pageRect,
  pageSize,
  type PageHeader,
  type PageSetup,
} from '../pageSetup';
import { screenToWorld } from '../viewport';
import { TAP_LENGTH } from './shared';
import { TablesPart } from './tables';

export abstract class PageNotesPart extends TablesPart {
  // ── Class mode: pages ───────────────────────────────────────────────────────

  /** The paper as it stands, for the interface to keep in step after the engine changed it. */
  currentPaper(): Paper {
    return this.paper;
  }

  /** Undo or redo of a page layout change puts the paper back too. */
  protected restorePaper = (paper: Paper): void => {
    this.paper = paper;
    this.pageCountCache = null;
    this.sceneDirty = true;
    this.liveDirty = true;
    this.viewMoved = true;
    this.requestFrame();
    this.persist('meta');
    this.request('paper');
    const setup = this.pages();
    if (setup) this.settleOnPages();
  };

  protected layoutChanged(a: PageSetup, b: PageSetup): boolean {
    return (
      a.size !== b.size || a.orientation !== b.orientation || flowOf(a) !== flowOf(b) || a.x !== b.x || a.y !== b.y
    );
  }

  /**
   * New page size, orientation or flow: each page's writing goes with its page, keeping
   * its place from the page's top-left corner, and shrinks to fit a smaller page. One
   * step to undo, paper and all.
   */
  protected relayoutPages(before: Paper, after: Paper): void {
    const was = activePages(before)!;
    const now = activePages(after)!;
    this.commitEditing();
    this.select([]);
    const count = this.pageTotal(was);
    const a = pageSize(was);
    const b = pageSize(now);
    const scale = Math.min(1, b.w / a.w, b.h / a.h);
    const patches: Patch[] = [];
    for (let i = 0; i < count; i++) {
      const from = pageRect(was, i);
      const to = pageRect(now, i);
      const sim: Similarity = {
        ox: from.minX,
        oy: from.minY,
        scale,
        rotation: 0,
        dx: to.minX - from.minX,
        dy: to.minY - from.minY,
      };
      if (scale === 1 && sim.dx === 0 && sim.dy === 0) continue;
      for (const el of this.onPage(was, i)) {
        const p = this.scene.replace(el, transformElement(el, sim));
        if (p) patches.push(p);
      }
    }
    const paper: Paper = { ...after, pages: { ...now, minPages: Math.max(now.minPages, count) } };
    patches.push({ op: 'paper', before, after: paper });
    this.paper = paper;
    this.pageCountCache = null;
    this.lastEvent = 'page layout';
    this.commit(patches);
    this.persist('meta');
    this.request('paper');
    this.goToPage(0);
  }

  /**
   * Where a text box tapped at (x, y) starts on a page: its left edge on the writing
   * margin when tapped near it, and its first line's baseline on the nearest rule. On a
   * canvas, just where it was tapped. `y` is the box's middle.
   */
  protected textSpot(x: number, y: number, fontSize: number): { x: number; y: number } {
    const setup = this.pages();
    if (!setup) return { x, y };
    const i = pageOf(setup, this.pageTotal(setup), { minX: x, minY: y, maxX: x, maxY: y });
    const left = pageRect(setup, i).minX + writingLeft(setup);
    const near = Math.abs(x - left) < 6 * (96 / 25.4);
    // The first baseline sits about a third of the type size below the line's middle.
    const drop = fontSize * 0.32;
    const rule = ruleNear(setup, this.paper, i, y + drop);
    return { x: near ? left : x, y: rule !== null ? rule - drop : y };
  }

  // ── Page headers ────────────────────────────────────────────────────────────

  /** The note's title, which page headers show as their topic. */
  setNoteTitle(title: string): void {
    if (title === this.noteTitle) return;
    this.noteTitle = title;
    this.sceneDirty = true;
    this.requestFrame();
  }

  /** What page `i`'s header says: its own topic and date, or the note's title. */
  pageHeader(i: number): { topic: string; date: string } {
    const h = this.pages()?.headers?.[i];
    return { topic: h?.topic ?? this.noteTitle, date: h?.date ?? '' };
  }

  /** Change page `i`'s header. */
  setPageHeader(i: number, header: { topic: string; date: string }): void {
    const setup = this.pages();
    if (!setup) return;
    const count = this.pageTotal(setup);
    this.updateSetup((s) => {
      const headers = this.headersFor(s, count);
      // The same as the title means following the title, should it change later.
      headers[i] = { topic: header.topic === this.noteTitle ? undefined : header.topic, date: header.date };
      return { ...s, headers };
    });
  }

  /** The header line on page `i` was tapped: the interface offers to change it. */
  protected headerAt(x: number, y: number): number | null {
    const setup = this.pages();
    if (!setup?.header) return null;
    const i = pageAt(setup, this.pageTotal(setup), x, y);
    if (i === null) return null;
    const top = pageRect(setup, i).minY;
    const local = y - top;
    const mm = 96 / 25.4;
    return local > 8 * mm && local < 25 * mm ? i : null;
  }

  /** The page whose header the interface should open for editing. */
  headerToEdit(): number | null {
    return this.headerEdit;
  }

  /** With pages adding themselves: writing that reaches into the last page adds another. */
  protected growPages(): void {
    const setup = this.pages();
    if (!setup?.auto) return;
    const content = unionBounds(this.scene.elements);
    if (!content) return;
    const count = this.pageTotal(setup);
    const last = pageRect(setup, count - 1);
    const line = last.minY + (last.maxY - last.minY) * 0.75;
    const reached = this.scene.elements.some((el) => {
      const b = boundsOf(el);
      return b.maxY > line && pageOf(setup, count, b) === count - 1 && intersects(b, last);
    });
    if (reached) this.setMinPages(count + 1);
  }

  protected setMinPages(n: number): void {
    const setup = this.paper.pages;
    if (!setup || setup.minPages === n) return;
    const count = Math.max(1, n);
    // New pages are dated the day they appear.
    this.paper = { ...this.paper, pages: { ...setup, minPages: count, headers: this.headersFor(setup, count) } };
    this.pageCountCache = null;
    this.sceneDirty = true;
    this.requestFrame();
    this.persist('meta');
    this.request('paper');
    this.syncState();
  }

  /** A page more at the end, and the view goes to it. */
  addPage(): void {
    const setup = this.pages();
    if (!setup) return;
    const count = this.pageTotal(setup);
    this.lastEvent = 'add page';
    this.setMinPages(count + 1);
    const next = this.pages();
    if (next) this.animateTo(this.pageCamera(next, count), 420);
  }

  protected ghostAt(x: number, y: number): boolean {
    const setup = this.pages();
    if (!setup) return false;
    const g = ghostRect(setup, this.pageTotal(setup));
    return x >= g.minX && x <= g.maxX && y >= g.minY && y <= g.maxY;
  }

  protected tappedGhost(p: PointerSample): boolean {
    if (!this.pages() || this.tool.type === 'lasso') return false;
    if (Math.hypot(p.x - this.downX, p.y - this.downY) > TAP_LENGTH || p.t - this.strokeStartT > 350) return false;
    const a = screenToWorld(this.camera, this.downX, this.downY);
    return this.ghostAt(a.x, a.y);
  }

  /** Everything on page `i`: what has its centre there (handwriting in a table goes with it). */
  protected onPage(setup: PageSetup, i: number): SceneElement[] {
    const tables = new Set<string>();
    const out: SceneElement[] = [];
    for (const el of this.scene.elements) {
      if (el.type === 'stroke' && el.anchor) continue;
      const b = boundsOf(el);
      if (pageIndexAt(setup, (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2) !== i) continue;
      out.push(el);
      if (el.type === 'table') tables.add(el.id);
    }
    for (const el of this.scene.elements) {
      if (el.type === 'stroke' && el.anchor && tables.has(el.anchor.table)) out.push(el);
    }
    return out;
  }

  protected shift(els: SceneElement[], dx: number, dy: number, patches: Patch[]): void {
    const move: Similarity = { ox: 0, oy: 0, scale: 1, rotation: 0, dx, dy };
    for (const el of els) {
      const p = this.scene.replace(el, transformElement(el, move));
      if (p) patches.push(p);
    }
  }

  /** Change the page setup itself (headers, page count) and tell the interface. */
  protected updateSetup(change: (s: PageSetup) => PageSetup): void {
    const setup = this.paper.pages;
    if (!setup) return;
    this.paper = { ...this.paper, pages: change(setup) };
    this.pageCountCache = null;
    this.sceneDirty = true;
    this.requestFrame();
    this.persist('meta');
    this.request('paper');
  }

  /** The headers list, one entry per page, with new pages dated today. */
  protected headersFor(setup: PageSetup, count: number): PageHeader[] {
    const list = (setup.headers ?? []).slice(0, Math.max(count, setup.headers?.length ?? 0));
    while (list.length < count) list.push({ date: headerDate() });
    return list;
  }

  /** Swap two pages' writing (and headers), as one step to undo. */
  movePage(from: number, to: number): void {
    const setup = this.pages();
    if (!setup || from === to) return;
    const count = this.pageTotal(setup);
    if (from < 0 || to < 0 || from >= count || to >= count) return;
    this.commitEditing();
    this.select([]);
    const { dx, dy } = pagePitch(setup);
    const a = this.onPage(setup, from);
    const b = this.onPage(setup, to);
    const patches: Patch[] = [];
    this.shift(a, (to - from) * dx, (to - from) * dy, patches);
    this.shift(b, (from - to) * dx, (from - to) * dy, patches);
    this.updateSetup((s) => {
      const headers = this.headersFor(s, count);
      [headers[from], headers[to]] = [headers[to], headers[from]];
      return { ...s, headers };
    });
    this.lastEvent = `page ${from + 1} ↔ ${to + 1}`;
    this.commit(patches);
  }

  /** A copy of a page's writing on a new page straight after it. */
  duplicatePage(i: number): void {
    const setup = this.pages();
    if (!setup) return;
    const count = this.pageTotal(setup);
    this.commitEditing();
    this.select([]);
    const { dx, dy } = pagePitch(setup);
    const patches: Patch[] = [];
    // Make room: everything after moves on a page.
    for (let j = count - 1; j > i; j--) this.shift(this.onPage(setup, j), dx, dy, patches);
    const tables = new Map<string, string>();
    const source = this.onPage(setup, i);
    for (const el of source) if (el.type === 'table') tables.set(el.id, newId());
    const move: Similarity = { ox: 0, oy: 0, scale: 1, rotation: 0, dx, dy };
    for (const el of source) {
      const copy = { ...transformElement(el, move), id: tables.get(el.id) ?? newId() };
      if (copy.type === 'stroke' && copy.anchor) {
        const t = tables.get(copy.anchor.table);
        if (t) copy.anchor = { ...copy.anchor, table: t };
      }
      patches.push(this.scene.add(copy));
    }
    this.updateSetup((s) => {
      const headers = this.headersFor(s, count);
      headers.splice(i + 1, 0, { ...headers[i] });
      return { ...s, headers, minPages: Math.max(s.minPages, count + 1) };
    });
    this.commit(patches);
  }

  /** Remove a page and what is on it; the pages after it move up. */
  deletePage(i: number): void {
    const setup = this.pages();
    if (!setup) return;
    const count = this.pageTotal(setup);
    if (count <= 1 || i < 0 || i >= count) return;
    this.commitEditing();
    this.select([]);
    const { dx, dy } = pagePitch(setup);
    const patches: Patch[] = [];
    for (const el of this.onPage(setup, i)) {
      const p = this.scene.remove(el);
      if (p) patches.push(p);
    }
    for (let j = i + 1; j < count; j++) this.shift(this.onPage(setup, j), -dx, -dy, patches);
    this.updateSetup((s) => {
      const headers = this.headersFor(s, count);
      headers.splice(i, 1);
      return { ...s, headers, minPages: Math.max(1, Math.min(s.minPages, count - 1)) };
    });
    if (patches.length) this.commit(patches);
    else this.afterDocChange();
  }

  /** The rectangle of each page, in world units, for the page strip and exports. */
  pageRects(): Bounds[] {
    const setup = this.pages();
    if (!setup) return [];
    return Array.from({ length: this.pageTotal(setup) }, (_, i) => pageRect(setup, i));
  }

  /** What is drawn on one page, for its thumbnail. */
  pageElements(i: number): SceneElement[] {
    const setup = this.pages();
    if (!setup) return [];
    const r = pageRect(setup, i);
    return this.scene.elements.filter((el) => {
      const b = boundsOf(el);
      return b.maxX > r.minX && b.minX < r.maxX && b.maxY > r.minY && b.minY < r.maxY;
    });
  }
}
