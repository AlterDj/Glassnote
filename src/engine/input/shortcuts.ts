/**
 * Keyboard shortcuts, Excalidraw's where the same thing exists. One table serves the
 * keys themselves, the letters on the toolbar and the shortcuts list.
 */

import type { AlignHow } from '../arrange';

export interface KeyLike {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** Tools picked by a key: the toolbar's tools, the lock, and inserting a picture. */
export type ToolKey =
  | 'lasso'
  | 'hand'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'rect'
  | 'diamond'
  | 'ellipse'
  | 'arrow'
  | 'line'
  | 'text'
  | 'sticky'
  | 'laser'
  | 'frame'
  | 'lock'
  | 'picture';

export type Shortcut =
  | { kind: 'tool'; tool: ToolKey }
  | { kind: 'help' }
  | { kind: 'undo' }
  | { kind: 'redo' }
  | { kind: 'duplicate' }
  | { kind: 'selectAll' }
  | { kind: 'delete' }
  | { kind: 'zoomIn' }
  | { kind: 'zoomOut' }
  | { kind: 'zoomReset' }
  | { kind: 'fitAll' }
  | { kind: 'fitSelection' }
  | { kind: 'forward' }
  | { kind: 'backward' }
  | { kind: 'front' }
  | { kind: 'back' }
  | { kind: 'lock' }
  | { kind: 'nudge'; dx: number; dy: number }
  | { kind: 'edit' }
  | { kind: 'deselect' }
  | { kind: 'copyStyle' }
  | { kind: 'pasteStyle' }
  | { kind: 'group' }
  | { kind: 'ungroup' }
  | { kind: 'flipX' }
  | { kind: 'flipY' }
  | { kind: 'align'; how: AlignHow };

/** The letter (and number) for each tool. */
export const TOOL_KEYS: Record<ToolKey, string[]> = {
  lasso: ['v', '1'],
  hand: ['h'],
  pen: ['p', '7'],
  highlighter: ['i'],
  eraser: ['e', '0'],
  rect: ['r', '2'],
  diamond: ['d', '3'],
  ellipse: ['o', '4'],
  arrow: ['a', '5'],
  line: ['l', '6'],
  text: ['t', '8'],
  sticky: ['n'],
  laser: ['k'],
  frame: ['f'],
  lock: ['q'],
  picture: ['9'],
};

/** The key shown for a tool on its button and in its tooltip. */
export const toolKeyLabel = (tool: ToolKey): string => TOOL_KEYS[tool][0].toUpperCase();

const BY_KEY = new Map<string, ToolKey>();
for (const [tool, keys] of Object.entries(TOOL_KEYS) as [ToolKey, string[]][])
  for (const k of keys) BY_KEY.set(k, tool);

/** What a key press asks for, or null when it is not a shortcut. */
export function shortcutFor(e: KeyLike): Shortcut | null {
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

  if (ctrl && e.altKey && !e.shiftKey) {
    if (key === 'c' || e.code === 'KeyC') return { kind: 'copyStyle' };
    if (key === 'v' || e.code === 'KeyV') return { kind: 'pasteStyle' };
    return null;
  }
  if (ctrl && !e.altKey) {
    if (key === 'z') return { kind: e.shiftKey ? 'redo' : 'undo' };
    if (key === 'y') return { kind: 'redo' };
    if (key === 'd') return { kind: 'duplicate' };
    if (key === 'a') return { kind: 'selectAll' };
    if (e.code === 'Equal' || e.code === 'NumpadAdd' || key === '+' || key === '=') return { kind: 'zoomIn' };
    if (e.code === 'Minus' || e.code === 'NumpadSubtract' || key === '-') return { kind: 'zoomOut' };
    if (e.code === 'Digit0' || e.code === 'Numpad0') return { kind: 'zoomReset' };
    if (e.code === 'BracketLeft') return { kind: e.shiftKey ? 'back' : 'backward' };
    if (e.code === 'BracketRight') return { kind: e.shiftKey ? 'front' : 'forward' };
    if (key === 'l' && e.shiftKey) return { kind: 'lock' };
    if (key === 'g') return { kind: e.shiftKey ? 'ungroup' : 'group' };
    if (e.shiftKey) {
      const how = ({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'top', ArrowDown: 'bottom' } as const)[
        e.key as 'ArrowLeft'
      ];
      if (how) return { kind: 'align', how };
    }
    return null;
  }
  if (e.altKey || ctrl) return null;

  if (e.shiftKey && e.code === 'Digit1') return { kind: 'fitAll' };
  if (e.shiftKey && e.code === 'Digit2') return { kind: 'fitSelection' };
  if (key === '?') return { kind: 'help' };

  const step = e.shiftKey ? 10 : 1;
  switch (e.key) {
    case 'ArrowLeft':
      return { kind: 'nudge', dx: -step, dy: 0 };
    case 'ArrowRight':
      return { kind: 'nudge', dx: step, dy: 0 };
    case 'ArrowUp':
      return { kind: 'nudge', dx: 0, dy: -step };
    case 'ArrowDown':
      return { kind: 'nudge', dx: 0, dy: step };
    case 'Delete':
    case 'Backspace':
      return { kind: 'delete' };
    case 'Enter':
      return { kind: 'edit' };
    case 'Escape':
      return { kind: 'deselect' };
  }
  if (e.shiftKey && key === 'h') return { kind: 'flipX' };
  if (e.shiftKey && key === 'v') return { kind: 'flipY' };
  if (e.shiftKey) return null;
  const tool = BY_KEY.get(key);
  return tool ? { kind: 'tool', tool } : null;
}

/** Ctrl, or ⌘ on a Mac, as shortcuts are written down. */
export const MOD =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl';

/** The shortcuts list, in groups, as they are written down. */
export const SHORTCUT_GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: 'Tools',
    items: [
      ['Select', 'V or 1'],
      ['Hand: move the view', 'H, or hold Space'],
      ['Pen', 'P or 7'],
      ['Highlighter', 'I'],
      ['Eraser', 'E or 0'],
      ['Rectangle', 'R or 2'],
      ['Diamond', 'D or 3'],
      ['Ellipse', 'O or 4'],
      ['Arrow', 'A or 5'],
      ['Line', 'L or 6'],
      ['Text', 'T or 8'],
      ['Sticky note', 'N'],
      ['Picture', '9'],
      ['Laser pointer', 'K'],
      ['Frame (canvas notes)', 'F'],
      ['Keep the tool after placing', 'Q'],
    ],
  },
  {
    title: 'Editing',
    items: [
      ['Undo', `${MOD} Z`],
      ['Redo', `${MOD} Shift Z  or  ${MOD} Y`],
      ['Cut, copy, paste', `${MOD} X, C, V`],
      ['Duplicate', `${MOD} D, or Alt + drag`],
      ['Copy and paste a style', `${MOD} Alt C, V`],
      ['Select all', `${MOD} A`],
      ['Find in the note', `${MOD} F (again: the browser’s own)`],
      ['Add to the selection', 'Shift + click'],
      ['Delete', 'Delete'],
      ['Nudge', 'Arrows (Shift: further)'],
      ['Type in the selected text', 'Enter'],
      ['Back one, forward one', `${MOD} [  ${MOD} ]`],
      ['To the back, to the front', `${MOD} Shift [  ]`],
      ['Lock or unlock', `${MOD} Shift L`],
      ['Deselect', 'Esc'],
    ],
  },
  {
    title: 'Organizing',
    items: [
      ['Group, ungroup', `${MOD} G, ${MOD} Shift G`],
      ['Pick one thing in a group', 'Double-click it'],
      ['Align left, right, top, bottom', `${MOD} Shift + arrows`],
      ['Flip across, flip down', 'Shift H, Shift V'],
      ['Move without snapping', `Hold ${MOD} while dragging`],
    ],
  },
  {
    title: 'Drawing and resizing',
    items: [
      ['Square, circle, 15° steps', 'Shift while drawing'],
      ['Keep proportions', 'Shift while resizing'],
      ['Resize from the middle', 'Alt while resizing'],
      ['Select with a loop', 'Alt + drag'],
    ],
  },
  {
    title: 'View',
    items: [
      ['Move', 'Scroll, Space + drag, middle button'],
      ['Zoom', `${MOD} + scroll, or pinch`],
      ['Zoom in, out', `${MOD} +  ${MOD} −`],
      ['Zoom to 100%', `${MOD} 0`],
      ['Fit everything', 'Shift 1'],
      ['Fit the selection', 'Shift 2'],
      ['Next or previous page or frame', 'Page Down, Page Up'],
      ['These shortcuts', '?'],
    ],
  },
];
