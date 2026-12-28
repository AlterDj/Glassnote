// @vitest-environment happy-dom
/**
 * The real engine, driven as a person would: pens, fingers and a mouse on the canvas,
 * and the calls the interface makes. These pin today's behaviour so the engine can be
 * reorganised without changing what it does.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { defaultSetup } from './pageSetup';
import { canvasMeasure, layoutText } from './text';
import type { Paper, SceneElement, ShapeElement, TableElement, TextElement } from './types';
import { attachTo, sidePoint } from './connectors';
import { boxBetween, endsOf, routePoints } from './route';
import { rangeQuads } from './textRanges';
import { line, makeEngine, type TestEngine } from './test/harness';

let t: TestEngine;
afterEach(() => t?.destroy());

const PEN = { type: 'pen', pen: 'fountain', color: '#222222', size: 3 } as const;
const kinds = () => t.elements().map((e) => e.type);

/** A loop around a box on screen, for the lasso. */
const loopAround = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
  ...line(x0, y0, x1, y0, 6),
  ...line(x1, y0, x1, y1, 6).slice(1),
  ...line(x1, y1, x0, y1, 6).slice(1),
  ...line(x0, y1, x0, y0, 6).slice(1),
];

function drawStroke(x0 = 100, y0 = 100, x1 = 300, y1 = 140) {
  t.pen.stroke(line(x0, y0, x1, y1));
}

describe('drawing and history', () => {
  it('starts empty', () => {
    t = makeEngine();
    const s = t.engine.getState();
    expect(s.isEmpty).toBe(true);
    expect(s.canUndo).toBe(false);
    expect(t.elements()).toEqual([]);
  });

  it('a pen stroke becomes one stroke, saved and undoable', async () => {
    t = makeEngine();
    const saved: string[] = [];
    t.engine.onPersist((k) => saved.push(k));
    t.engine.setTool(PEN);
    drawStroke();
    await t.settle();
    expect(kinds()).toEqual(['stroke']);
    expect(t.engine.getState().isEmpty).toBe(false);
    expect(t.engine.getState().canUndo).toBe(true);
    expect(saved).toContain('doc');
  });

  it('undo and redo take the stroke away and bring it back', async () => {
    t = makeEngine();
    drawStroke();
    await t.settle();
    const [stroke] = t.elements();
    t.engine.undo();
    expect(t.elements()).toEqual([]);
    expect(t.engine.getState().canRedo).toBe(true);
    t.engine.redo();
    expect(t.elements()).toEqual([stroke]);
  });

  it('the stroke follows the pen, in world units', async () => {
    t = makeEngine();
    drawStroke(100, 100, 300, 100);
    await t.settle();
    const s = t.elements()[0] as Extract<SceneElement, { type: 'stroke' }>;
    const xs = s.points.filter((_, i) => i % 3 === 0);
    expect(Math.min(...xs)).toBeLessThan(110);
    expect(Math.max(...xs)).toBeGreaterThan(290);
  });

  it('onDrawing reports the stroke while it is drawn, then null', async () => {
    t = makeEngine();
    const seen: (string | null)[] = [];
    t.engine.onDrawing((el) => seen.push(el ? el.type : null));
    t.pen.down(100, 100);
    for (const [x, y] of line(100, 100, 200, 120).slice(1)) t.pen.move(x, y);
    await t.settle(40);
    t.pen.up();
    await t.settle(40);
    expect(seen).toContain('stroke');
    expect(seen.at(-1)).toBeNull();
  });

  it('load puts a note on the page and clears the history', () => {
    t = makeEngine();
    drawStroke();
    const els = t.elements();
    t.engine.load([], { x: 10, y: 20, zoom: 1.5 });
    expect(t.elements()).toEqual([]);
    expect(t.engine.getState().canUndo).toBe(false);
    t.engine.load(els);
    expect(t.elements()).toEqual(els);
    expect(t.engine.snapshot().camera).toEqual({ x: 10, y: 20, zoom: 1.5 });
  });
});

describe('tools', () => {
  it('the stroke eraser takes away a stroke it passes over', async () => {
    t = makeEngine();
    drawStroke(100, 100, 300, 100);
    await t.settle();
    t.engine.setTool({ type: 'eraser', mode: 'stroke', radius: 14 });
    t.pen.stroke(line(200, 60, 200, 140));
    await t.settle();
    expect(t.elements()).toEqual([]);
    t.engine.undo();
    expect(kinds()).toEqual(['stroke']);
  });

  it('a shape tool drags out that shape', async () => {
    t = makeEngine();
    t.engine.setTool({ type: 'shape', kind: 'rect', color: '#222222', size: 2 });
    t.pen.stroke(line(100, 100, 260, 200));
    await t.settle();
    const [el] = t.elements();
    expect(el.type).toBe('shape');
    expect((el as Extract<SceneElement, { type: 'shape' }>).kind).toBe('rect');
  });

  it('the laser leaves nothing on the page', async () => {
    t = makeEngine();
    t.engine.setTool({ type: 'laser' });
    t.pen.stroke(line(100, 100, 300, 140));
    await t.settle();
    expect(t.elements()).toEqual([]);
  });

  it('the hand tool moves the view and draws nothing', async () => {
    t = makeEngine();
    t.engine.setTool({ type: 'hand' });
    const before = t.engine.snapshot().camera;
    t.pen.stroke(line(300, 300, 200, 250));
    await t.settle();
    expect(t.elements()).toEqual([]);
    const after = t.engine.snapshot().camera;
    expect(after.x).toBeCloseTo(before.x + 100, 0);
    expect(after.y).toBeCloseTo(before.y + 50, 0);
  });

  it('holding the pen still at the end of a line snaps it straight', async () => {
    t = makeEngine();
    t.pen.down(100, 100);
    for (const [x, y] of line(100, 100, 300, 104).slice(1)) t.pen.move(x, y);
    await t.settle(700);
    t.pen.up();
    await t.settle();
    // Snapped: a straight line from end to end, two points instead of the trembling many.
    const [el] = t.elements() as Extract<SceneElement, { type: 'stroke' }>[];
    expect(t.elements()).toHaveLength(1);
    expect(el.points.length).toBeLessThanOrEqual(6);
  });
});

