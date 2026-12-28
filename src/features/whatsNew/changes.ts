/**
 * What changed in Glassnote, newest first, in the words of someone using it. Add an entry
 * whenever something people can notice ships: the date it went live, and a line per change.
 */
export interface Release {
  /** When it went live, as YYYY-MM-DD. */
  date: string;
  changes: string[];
}

export const RELEASES: Release[] = [
  {
    date: '2026-12-28',
    changes: [
      'Undo and redo while typing go a word at a time, and redo brings back what was undone.',
      'Typing “- ”, “1. ”, “[] ” or “> ” at the start of a line makes a list, to-do or quote again.',
      'What’s new: this list.',
    ],
  },
  {
    date: '2026-12-11',
    changes: [
      'Sticky notes: text set to fit grows and shrinks as you stretch the note.',
      'Signing in keeps one library on every device, merged rather than copied, with plain reasons when it fails.',
    ],
  },
  {
    date: '2026-12-04',
    changes: [
      'On a page, a typed line wraps at the right margin instead of running off the paper.',
      'Sign in with Google to keep notes in step across devices.',
    ],
  },
  {
    date: '2026-11-29',
    changes: [
      'Find in a note with Ctrl or Cmd+F.',
      'Spelling and grammar checking, done on your device. Turn it on in Settings.',
      'Typing never scrolls the editor away, locked things stay put, and any tool can pick things.',
    ],
  },
  {
    date: '2026-11-25',
    changes: [
      'Text boxes and notes have lists, to-dos, quotes and callouts.',
      'Connector lines join things and follow them when they move.',
    ],
  },
  {
    date: '2026-11-22',
    changes: [
      'A new layout on every screen: tools along the top, their options in a panel on the left.',
      'Mouse, trackpad and keyboard: click to select, eight resize handles, shortcuts and a right-click menu.',
      'Bold, italic, underline and strikethrough, word by word.',
      'Group, align, space out, flip and snap things.',
      'Frames: named areas on the canvas that hold, cut and export what is in them.',
      'Hand notes to another device by QR code or a typed code, either way round.',
      'Live boards: invite someone in and watch their ink appear as they draw.',
    ],
  },
  {
    date: '2026-11-19',
    changes: [
      'Choose an endless canvas or pages when you make a note. Pages are strict, like paper.',
      'Pages scroll or flip like a notebook.',
    ],
  },
  {
    date: '2026-11-18',
    changes: [
      'Notes as real pages: A5, A4, A3 or Letter, ruled, grid, dotted or blank, with a Cornell layout.',
      'Gestures: three fingers to undo, redo or open a text box, and scribble to erase.',
      'Ink only appears while the pen really presses.',
      'Editable tables, a dependable pen mode with a hand toggle, and a tutorial.',
    ],
  },
  {
    date: '2026-11-16',
    changes: ['Layouts for phones, more accurate neat writing, and letters in your own hand.'],
  },
  {
    date: '2026-11-14',
    changes: [
      'Write as letters: your words redrawn in a handwriting font, in English or German.',
      'Active pens, like the Surface Pen, are supported.',
      'Writing sounds and vibration are gone.',
    ],
  },
  {
    date: '2026-11-13',
    changes: [
      'Neat writing tidies your words as you go.',
      'Favourite pens, settings, and installing Glassnote to work offline.',
      'Follows your system’s light or dark mode.',
    ],
  },
  {
    date: '2026-11-12',
    changes: ['The first Glassnote: handwriting on an endless canvas.'],
  },
];

/** A release's day as people read it, such as "28 December". */
export function releaseDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
}

/** A release's year. */
export const releaseYear = (date: string): string => date.slice(0, 4);
