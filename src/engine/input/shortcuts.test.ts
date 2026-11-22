import { describe, expect, it } from 'vitest';
import { shortcutFor, toolKeyLabel, type KeyLike } from './shortcuts';

const press = (key: string, more: Partial<KeyLike> = {}): KeyLike => ({
  key,
  code:
    more.code ??
    (key.length === 1 && /[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : /\d/.test(key) ? `Digit${key}` : key),
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...more,
});

describe('keyboard shortcuts', () => {
  it('picks tools by letter or number, as Excalidraw does', () => {
    expect(shortcutFor(press('v'))).toEqual({ kind: 'tool', tool: 'lasso' });
    expect(shortcutFor(press('R'))).toEqual({ kind: 'tool', tool: 'rect' });
    expect(shortcutFor(press('7'))).toEqual({ kind: 'tool', tool: 'pen' });
    expect(shortcutFor(press('n'))).toEqual({ kind: 'tool', tool: 'sticky' });
    expect(toolKeyLabel('eraser')).toBe('E');
  });

  it('reads Ctrl and ⌘ alike', () => {
    expect(shortcutFor(press('z', { ctrlKey: true }))).toEqual({ kind: 'undo' });
    expect(shortcutFor(press('Z', { metaKey: true, shiftKey: true }))).toEqual({ kind: 'redo' });
    expect(shortcutFor(press('a', { ctrlKey: true }))).toEqual({ kind: 'selectAll' });
    expect(shortcutFor(press('=', { ctrlKey: true, code: 'Equal' }))).toEqual({ kind: 'zoomIn' });
    expect(shortcutFor(press('0', { ctrlKey: true }))).toEqual({ kind: 'zoomReset' });
  });

  it('moves things in the stack with the brackets', () => {
    expect(shortcutFor(press('[', { ctrlKey: true, code: 'BracketLeft' }))).toEqual({ kind: 'backward' });
    expect(shortcutFor(press('}', { ctrlKey: true, shiftKey: true, code: 'BracketRight' }))).toEqual({ kind: 'front' });
  });

  it('nudges with the arrows, further with Shift', () => {
    expect(shortcutFor(press('ArrowLeft'))).toEqual({ kind: 'nudge', dx: -1, dy: 0 });
    expect(shortcutFor(press('ArrowDown', { shiftKey: true }))).toEqual({ kind: 'nudge', dx: 0, dy: 10 });
  });

  it('fits with Shift and a number, and leaves other keys alone', () => {
    expect(shortcutFor(press('!', { shiftKey: true, code: 'Digit1' }))).toEqual({ kind: 'fitAll' });
    expect(shortcutFor(press('?', { shiftKey: true, code: 'Slash' }))).toEqual({ kind: 'help' });
    expect(shortcutFor(press('x'))).toBeNull();
    expect(shortcutFor(press('c', { ctrlKey: true }))).toBeNull();
    expect(shortcutFor(press('v', { altKey: true }))).toBeNull();
  });
});