describe('selection', () => {
  it('the lasso picks what it goes round', async () => {
    t = makeEngine();
    drawStroke(100, 100, 200, 120);
    drawStroke(500, 400, 600, 420);
    await t.settle();
    t.engine.setTool({ type: 'lasso' });
    t.pen.stroke(loopAround(80, 80, 230, 150));
    await t.settle();
    expect(t.engine.getState().selection?.count).toBe(1);
  });

  it('select all, nudge, duplicate and delete', async () => {
    t = makeEngine();
    drawStroke();
    drawStroke(100, 300, 300, 340);
    await t.settle();
    t.engine.selectAll();
    expect(t.engine.getState().selection?.count).toBe(2);
    const before = t.elements().map((e) => (e as { points: number[] }).points[0]);
    t.engine.nudgeSelection(10, 0);
    const after = t.elements().map((e) => (e as { points: number[] }).points[0]);
    expect(after[0] - before[0]).toBeCloseTo(10, 5);
    t.engine.duplicateSelection();
    expect(t.elements()).toHaveLength(4);
    t.engine.deleteSelection();
    expect(t.elements()).toHaveLength(2);
    t.engine.clearSelection();
    expect(t.engine.getState().selection).toBeNull();
  });

  it('dragging the selection moves it', async () => {
    t = makeEngine();
    drawStroke(100, 100, 300, 140);
    await t.settle();
    t.engine.selectAll();
    t.engine.setTool({ type: 'lasso' });
    const x0 = (t.elements()[0] as { points: number[] }).points[0];
    t.pen.stroke(line(200, 120, 260, 180));
    await t.settle();
    const x1 = (t.elements()[0] as { points: number[] }).points[0];
    expect(x1 - x0).toBeCloseTo(60, 0);
  });

  it('group, lock and ungroup', async () => {
    t = makeEngine();
    drawStroke();
    drawStroke(100, 300, 300, 340);
    await t.settle();
    t.engine.selectAll();
    t.engine.groupSelection();
    expect(t.engine.getState().selection).toMatchObject({ units: 1, grouped: true });
    t.engine.toggleLock();
    expect(t.engine.getState().selection?.locked).toBe(true);
    t.engine.toggleLock();
    t.engine.ungroupSelection();
    expect(t.engine.getState().selection).toMatchObject({ units: 2, grouped: false });
  });

  it('copy gives text to put on the clipboard; pasting brings copies back', async () => {
    t = makeEngine();
    const asked: string[] = [];
    t.engine.onRequest((r) => asked.push(r));
    drawStroke();
    await t.settle();
    t.engine.selectAll();
    expect(typeof t.engine.copySelection()).toBe('string');
    t.engine.pasteElements(t.engine.selectedElements());
    expect(t.elements()).toHaveLength(2);
    expect(t.elements()[0].id).not.toBe(t.elements()[1].id);
    expect(asked).toContain('created');
  });

  it('cut takes the selection away', async () => {
    t = makeEngine();
    drawStroke();
    await t.settle();
    t.engine.selectAll();
    t.engine.copySelection(true);
    expect(t.elements()).toEqual([]);
  });

  it('restyling changes the colour of what is selected', async () => {
    t = makeEngine();
    t.engine.setTool({ type: 'shape', kind: 'ellipse', color: '#222222', size: 2 });
    t.pen.stroke(line(100, 100, 260, 200));
    await t.settle();
    t.engine.selectAll();
    t.engine.setStyle({ color: '#ff0000' });
    expect((t.elements()[0] as { color: string }).color).toBe('#ff0000');
  });

  it('order: bring to front and send to back', async () => {
    t = makeEngine();
    drawStroke();
    drawStroke(100, 300, 300, 340);
    await t.settle();
    const [a, b] = t.elements().map((e) => e.id);
    // Select the first (the lower one) and bring it up.
    t.engine.setTool({ type: 'lasso' });
    t.pen.stroke(loopAround(80, 80, 320, 160));
    await t.settle();
    t.engine.bringToFront();
    expect(t.elements().map((e) => e.id)).toEqual([b, a]);
    t.engine.sendToBack();
    expect(t.elements().map((e) => e.id)).toEqual([a, b]);
  });
});

