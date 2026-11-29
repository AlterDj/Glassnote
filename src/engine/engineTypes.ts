/** What the engine tells the interface, and the settings it takes: its public types. */
import { type FingerMode } from './input/pen';
import { type LetterLang } from './letters/recognize';
import { type LetterStyle } from './letters/typeset';
import { type TextFont } from './text';
import { type TableCell } from './types';
import { type SelectionStyle } from './style';

export interface SelectionInfo {
  count: number;
  locked: boolean;
  /** Only sticky notes are selected, so recolouring means the note's paper colour. */
  allSticky: boolean;
  /** Text boxes or notes are selected, so the font can be changed. */
  hasText: boolean;
  /** Text boxes (not only notes) are selected, so size and weight can be changed too. */
  hasTextBoxes: boolean;
  /** One table is selected: its size, header, and the cell last tapped. */
  table: {
    rows: number;
    cols: number;
    header: boolean;
    row: number;
    col: number;
    fill: string;
    typing: boolean;
  } | null;
  /** What the selection has in common, so its options can show their current values. */
  style: SelectionStyle;
  /** How many things move as one (a group counts once); whether any of them is a group. */
  units: number;
  grouped: boolean;
  /** On a pages note: one thing can line up with its page. */
  onPages: boolean;
  /** One frame is selected: its id and name. */
  frame: { id: string; name: string } | null;
}

/** What the table buttons do, to the cell last tapped. */
export type TableAction = 'row-above' | 'row-below' | 'col-left' | 'col-right' | 'delete-row' | 'delete-col' | 'header';

/** A table to put on the page: its cells and whether the first row is a header. */
export interface TableData {
  rows: TableCell[][];
  header: boolean;
}

export interface EngineState {
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  isEmpty: boolean;
  selection: SelectionInfo | null;
  /** Whether the ruler is lying on the screen. */
  ruler: boolean;
  /** Class mode: the page in view (from 0) and how many pages there are. */
  page: { index: number; count: number } | null;
  /** The zoom writing box is open. */
  zoomBox: boolean;
  /** Typing in a text box, a note or a table cell: the formatting bar shows. */
  typing: 'text' | 'sticky' | 'cell' | null;
  /** How many frames the note has. */
  frames: number;
  /** Find in the note: how many matches, and which one is shown (from 0; -1 for none). */
  find: { count: number; current: number } | null;
}

export interface DebugInfo {
  kind: string;
  contact: number;
  pressure: number;
  mode: string;
  pointers: number;
  samplesPerSec: number;
  /** The most recent thing the input was understood as. */
  last: string;
}

export type PersistKind = 'doc' | 'camera' | 'meta';

/**
 * Things the engine asks the interface to do: switch to the lasso because something
 * just got selected, or go back to the previous tool because a note or text box has
 * been placed.
 */
export type EngineRequest =
  | 'use-lasso'
  | 'placed'
  | 'letters-offline'
  | 'pen-detected'
  | 'focus'
  /** The context menu was asked for, or put away: read it with `menuPoint()`. */
  | 'context-menu'
  /** The engine changed the paper itself (a page was added): read it with `currentPaper()`. */
  | 'paper'
  /** Some writing lies outside the pages: offer `bringOntoPage()`. */
  | 'pages-outside'
  /** Something new was put on the page (pasted, a picture, a table) and selected: show it. */
  | 'created'
  /** A frame's name was double-tapped: rename it (`frameToRename()`, `renameFrame()`). */
  | 'frame-name'
  /** A page's header was tapped: edit it (`headerToEdit()`, `setPageHeader()`). */
  | 'header-edit'
  /** An underlined spelling or grammar problem was tapped: offer fixes (`spellingTapped()`). */
  | 'spelling';

/** A stretch of typed text: a text box or note, or one table cell, and what it says now. */
export interface TextSpot {
  id: string;
  cell?: [number, number];
  text: string;
}

/** A spelling or grammar problem in typed text, found by the checker outside the engine. */
export interface TextProblem extends TextSpot {
  /** Characters [start, end) of `text`, the text as it was checked. */
  start: number;
  end: number;
  kind: 'spelling' | 'grammar';
  message: string;
  suggestions: string[];
}

/** Gestures that can be switched off, for devices whose own gestures get in the way. */
export interface GestureConfig {
  threeFinger: boolean;
  scribble: boolean;
}

/** How a text box from the three-finger swipe up looks. */
export interface TextDefaults {
  fontSize: number;
  font: TextFont;
  weight: number;
  color: string;
}

/** What an active pen's side button does. */
export type BarrelAction = 'eraser' | 'lasso' | 'undo';

export interface StylusConfig {
  /** Switch to pen mode when an active pen is used. */
  auto: boolean;
  /** A pen has been used here before, so start in pen mode. */
  penSeen: boolean;
  barrel: BarrelAction;
  /** The eraser the button and the eraser end use. */
  eraser: { mode: 'stroke' | 'precise'; radius: number };
  /** What fingers do: decided by pen detection, or chosen with the hand button. */
  fingers: FingerMode;
  /** A pen pressing less than this counts as lifted, though it may still say it is down. */
  liftAt?: number;
}

/** Write as letters: each finished word is read and redrawn in a handwriting font. */
export interface LettersConfig {
  on: boolean;
  /** The languages each word is read in; with both, the readings are weighed together. */
  langs: LetterLang[];
  /** The language to lean towards until a line shows which one it is in. */
  prefer: LetterLang;
  style: LetterStyle;
  /** Names and other words to keep exactly as spelled here. */
  myWords: string[];
  /** Lean and stretch the letters to look like each word as it was written. */
  matchStyle: boolean;
}

/**
 * Where the single drawing touch is, for the interface to react to: controls fade
 * when the tip passes under them.
 */
export type TouchReport =
  { kind: 'start'; x: number; y: number } | { kind: 'move'; x: number; y: number } | { kind: 'end' };
