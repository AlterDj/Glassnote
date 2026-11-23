/** The tutorial: one card per thing Glassnote can do, each with a small animation. */

export type Art =
  | 'write'
  | 'move'
  | 'undo'
  | 'pen-mode'
  | 'shapes'
  | 'select'
  | 'scribble'
  | 'neat'
  | 'letters'
  | 'text'
  | 'tables'
  | 'pages'
  | 'focus';

export interface Card {
  art: Art;
  title: string;
  text: string;
}

export const CARDS: Card[] = [
  {
    art: 'write',
    title: 'Write',
    text: 'Write anywhere on an endless page. Pens, colours, sizes and favourites sit in the panel on the left.',
  },
  {
    art: 'move',
    title: 'Move and zoom',
    text: 'Two fingers move the page and pinch to zoom. Double-tap with two to fit it all.',
  },
  {
    art: 'undo',
    title: 'Undo and redo',
    text: 'Tap two fingers to undo, three to redo — or swipe three fingers left and right.',
  },
  {
    art: 'pen-mode',
    title: 'Pen mode',
    text: 'With a stylus, fingers move the page and tap to pick things. The hand lets them draw.',
  },
  {
    art: 'shapes',
    title: 'Shapes and the ruler',
    text: 'Pause at the end of a shape to tidy it. Lay down the ruler for straight lines.',
  },
  {
    art: 'select',
    title: 'Select and move',
    text: 'Draw a loop with the lasso, or hold still on something, then drag, resize or turn it.',
  },
  {
    art: 'scribble',
    title: 'Scribble to erase',
    text: 'Scratch quickly over writing to rub it out — no need to pick up the eraser.',
  },
  {
    art: 'neat',
    title: 'Neat writing',
    text: 'Your own writing, smoothed and levelled as you go. Gentle or Strong, in Settings.',
  },
  {
    art: 'letters',
    title: 'Write as letters',
    text: 'Words turn into neat letters as you write — even in your own handwriting.',
  },
  {
    art: 'text',
    title: 'Text, notes and fonts',
    text: 'Swipe three fingers up to type. Text and sticky notes come in Sans, Mono or Hand.',
  },
  {
    art: 'tables',
    title: 'Tables',
    text: 'Hold on the page to paste a table, text or picture. Import CSV or Excel too.',
  },
  {
    art: 'pages',
    title: 'Class mode',
    text: 'Start a note as pages: A4 or A3, ruled or Cornell. Scroll or flip; writing meets the lines.',
  },
  {
    art: 'focus',
    title: 'Focus, import and handoff',
    text: 'Three fingers down: a clean page. Import PDFs. Scan a QR, or tap Receive, to move notes across.',
  },
];