describe('paragraph blocks', () => {
  it('pasted Markdown becomes a text box with lists, to-dos and quotes', () => {
    t = makeEngine();
    const el = t.engine.insertText('Plan\n- milk\n  - oat\n1. first\n- [x] done\n> said');
    expect(el?.text).toBe('Plan\nmilk\noat\nfirst\ndone\nsaid');
    expect(el?.blocks).toEqual([
      null,
      { kind: 'bullet' },
      { kind: 'bullet', level: 1 },
      { kind: 'number' },
      { kind: 'todo', done: true },
      { kind: 'quote' },
    ]);
  });

  it('plain pasted text has no blocks, as before', () => {
    t = makeEngine();
    expect(t.engine.insertText('just\nwords')?.blocks).toBeUndefined();
  });

  it('copying a text box with blocks gives Markdown', () => {
    t = makeEngine();
    t.engine.insertText('- a\n- [ ] b');
    t.engine.selectAll();
    expect(t.engine.copySelection()).toBe('- a\n- [ ] b');
  });

  it('a tap on a to-do box ticks it, and taps again untick it', async () => {
    t = makeEngine();
    t.engine.insertText('- [ ] call Sam\n- [ ] pack');
    t.engine.clearSelection();
    t.engine.setTool({ type: 'lasso' });
    const box = () => {
      const el = t.elements()[0] as TextElement;
      const m = layoutText(el, canvasMeasure).layout.markers[1];
      const cam = t.engine.snapshot().camera;
      if (m.kind !== 'todo') throw new Error('no to-do');
      const wx = el.cx - el.w / 2 + m.x + m.size / 2;
      const wy = el.cy - el.h / 2 + m.y;
      return [(wx - cam.x) * cam.zoom, (wy - cam.y) * cam.zoom] as const;
    };
    t.pen.tap(...box());
    await t.settle();
    expect((t.elements()[0] as TextElement).blocks).toEqual([{ kind: 'todo' }, { kind: 'todo', done: true }]);
    // The tap ticked the box; it did not open the text or select it.
    expect(t.engine.getState().typing).toBeNull();
    await t.settle(500);
    t.pen.tap(...box());
    await t.settle();
    expect((t.elements()[0] as TextElement).blocks).toEqual([{ kind: 'todo' }, { kind: 'todo' }]);
    t.engine.undo();
    expect((t.elements()[0] as TextElement).blocks).toEqual([{ kind: 'todo' }, { kind: 'todo', done: true }]);
  });

  it('the options panel makes a whole text box a list, and back, in one undo step each', () => {
    t = makeEngine();
    t.engine.insertText('one\ntwo');
    t.engine.selectAll();
    t.engine.setStyle({ block: 'number' });
    expect((t.elements()[0] as TextElement).blocks).toEqual([{ kind: 'number' }, { kind: 'number' }]);
    expect(t.engine.getState().selection?.style.block).toBe('number');
    t.engine.setStyle({ block: 'plain' });
    expect((t.elements()[0] as TextElement).blocks).toBeUndefined();
    t.engine.undo();
    expect((t.elements()[0] as TextElement).blocks).toEqual([{ kind: 'number' }, { kind: 'number' }]);
  });

  it('blocks survive typing in the box, and a change to them is one undo step', async () => {
    t = makeEngine();
    const el = t.engine.insertText('- one\n- two')!;
    t.engine.editSelected();
    await t.settle();
    const field = t.host.querySelector('[contenteditable]') as HTMLDivElement;
    expect(field.children).toHaveLength(2);
    expect((field.children[1] as HTMLElement).dataset.k).toBe('bullet');
    // Turn the second item into a to-do, as the format bar would.
    (field.children[1] as HTMLElement).dataset.k = 'todo';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    t.engine.stopEditing();
    await t.settle();
    const after = t.elements()[0] as TextElement;
    expect(after.blocks).toEqual([{ kind: 'bullet' }, { kind: 'todo' }]);
    t.engine.undo();
    expect((t.elements()[0] as TextElement).blocks).toEqual(el.blocks);
  });
});

describe('text, notes and tables', () => {
  it('insertText puts a text box on the page', () => {
    t = makeEngine();
    const el = t.engine.insertText('hello world');
    expect(el?.type).toBe('text');
    expect((t.elements()[0] as TextElement).text).toBe('hello world');
  });

  it('a tap with the text tool opens a field; what is typed becomes the text', async () => {
    t = makeEngine();
    t.engine.setTool({ type: 'text', color: '#222222', fontSize: 22, font: 'sans', weight: 400 });
    t.pen.tap(200, 200);
    await t.settle();
    const field = t.host.querySelector('[contenteditable]') as HTMLDivElement | null;
    expect(field).not.toBeNull();
    expect(t.engine.getState().typing).toBe('text');
    field!.textContent = 'typed here';
    field!.dispatchEvent(new Event('input', { bubbles: true }));
    t.engine.stopEditing();
    await t.settle();
    expect(t.engine.getState().typing).toBeNull();
    const text = t.elements().find((e) => e.type === 'text') as TextElement | undefined;
    expect(text?.text).toBe('typed here');
  });

  it('Ctrl+Z and Ctrl+Y while typing undo and redo the typing, and the text box follows', async () => {
    t = makeEngine();
    t.engine.setTool({ type: 'text', color: '#222222', fontSize: 22, font: 'sans', weight: 400 });
    t.pen.tap(200, 200);
    await t.settle();
    const field = t.host.querySelector('[contenteditable]') as HTMLDivElement;
    // Each call is one key press: the field's text after it, and the character it typed.
    const typeIn = async (text: string, data: string) => {
      field.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data, cancelable: true }));
      field.textContent = text;
      field.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data, bubbles: true }));
      await t.settle();
    };
    const key = (k: string, shift = false) => {
      const e = new KeyboardEvent('keydown', {
        key: k,
        ctrlKey: true,
        shiftKey: shift,
        bubbles: true,
        cancelable: true,
      });
      field.dispatchEvent(e);
      return e.defaultPrevented;
    };
    const textNow = () => (t.elements().find((e) => e.type === 'text') as TextElement).text;
    await typeIn('a', 'a');
    await typeIn('a ', ' ');
    await typeIn('a b', 'b');
    expect(key('z')).toBe(true);
    expect(field.textContent).toBe('a ');
    expect(textNow()).toBe('a ');
    expect(key('y')).toBe(true);
    expect(textNow()).toBe('a b');
    key('z');
    expect(key('z', true)).toBe(true);
    expect(textNow()).toBe('a b');
    // The canvas's own undo stays out of it while the field is open.
    expect(t.engine.getState().typing).toBe('text');
  });

  it('a tap with the sticky tool makes a note', async () => {
    t = makeEngine();
    t.engine.setTool({ type: 'sticky', color: 'yellow', font: 'sans' });
    t.pen.tap(200, 200);
    await t.settle();
    expect(t.engine.getState().typing).toBe('sticky');
    const field = t.host.querySelector('[contenteditable]') as HTMLDivElement;
    field.textContent = 'remember';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    t.engine.stopEditing();
    await t.settle();
    const note = t.elements().find((e) => e.type === 'sticky') as { text: string } | undefined;
    expect(note?.text).toBe('remember');
  });

  it('an empty text box is not kept', async () => {
    t = makeEngine();
    t.engine.setTool({ type: 'text', color: '#222222', fontSize: 22, font: 'sans', weight: 400 });
    t.pen.tap(200, 200);
    await t.settle();
    t.engine.stopEditing();
    expect(t.elements()).toEqual([]);
  });

  it('tables: insert, add a row, header, delete a column', () => {
    t = makeEngine();
    const cells = (r: string[]) => r.map((text) => ({ text }));
    const el = t.engine.insertTable({ rows: [cells(['a', 'b']), cells(['c', 'd'])], header: true });
    expect(el?.type).toBe('table');
    expect(t.engine.selectedTable()?.rows.length).toBe(2);
    t.engine.tableAction('row-below');
    let table = t.elements()[0] as TableElement;
    expect(table.rows.length).toBe(3);
    t.engine.tableAction('delete-col');
    table = t.elements()[0] as TableElement;
    expect(table.colWidths.length).toBe(1);
    const header = t.engine.getState().selection?.table?.header;
    t.engine.tableAction('header');
    expect(t.engine.getState().selection?.table?.header).toBe(!header);
  });
});

describe('pages', () => {
  const pagesPaper = (): Paper => ({ color: '#ffffff', pattern: 'ruled', pages: defaultSetup() });

  it('typing a long line on a page wraps at its right margin, not off the paper', async () => {
    t = makeEngine();
    t.engine.load([], undefined, pagesPaper());
    t.engine.setTool({ type: 'text', color: '#222222', fontSize: 22, font: 'sans', weight: 400 });
    t.pen.tap(400, 300);
    await t.settle();
    const field = t.host.querySelector('[contenteditable]') as HTMLDivElement;
    field.textContent = 'a long line typed on and on, well past the right edge of the page it was started on';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    const box = t.elements().find((e) => e.type === 'text') as TextElement;
    const page = t.engine.pageRects()[0];
    expect(box.width).toBeDefined();
    expect(box.cx + box.w / 2).toBeLessThanOrEqual(page.maxX);
    expect(field.style.whiteSpace).toBe('pre-wrap');
  });

  it('a pages note reports its page; pages can be added, moved and deleted', () => {
    t = makeEngine();
    t.engine.load([], undefined, pagesPaper());
    const first = t.engine.getState().page;
    expect(first?.index).toBe(0);
    const count = first!.count;
    t.engine.addPage();
    expect(t.engine.getState().page?.count).toBe(count + 1);
    expect(t.engine.pageRects()).toHaveLength(count + 1);
    t.engine.deletePage(count);
    expect(t.engine.getState().page?.count).toBe(count);
  });

  it('writing on a page belongs to it', async () => {
    t = makeEngine();
    t.engine.load([], undefined, pagesPaper());
    await t.settle(500);
    const r = t.engine.pageRects()[0];
    const cam = t.engine.snapshot().camera;
    const sx = (r.minX + 60 - cam.x) * cam.zoom;
    const sy = (r.minY + 120 - cam.y) * cam.zoom;
    t.pen.stroke(line(sx, sy, sx + 80, sy + 4));
    await t.settle();
    expect(t.engine.pageElements(0)).toHaveLength(1);
  });

  it('page headers can be set', () => {
    t = makeEngine();
    const paper = pagesPaper();
    paper.pages = { ...paper.pages!, header: true };
    t.engine.load([], undefined, paper);
    t.engine.setPageHeader(0, { topic: 'Physics' } as never);
    expect(JSON.stringify(t.engine.currentPaper())).toContain('Physics');
  });

  it('the zoom writing box opens and closes', () => {
    t = makeEngine();
    t.engine.load([], undefined, pagesPaper());
    t.engine.setZoomBox(true);
    expect(t.engine.getState().zoomBox).toBe(true);
    expect(t.host.querySelector('.zoom-box, [class*=zoom-box]')).not.toBeNull();
    t.engine.setZoomBox(false);
    expect(t.engine.getState().zoomBox).toBe(false);
  });
});

describe('frames', () => {
  it('the frame tool drags out a named frame', async () => {
    t = makeEngine();
    t.engine.setTool({ type: 'frame' });
    t.pen.stroke(line(100, 100, 400, 300));
    await t.settle();
    expect(kinds()).toEqual(['frame']);
    expect(t.engine.getState().frames).toBe(1);
    const id = t.elements()[0].id;
    t.engine.renameFrame(id, 'Ideas');
    expect((t.elements()[0] as { name: string }).name).toBe('Ideas');
  });
});

describe('find', () => {
  it('finds typed text, steps round the matches, follows edits and stops', async () => {
    t = makeEngine();
    t.engine.insertText('Plan the plan');
    await t.settle();
    expect(t.engine.find('PLAN')).toBe(2);
    expect(t.engine.getState().find).toEqual({ count: 2, current: 0 });
    t.engine.findGo(1);
    expect(t.engine.getState().find?.current).toBe(1);
    t.engine.findGo(2);
    expect(t.engine.getState().find?.current).toBe(0);
    t.engine.selectAll();
    t.engine.deleteSelection();
    expect(t.engine.getState().find).toEqual({ count: 0, current: -1 });
    expect(t.engine.find(null)).toBe(0);
    expect(t.engine.getState().find).toBeNull();
  });
});

describe('spelling and grammar', () => {
  it('a tap on an underlined word offers fixes; a fix is one undo step', async () => {
    t = makeEngine();
    const asked: string[] = [];
    t.engine.onRequest((r) => asked.push(r));
    const el = t.engine.insertText('teh cat') as TextElement;
    await t.settle();
    t.engine.clearSelection();
    const problem = {
      id: el.id,
      text: 'teh cat',
      start: 0,
      end: 3,
      kind: 'spelling' as const,
      message: 'Did you mean “the”?',
      suggestions: ['the'],
    };
    t.engine.setProblems([problem]);
    const [q] = rangeQuads(el, 0, 3, canvasMeasure);
    t.engine.setTool({ type: 'lasso' });
    t.mouse.tap((q[0] + q[4]) / 2, (q[1] + q[5]) / 2);
    await t.settle();
    expect(asked).toContain('spelling');
    expect(t.engine.spellingTapped()?.problem.start).toBe(0);
    expect(t.engine.fixProblem(problem, 'the')).toBe(true);
    expect((t.elements()[0] as TextElement).text).toBe('the cat');
    // Checked text that has changed since is left alone.
    expect(t.engine.fixProblem(problem, 'the')).toBe(false);
    t.engine.undo();
    expect((t.elements()[0] as TextElement).text).toBe('teh cat');
  });

  it('lists the typed text for the checker: boxes, notes and table cells', async () => {
    t = makeEngine();
    t.engine.insertText('hello');
    await t.settle();
    expect(t.engine.typedTexts().map((s) => s.text)).toEqual(['hello']);
  });
});

describe('locking', () => {
  const note = (id: string, cx: number, cy: number, locked?: boolean): SceneElement => ({
    id,
    type: 'sticky',
    text: id,
    color: '#ffe680',
    cx,
    cy,
    w: 80,
    h: 80,
    rotation: 0,
    ...(locked ? { locked } : {}),
  });
  const frame = (locked?: boolean): SceneElement => ({
    id: 'f',
    type: 'frame',
    name: 'Frame 1',
    cx: 250,
    cy: 200,
    w: 300,
    h: 200,
    rotation: 0,
    ...(locked ? { locked } : {}),
  });
  const at = (id: string) => t.elements().find((e) => e.id === id) as SceneElement & { cx: number };

  it("a locked frame's lock holds what is in it: it can be picked, not moved", async () => {
    t = makeEngine();
    t.engine.load([frame(true), note('in', 200, 200), note('out', 600, 200)], { x: 0, y: 0, zoom: 1 });
    t.engine.setTool({ type: 'lasso' });
    t.mouse.stroke(line(200, 200, 260, 260));
    await t.settle();
    expect(at('in').cx).toBe(200);
    t.mouse.tap(200, 200);
    await t.settle();
    expect(t.engine.getState().selection?.locked).toBe(true);
    t.mouse.stroke(line(600, 200, 660, 200));
    await t.settle();
    expect(at('out').cx).toBe(660);
  });

  it('drag-select and Select all take locked things, and Unlock frees all of them', async () => {
    t = makeEngine();
    t.engine.load([note('a', 150, 150, true), note('b', 300, 150, true)], { x: 0, y: 0, zoom: 1 });
    t.engine.setTool({ type: 'lasso' });
    t.mouse.stroke(line(50, 50, 400, 260));
    await t.settle();
    expect(t.engine.getState().selection).toMatchObject({ count: 2, locked: true });
    t.engine.toggleLock();
    expect(t.elements().some((e) => e.locked)).toBe(false);
    t.engine.selectAll();
    t.engine.toggleLock();
    expect(t.elements().every((e) => e.locked)).toBe(true);
    t.engine.selectAll();
    expect(t.engine.getState().selection?.count).toBe(2);
  });

  it('unlocking something held by a locked frame unlocks the frame too', async () => {
    t = makeEngine();
    t.engine.load([frame(true), note('in', 200, 200)], { x: 0, y: 0, zoom: 1 });
    t.engine.setTool({ type: 'lasso' });
    t.mouse.tap(200, 200);
    await t.settle();
    t.engine.toggleLock();
    expect(at('f').locked).toBeFalsy();
    t.mouse.stroke(line(200, 200, 230, 200));
    await t.settle();
    expect(at('in').cx).toBe(230);
  });
});

describe('picking with any tool', () => {
  const note = (id: string, cx: number, cy: number, locked?: boolean): SceneElement => ({
    id,
    type: 'sticky',
    text: id,
    color: '#ffe680',
    cx,
    cy,
    w: 120,
    h: 120,
    rotation: 0,
    ...(locked ? { locked } : {}),
  });
  /** A note at 200,200, and what the engine asks of the interface. */
  const setUp = (locked?: boolean) => {
    t = makeEngine();
    const asked: string[] = [];
    t.engine.onRequest((r) => asked.push(r));
    t.engine.load([note('n', 200, 200, locked)], { x: 0, y: 0, zoom: 1 });
    return asked;
  };
  const picked = () => t.engine.getState().selection?.count ?? 0;

  it('a mouse click with the pen picks a note and hands over Select; a drag still writes', async () => {
    const asked = setUp();
    t.engine.setTool(PEN);
    t.mouse.tap(200, 200);
    await t.settle();
    expect(picked()).toBe(1);
    expect(asked).toContain('use-lasso');
    expect(kinds()).toEqual(['sticky']);
    t.engine.clearSelection();
    t.mouse.stroke(line(180, 180, 240, 220));
    await t.settle();
    expect(kinds()).toEqual(['sticky', 'stroke']);
  });

  it('a click on a locked page, or a pen tap, still writes', async () => {
    const asked = setUp(true);
    t.engine.setTool(PEN);
    t.mouse.tap(200, 200);
    await t.settle();
    expect(asked).not.toContain('use-lasso');
    t.engine.load([note('n', 200, 200)], { x: 0, y: 0, zoom: 1 });
    t.pen.tap(200, 200);
    await t.settle();
    expect(asked).not.toContain('use-lasso');
  });

  it('the eraser and the shape tool pick what a click lands on', async () => {
    const asked = setUp();
    t.engine.setTool({ type: 'eraser', mode: 'stroke', radius: 14 });
    t.mouse.tap(200, 200);
    await t.settle();
    expect(picked()).toBe(1);
    t.engine.clearSelection();
    t.engine.setTool({ type: 'shape', kind: 'rect', color: '#222222', size: 2 });
    t.pen.tap(200, 200);
    await t.settle();
    expect(picked()).toBe(1);
    expect(asked.filter((r) => r === 'use-lasso')).toHaveLength(2);
  });

  it('the Text tool types into a note it lands on, rather than stacking a box on it', async () => {
    setUp();
    t.engine.setTool({ type: 'text', color: '#222222', fontSize: 22, font: 'sans', weight: 400 });
    t.mouse.tap(200, 200);
    await t.settle();
    expect(t.engine.getState().typing).toBe('sticky');
    expect(kinds()).toEqual(['sticky']);
  });

  it('Escape with nothing picked hands over Select', async () => {
    const asked = setUp();
    t.engine.setTool(PEN);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(asked).toContain('use-lasso');
  });
});

describe('connectors', () => {
  const box = (id: string, cx: number, cy: number): SceneElement => ({
    id,
    type: 'shape',
    kind: 'rect',
    cx,
    cy,
    w: 100,
    h: 60,
    rotation: 0,
    color: '#222222',
    size: 2,
  });
  /** Two boxes and an arrow from the right of the first to the left of the second. */
  const joined = () => {
    const a = box('a', 150, 150);
    const b = box('b', 450, 150);
    const from = sidePoint(a, 'right');
    const to = sidePoint(b, 'left');
    const arrow: ShapeElement = {
      id: 'c',
      type: 'shape',
      kind: 'arrow',
      ...boxBetween(from.x, from.y, to.x, to.y),
      h: 0,
      color: '#222222',
      size: 2,
      start: attachTo(a, 'right'),
      end: attachTo(b, 'left'),
    };
    t.engine.load([a, b, arrow], { x: 0, y: 0, zoom: 1 });
  };
  const byId = (id: string) => t.elements().find((e) => e.id === id) as ShapeElement;
  const ends = (id: string) => endsOf(byId(id)).map((v) => Math.round(v));
  /** Select one thing by tapping it with Select. */
  const pick = async (x: number, y: number) => {
    t.engine.setTool({ type: 'lasso' });
    t.pen.tap(x, y);
    await t.settle();
  };

  it('a connector follows what it is attached to, and one undo puts both back', async () => {
    t = makeEngine();
    joined();
    await pick(450, 150);
    t.engine.nudgeSelection(0, 100);
    expect(ends('c')).toEqual([206, 150, 394, 250]);
    expect(byId('c').end?.id).toBe('b');
    t.engine.undo();
    expect(ends('c')).toEqual([206, 150, 394, 150]);
    expect(byId('b').cy).toBe(150);
  });

  it('dragging a box drags its connector along, as one step', async () => {
    t = makeEngine();
    joined();
    t.engine.setTool({ type: 'lasso' });
    t.pen.stroke(line(450, 150, 450, 300));
    await t.settle();
    expect(byId('b').cy).toBeCloseTo(300, 0);
    expect(ends('c').slice(2)).toEqual([394, 300]);
    t.engine.undo();
    expect(ends('c')).toEqual([206, 150, 394, 150]);
  });

  it('deleting a box lets go of that end, where it was', async () => {
    t = makeEngine();
    joined();
    await pick(450, 150);
    t.engine.deleteSelection();
    expect(byId('c').end).toBeUndefined();
    expect(byId('c').start?.id).toBe('a');
    expect(ends('c')).toEqual([206, 150, 394, 150]);
    t.engine.undo();
    expect(byId('c').end?.id).toBe('b');
  });

  it('copies of the boxes and the connector are joined to each other', () => {
    t = makeEngine();
    joined();
    t.engine.selectAll();
    t.engine.duplicateSelection();
    const copies = t.elements().slice(3);
    const arrow = copies.find((e) => e.type === 'shape' && e.kind === 'arrow') as ShapeElement;
    const ids = new Set(copies.map((e) => e.id));
    expect(ids.has(arrow.start!.id)).toBe(true);
    expect(ids.has(arrow.end!.id)).toBe(true);
  });

  it('with Connect on, an arrow drawn from one box to another attaches to both', async () => {
    t = makeEngine();
    t.engine.load([box('a', 150, 150), box('b', 450, 150)], { x: 0, y: 0, zoom: 1 });
    t.engine.setTool({ type: 'shape', kind: 'arrow', color: '#222222', size: 2, style: { connect: true } });
    t.pen.stroke(line(160, 160, 440, 140));
    await t.settle();
    const arrow = t.elements().find((e) => e.type === 'shape' && e.kind === 'arrow') as ShapeElement;
    expect(arrow.start).toMatchObject({ id: 'a', side: 'right' });
    expect(arrow.end).toMatchObject({ id: 'b', side: 'left' });
    expect(endsOf(arrow).map((v) => Math.round(v))).toEqual([206, 150, 394, 150]);
  });

  it('without Connect, the same arrow is not attached', async () => {
    t = makeEngine();
    t.engine.load([box('a', 150, 150), box('b', 450, 150)], { x: 0, y: 0, zoom: 1 });
    t.engine.setTool({ type: 'shape', kind: 'arrow', color: '#222222', size: 2 });
    t.pen.stroke(line(160, 160, 440, 140));
    await t.settle();
    const arrow = t.elements().find((e) => e.type === 'shape' && e.kind === 'arrow') as ShapeElement;
    expect(arrow.start).toBeUndefined();
    expect(arrow.end).toBeUndefined();
  });

  it('an elbow arrow keeps its route', async () => {
    t = makeEngine();
    t.engine.load([box('a', 150, 150), box('b', 450, 350)], { x: 0, y: 0, zoom: 1 });
    t.engine.setTool({
      type: 'shape',
      kind: 'arrow',
      color: '#222222',
      size: 2,
      style: { connect: true, route: 'elbow' },
    });
    t.pen.stroke(line(160, 160, 440, 340));
    await t.settle();
    const arrow = t.elements().find((e) => e.type === 'shape' && e.kind === 'arrow') as ShapeElement;
    expect(arrow.route).toBe('elbow');
    expect(routePoints(arrow).length).toBeGreaterThan(4);
  });

  it("dragging a selected line's end onto a box attaches it there; off into space lets go", async () => {
    t = makeEngine();
    joined();
    t.elements().push(box('d', 450, 420));
    t.engine.load(t.elements(), { x: 0, y: 0, zoom: 1 });
    t.engine.setConnecting(true);
    await pick(300, 150);
    expect(t.engine.getState().selection?.count).toBe(1);
    // The arrow's end, at (394, 150), onto the box below.
    t.engine.setTool({ type: 'lasso' });
    t.pen.stroke(line(394, 150, 440, 420));
    await t.settle();
    expect(byId('c').end).toMatchObject({ id: 'd' });
    expect(byId('c').start?.id).toBe('a');
    const [, , ex, ey] = endsOf(byId('c'));
    t.pen.stroke(line(ex, ey, 650, 600));
    await t.settle();
    expect(byId('c').end).toBeUndefined();
    expect(ends('c').slice(2)).toEqual([650, 600]);
  });

  it('a connector moved on its own lets go of both ends', async () => {
    t = makeEngine();
    joined();
    t.engine.setTool({ type: 'lasso' });
    t.pen.stroke(line(300, 150, 300, 260));
    await t.settle();
    expect(byId('c').start).toBeUndefined();
    expect(byId('c').end).toBeUndefined();
  });
});

describe('several things selected: side handles', () => {
  const words = (id: string, cx: number): TextElement => ({
    id,
    type: 'text',
    cx,
    cy: 200,
    w: 120,
    h: 30,
    rotation: 0,
    text: 'some words here',
    color: '#222222',
    fontSize: 20,
    width: 120,
  });
  /** The selection's right side, on screen, where its handle sits. */
  const rightHandle = () => {
    const els = t.elements() as TextElement[];
    const right = Math.max(...els.map((e) => e.cx + e.w / 2));
    const top = Math.min(...els.map((e) => e.cy - e.h / 2));
    const bottom = Math.max(...els.map((e) => e.cy + e.h / 2));
    const cam = t.engine.snapshot().camera;
    return [(right - cam.x) * cam.zoom + 8, ((top + bottom) / 2 - cam.y) * cam.zoom] as const;
  };

  it('dragging a side draws them together, each keeping its size', async () => {
    t = makeEngine();
    t.engine.load([words('a', 100), words('b', 300), words('c', 500)], { x: 0, y: 0, zoom: 1 });
    t.engine.selectAll();
    t.engine.setTool({ type: 'lasso' });
    const [hx, hy] = rightHandle();
    t.pen.stroke(line(hx, hy, hx - 200, hy));
    await t.settle();
    const els = t.elements() as TextElement[];
    expect(els.map((e) => e.w)).toEqual([120, 120, 120]);
    expect(els.map((e) => Math.round(e.cx))).toEqual([100, 200, 300]);
    t.engine.undo();
    expect((t.elements() as TextElement[]).map((e) => Math.round(e.cx))).toEqual([100, 300, 500]);
  });

  it('with Alt, text boxes take narrower widths instead', async () => {
    t = makeEngine();
    t.engine.load([words('a', 100), words('b', 300), words('c', 500)], { x: 0, y: 0, zoom: 1 });
    t.engine.selectAll();
    t.engine.setTool({ type: 'lasso' });
    const [hx, hy] = rightHandle();
    t.pen.stroke(line(hx, hy, hx - 280, hy), { altKey: true });
    await t.settle();
    const els = t.elements() as TextElement[];
    expect(els.every((e) => (e.width ?? 0) < 120)).toBe(true);
    // Narrower boxes wrap their words onto more lines.
    expect(els.every((e) => e.h > 30)).toBe(true);
  });
});

describe('the view', () => {
  it('zoomBy and zoomTo ease the zoom to where it was asked', async () => {
    t = makeEngine();
    t.engine.zoomBy(2);
    await t.settle(600);
    expect(t.engine.getState().zoom).toBeCloseTo(2, 2);
    t.engine.zoomTo(1);
    await t.settle(600);
    expect(t.engine.getState().zoom).toBeCloseTo(1, 2);
  });

  it('two fingers pinch to zoom', async () => {
    t = makeEngine();
    const a = t.finger;
    const b = makeSecondFinger();
    a.down(300, 300);
    b.down(500, 300);
    for (let i = 1; i <= 10; i++) {
      a.move(300 - i * 10, 300);
      b.move(500 + i * 10, 300);
    }
    a.up();
    b.up();
    await t.settle();
    expect(t.engine.getState().zoom).toBeGreaterThan(1.5);
    expect(t.elements()).toEqual([]);
  });

  it('the wheel scrolls the view', () => {
    t = makeEngine();
    const before = t.engine.snapshot().camera;
    t.host.dispatchEvent(
      new WheelEvent('wheel', { deltaY: 100, clientX: 400, clientY: 300, bubbles: true, cancelable: true }),
    );
    expect(t.engine.snapshot().camera.y).not.toBe(before.y);
  });
});

describe('live boards and other devices', () => {
  it('a change from another device is applied outside this device’s undo', () => {
    t = makeEngine();
    const el = t.engine.insertText('theirs')!;
    const other = makeEngine();
    try {
      other.engine.applyRemote({ upserts: [{ el, after: null }], removes: [] });
      expect(other.elements()).toEqual([el]);
      expect(other.engine.getState().canUndo).toBe(false);
      other.engine.applyRemote({ upserts: [], removes: [el.id] });
      expect(other.elements()).toEqual([]);
    } finally {
      other.destroy();
    }
  });

  it('view only: nothing can be drawn', async () => {
    t = makeEngine();
    t.engine.setViewOnly(true);
    t.engine.setTool(PEN);
    drawStroke();
    await t.settle();
    expect(t.elements()).toEqual([]);
  });

  it('change marks are counted and can be visited', () => {
    t = makeEngine();
    t.engine.setMarks({ changed: [{ minX: 2000, minY: 2000, maxX: 2100, maxY: 2100 }], removed: [] });
    expect(t.engine.markCount()).toBe(1);
    t.engine.goToMark(0);
    t.engine.setMarks(null);
    expect(t.engine.markCount()).toBe(0);
  });

  it('onPointer reports where the mouse is, in world units', () => {
    t = makeEngine();
    const at: ({ x: number; y: number } | null)[] = [];
    t.engine.onPointer((p) => at.push(p));
    t.mouse.move(200, 150, { buttons: 0 });
    t.host.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse', bubbles: true }));
    expect(at.length).toBeGreaterThan(0);
  });
});

describe('writing aids', () => {
  it('neat writing keeps the stroke', async () => {
    t = makeEngine();
    t.engine.setNeat('gentle');
    drawStroke(100, 200, 160, 210);
    await t.settle(50);
    t.engine.settle();
    expect(kinds()).toEqual(['stroke']);
  });

  it('write as letters keeps the ink when the reader is not reachable', async () => {
    t = makeEngine();
    t.engine.setLetters({ on: true, langs: ['en'], prefer: 'en', style: 'print', myWords: [], matchStyle: false });
    drawStroke(100, 200, 160, 210);
    await t.settle(50);
    t.engine.settle();
    expect(t.elements().length).toBeGreaterThanOrEqual(1);
  });
});

/** A second finger on the same host, for pinches. */
function makeSecondFinger() {
  // The harness's drivers each keep their own pointer id, so a mouse-free finger is made here.
  const host = t.host;
  let id = 0;
  let last = { x: 0, y: 0 };
  const send = (type: string, x: number, y: number) => {
    last = { x, y };
    host.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: id,
        pointerType: 'touch',
        isPrimary: false,
        clientX: x,
        clientY: y,
        buttons: type === 'pointerup' ? 0 : 1,
        pressure: type === 'pointerup' ? 0 : 0.5,
        width: 20,
        height: 20,
      }),
    );
  };
  return {
    down(x: number, y: number) {
      id = 900 + Math.floor(Math.random() * 99);
      send('pointerdown', x, y);
    },
    move: (x: number, y: number) => send('pointermove', x, y),
    up: () => send('pointerup', last.x, last.y),
  };
}
