import type { ReactNode } from 'react';
import type { PenKind } from '@/engine/types';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const UndoIcon = () => (
  <Icon>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
  </Icon>
);

export const RedoIcon = () => (
  <Icon>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H10a6 6 0 0 0 0 12h3" />
  </Icon>
);

/* Writing instruments are all drawn the same way: upright, tip down. */

const FountainIcon = () => (
  <Icon>
    <path d="M9.5 2.5h5V8l3 5.5-5.5 8-5.5-8L9.5 8z" />
    <path d="M12 21.5V14" />
    <circle cx="12" cy="12.4" r="1.3" />
  </Icon>
);

const FinelinerIcon = () => (
  <Icon>
    <path d="M9.8 2.5h4.4v12.2L12 21.5l-2.2-6.8z" />
    <path d="M9.8 6.5h4.4" />
    <path d="M9.8 14.7h4.4" />
  </Icon>
);

const PencilIcon = () => (
  <Icon>
    <path d="M8.8 2.5h6.4v12L12 21.5l-3.2-7z" />
    <path d="M8.8 14.5l1.6-1.2 1.6 1.2 1.6-1.2 1.6 1.2" />
    <path d="M8.8 5.5h6.4" />
  </Icon>
);

const MarkerIcon = () => (
  <Icon>
    <path d="M8 2.5h8v10l-1.8 3.2H9.8L8 12.5z" />
    <path d="M10.2 15.7v3.8l3.6-1.8v-2" />
    <path d="M8 6h8" />
  </Icon>
);

export const HighlighterIcon = () => (
  <Icon>
    <path d="M7.5 2.5h9v8.5l-2 3.2h-5l-2-3.2z" />
    <path d="M9.5 14.2v3.3h5v-3.3" />
    <path d="M5 21.5h14" />
  </Icon>
);

export const EraserIcon = () => (
  <Icon>
    <path d="M20.5 20.5H9.6l-5.4-5.4a2 2 0 0 1 0-2.8l8.1-8.1a2 2 0 0 1 2.8 0l5.2 5.2a2 2 0 0 1 0 2.8l-8.3 8.3" />
    <path d="m8.6 8.8 7.9 7.9" />
  </Icon>
);

export const PaperIcon = () => (
  <Icon>
    <path d="M6 3h8.5L19 7.5V21H6z" />
    <path d="M14.5 3v4.5H19" />
    <path d="M9 12.5h7M9 16.5h7" />
  </Icon>
);

export function PenIcon({ kind }: { kind: PenKind }) {
  switch (kind) {
    case 'fountain':
      return <FountainIcon />;
    case 'fineliner':
      return <FinelinerIcon />;
    case 'pencil':
      return <PencilIcon />;
    case 'marker':
      return <MarkerIcon />;
    case 'highlighter':
      return <HighlighterIcon />;
  }
}

export const LassoIcon = () => (
  <Icon>
    <ellipse cx="12" cy="10" rx="8.5" ry="6" strokeDasharray="3 2.7" />
    <path d="M7.6 15.4c-1.3 1.7-.5 3.8 1.3 3.8 1.7 0 2.4-1.8 1.2-3.1" />
  </Icon>
);

const StickyIcon = () => (
  <Icon>
    <path d="M5 4.5h14v9.5l-5 5H5z" />
    <path d="M19 14h-5v5" />
  </Icon>
);

const TextIcon = () => (
  <Icon>
    <path d="M6 7V5h12v2" />
    <path d="M12 5v14" />
    <path d="M9.5 19h5" />
  </Icon>
);

export const ImageIcon = () => (
  <Icon>
    <path d="M4 5.5h16v13H4z" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="m4.5 17 5-4.5 3.5 3 2.5-2 4 3.5" />
  </Icon>
);

const RectIcon = () => (
  <Icon>
    <path d="M4.5 6.5h15v11h-15z" />
  </Icon>
);

const DiamondIcon = () => (
  <Icon>
    <path d="M12 3.5 20.5 12 12 20.5 3.5 12z" />
  </Icon>
);

const EllipseIcon = () => (
  <Icon>
    <ellipse cx="12" cy="12" rx="8" ry="6.5" />
  </Icon>
);

const TriangleIcon = () => (
  <Icon>
    <path d="M12 5.5 20 19H4z" />
  </Icon>
);

const LineIcon = () => (
  <Icon>
    <path d="M5 19 19 5" />
  </Icon>
);

const ArrowIcon = () => (
  <Icon>
    <path d="M5 19 19 5" />
    <path d="M11 5h8v8" />
  </Icon>
);

/** Icon for whatever the Add slot currently places. */
export function AddKindIcon({ kind }: { kind: string }) {
  switch (kind) {
    case 'sticky':
      return <StickyIcon />;
    case 'text':
      return <TextIcon />;
    case 'rect':
      return <RectIcon />;
    case 'diamond':
      return <DiamondIcon />;
    case 'ellipse':
      return <EllipseIcon />;
    case 'triangle':
      return <TriangleIcon />;
    case 'line':
      return <LineIcon />;
    case 'table':
      return <TableIcon />;
    default:
      return <ArrowIcon />;
  }
}

export const DuplicateIcon = () => (
  <Icon>
    <path d="M8.5 8.5h11v11h-11z" />
    <path d="M15.5 8.5v-4h-11v11h4" />
  </Icon>
);

export const FrontIcon = () => (
  <Icon>
    <path d="M5 4.5h14" />
    <path d="M12 20V9" />
    <path d="M7.5 13.5 12 9l4.5 4.5" />
  </Icon>
);

export const BackIcon = () => (
  <Icon>
    <path d="M5 19.5h14" />
    <path d="M12 4v11" />
    <path d="M7.5 10.5 12 15l4.5-4.5" />
  </Icon>
);

export const LockIcon = () => (
  <Icon>
    <path d="M6.5 11h11v9h-11z" />
    <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
  </Icon>
);

export const UnlockIcon = () => (
  <Icon>
    <path d="M6.5 11h11v9h-11z" />
    <path d="M8.5 11V8a3.5 3.5 0 0 1 6.8-1.2" />
  </Icon>
);

export const TrashIcon = () => (
  <Icon>
    <path d="M5 7h14" />
    <path d="M9.5 7V4.5h5V7" />
    <path d="m7 7 .8 12.5h8.4L17 7" />
    <path d="M10 10.5v6M14 10.5v6" />
  </Icon>
);

export const BackChevronIcon = () => (
  <Icon>
    <path d="M14.5 5 7.5 12l7 7" />
  </Icon>
);

export const PlusIcon = () => (
  <Icon>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);

export const SearchIcon = () => (
  <Icon>
    <circle cx="10.8" cy="10.8" r="6.3" />
    <path d="m15.6 15.6 4.4 4.4" />
  </Icon>
);

export const SortIcon = () => (
  <Icon>
    <path d="M4.5 7h15M7 12h10M9.5 17h5" />
  </Icon>
);

export const MoreIcon = () => (
  <Icon>
    <circle cx="5.5" cy="12" r="0.9" fill="currentColor" />
    <circle cx="12" cy="12" r="0.9" fill="currentColor" />
    <circle cx="18.5" cy="12" r="0.9" fill="currentColor" />
  </Icon>
);

export const PinIcon = () => (
  <Icon>
    <path d="M9 3.5h6l-.8 6 3.3 3.5h-11l3.3-3.5z" />
    <path d="M12 13v7.5" />
  </Icon>
);

export const FolderIcon = () => (
  <Icon>
    <path d="M3.5 6.5h6l2 2.5h9v10h-17z" />
  </Icon>
);

export const RenameIcon = () => (
  <Icon>
    <path d="m5 19 .8-4L16.3 4.5l3.2 3.2L9 18.2z" />
    <path d="m14 6.8 3.2 3.2" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon>
    <path d="m6 6 12 12M18 6 6 18" />
  </Icon>
);

export const CheckIcon = () => (
  <Icon>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);

export const ShareIcon = () => (
  <Icon>
    <path d="M12 15V3.5" />
    <path d="m7.5 8 4.5-4.5L16.5 8" />
    <path d="M6 11.5v8.5h12v-8.5" />
  </Icon>
);

export const SaveIcon = () => (
  <Icon>
    <path d="M12 4v11.5" />
    <path d="m7.5 11 4.5 4.5 4.5-4.5" />
    <path d="M5 20h14" />
  </Icon>
);

export const ImportIcon = () => (
  <Icon>
    <path d="M12 20V8.5" />
    <path d="m7.5 13 4.5-4.5 4.5 4.5" />
    <path d="M5 4h14" />
  </Icon>
);

/** A note file: a page with a folded corner and a line of writing. */
export const NoteFileIcon = () => (
  <Icon>
    <path d="M6 3h8.5L19 7.5V21H6z" />
    <path d="M14.5 3v4.5H19" />
    <path d="M9 15.5c1-1.6 1.8-1.6 2.4 0s1.4 1.6 2.4 0 1.4-1.6 2.2 0" />
  </Icon>
);

/** Neat writing: a wavy line that settles into a smooth one, with a spark. */
export const NeatIcon = () => (
  <Icon>
    <path d="M3.5 16.5c2-3 3.5-3 5 0s3 3 5 0 3-3 4.5-1" />
    <path d="M17 4.5v4M15 6.5h4" />
  </Icon>
);

/** Write as letters: a scribble becoming a clean letter A. */
export const LettersIcon = () => (
  <Icon>
    <path d="M3.5 17c1.5-2.5 2.6-2.5 3.6 0s2-2.5 3-1" />
    <path d="m13 18 3.5-11 3.5 11M14.3 14h4.4" />
  </Icon>
);

/** A small grid: a table. */
export const TableIcon = () => (
  <Icon>
    <rect x="3.5" y="5" width="17" height="14" rx="2" />
    <path d="M3.5 10h17M3.5 14.5h17M9.5 5v14" />
  </Icon>
);

/** A clipboard: paste. */
export const PasteIcon = () => (
  <Icon>
    <path d="M9 4.5h6v2.5H9z" />
    <path d="M9 5.5H6.5v14h11v-14H15" />
    <path d="M9.5 12h5M9.5 15.5h3.5" />
  </Icon>
);

/** Two stacked pages: copy. */
export const CopyIcon = () => (
  <Icon>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 5.5v-1a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h1" />
  </Icon>
);

/** A row of a table with a plus above or below it. */
export const RowAddIcon = ({ below = false }: { below?: boolean }) => (
  <Icon>
    <rect x="4" y={below ? 5 : 12} width="16" height="7" rx="1.5" />
    <path d={below ? 'M12 15.5v5M9.5 18h5' : 'M12 3.5v5M9.5 6h5'} />
  </Icon>
);

/** A column of a table with a plus to its left or right. */
export const ColAddIcon = ({ right = false }: { right?: boolean }) => (
  <Icon>
    <rect x={right ? 5 : 12} y="4" width="7" height="16" rx="1.5" />
    <path d={right ? 'M15.5 12h5M18 9.5v5' : 'M3.5 12h5M6 9.5v5'} />
  </Icon>
);

/** A row or column with a cross: delete it. */
export const RowDeleteIcon = ({ col = false }: { col?: boolean }) => (
  <Icon>
    {col ? (
      <rect x="8.5" y="4" width="7" height="16" rx="1.5" />
    ) : (
      <rect x="4" y="8.5" width="16" height="7" rx="1.5" />
    )}
    <path d="m10 10 4 4M14 10l-4 4" />
  </Icon>
);

/** A table whose top row is filled in: the header row. */
export const HeaderRowIcon = () => (
  <Icon>
    <rect x="3.5" y="5" width="17" height="14" rx="2" />
    <path d="M3.5 10h17" />
    <path d="M5 7.5h14" strokeWidth="3" />
  </Icon>
);

/** An arrow to the next cell. */
export const NextCellIcon = ({ down = false }: { down?: boolean }) => (
  <Icon>
    <path d={down ? 'M12 5v13M7 13l5 5 5-5' : 'M5 12h13M13 7l5 5-5 5'} />
  </Icon>
);

/** An open hand with arrows: fingers move the page. */
export const HandMoveIcon = () => (
  <Icon>
    <path d="M8.5 12.5V6.8a1.3 1.3 0 0 1 2.6 0v4.7M11.1 11V5.6a1.3 1.3 0 0 1 2.6 0V11M13.7 11.2V6.6a1.3 1.3 0 0 1 2.6 0v6.6c0 3.4-2.2 6.3-5.6 6.3-2.3 0-3.7-1-5-3l-1.7-2.8a1.3 1.3 0 0 1 2.2-1.4l1.3 1.6" />
    <path d="M19.5 4.5v3M18 6h3" />
  </Icon>
);

/** A pointing finger drawing a line: fingers draw too. */
export const HandDrawIcon = () => (
  <Icon>
    <path d="M9.5 13V5.8a1.4 1.4 0 0 1 2.8 0V12M12.3 11.6V9.4a1.3 1.3 0 0 1 2.6 0v2.2M14.9 11.8v-1a1.3 1.3 0 0 1 2.6 0v2.8c0 3.2-2.1 5.9-5.3 5.9-2.2 0-3.5-.9-4.8-2.8l-1.6-2.7a1.3 1.3 0 0 1 2.2-1.4l1.2 1.4" />
    <path d="M3 5.5c1.2-1 2.2-1 3 0" />
  </Icon>
);

/** An open book: the tutorial. */
export const TutorialIcon = () => (
  <Icon>
    <path d="M12 6.5c-1.8-1.3-4.3-1.8-7.5-1.5v12.5c3.2-.3 5.7.2 7.5 1.5 1.8-1.3 4.3-1.8 7.5-1.5V5c-3.2-.3-5.7.2-7.5 1.5Z" />
    <path d="M12 6.5V19" />
  </Icon>
);

/** What's new: a sparkle. */
export const SparkleIcon = () => (
  <Icon>
    <path d="M12 3.5c.5 4.2 2.3 6 6.5 6.5-4.2.5-6 2.3-6.5 6.5-.5-4.2-2.3-6-6.5-6.5 4.2-.5 6-2.3 6.5-6.5Z" />
    <path d="M18.5 15.5c.2 1.6.9 2.3 2.5 2.5-1.6.2-2.3.9-2.5 2.5-.2-1.6-.9-2.3-2.5-2.5 1.6-.2 2.3-.9 2.5-2.5Z" />
  </Icon>
);

export const LaserIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" />
    <path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9 18 18M18 6l-2.1 2.1M8.1 15.9 6 18" />
  </Icon>
);

export const RulerIcon = () => (
  <Icon>
    <path d="m3.5 15.5 12-12 5 5-12 12z" />
    <path d="m7.5 11.5 2 2M10.5 8.5l2 2M13.5 5.5l2 2" />
  </Icon>
);

export const PdfIcon = () => (
  <Icon>
    <path d="M6 3h8.5L19 7.5V21H6z" />
    <path d="M14.5 3v4.5H19" />
    <path d="M9 17v-5h1.6a1.5 1.5 0 0 1 0 3H9M14 12v5M14 12h2.5M14 14.5h2" />
  </Icon>
);

export const SettingsIcon = () => (
  <Icon>
    <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="12" r="2" />
    <circle cx="17" cy="17" r="2" />
  </Icon>
);

/** Two pages, one behind the other: the page strip. */
export const PagesIcon = () => (
  <Icon>
    <rect x="7.5" y="3.5" width="11" height="14" rx="1.8" />
    <path d="M5.5 7v12.2c0 .7.6 1.3 1.3 1.3H15" />
  </Icon>
);

/** An open, unbounded sheet: the endless canvas. */
export const CanvasIcon = () => (
  <Icon>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
    <path d="M8.5 13.5c1.2-2.4 2.6-3.6 4-3.2 1.6.5.6 3 2 3.2.8.1 1.4-.5 2-1.4" />
  </Icon>
);

/** A magnified strip with a pen line in it: the zoom writing box. */
export const ZoomBoxIcon = () => (
  <Icon>
    <rect x="3.5" y="12.5" width="17" height="7" rx="2" />
    <path d="M6.5 16.5c1-1.4 1.8-1.4 2.4 0s1.5 1.4 2.4 0 1.6-1.4 2.4 0" />
    <path d="M8 9.5 10.5 5h3L16 9.5" />
  </Icon>
);

/** Three lines: the main menu. */
export const MenuIcon = () => (
  <Icon>
    <path d="M4.5 7h15M4.5 12h15M4.5 17h15" />
  </Icon>
);

/** An open palm: the Hand tool, which only moves the view. */
export const PanIcon = () => (
  <Icon>
    <path d="M8 12.5V7a1.4 1.4 0 0 1 2.8 0v4.5M10.8 11V5.2a1.4 1.4 0 0 1 2.8 0V11M13.6 11V6.5a1.4 1.4 0 0 1 2.8 0V14c0 3.6-2.4 6.5-6 6.5-2.4 0-3.9-1.1-5.2-3.1l-1.8-3a1.4 1.4 0 0 1 2.3-1.5L8 14.6" />
  </Icon>
);

export const MinusIcon = () => (
  <Icon>
    <path d="M5 12h14" />
  </Icon>
);

/** A question mark in a circle: help. */
export const HelpIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6" />
    <circle cx="12" cy="16.9" r="0.6" fill="currentColor" />
  </Icon>
);

/** One step up the stack. */
export const ForwardIcon = () => (
  <Icon>
    <path d="M12 19V6" />
    <path d="M7.5 10.5 12 6l4.5 4.5" />
  </Icon>
);

/** One step down the stack. */
export const BackwardIcon = () => (
  <Icon>
    <path d="M12 5v13" />
    <path d="M7.5 13.5 12 18l4.5-4.5" />
  </Icon>
);

/** A wavy line crossed out: the eraser takes the whole line. */
export const WholeStrokeIcon = () => (
  <Icon>
    <path d="M3.5 13c2.2-3.5 4-3.5 5.6 0s3.4 3.5 5.6 0 3.4-3.5 5.3-.5" />
    <path d="m9.5 7 5 10M14.5 7l-5 10" strokeOpacity="0.55" />
  </Icon>
);

/** A wavy line with a gap rubbed out of it: the eraser takes only what it touches. */
export const PreciseEraseIcon = () => (
  <Icon>
    <path d="M3.5 13c2-3.3 3.6-3.4 5-.6M15 13.6c1.6 2 3 1.7 5.5-1.6" />
    <circle cx="12" cy="12.5" r="2.6" strokeDasharray="2 1.6" />
  </Icon>
);

/** A painter's palette: the style of the tool or of what is selected. */
export const PaletteIcon = () => (
  <Icon>
    <path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.3 0 1.8-.9 1.4-1.9-.5-1.2.2-2.4 1.5-2.4h1.8a3.8 3.8 0 0 0 3.8-3.8c0-4.9-3.8-8.9-8.5-8.9Z" />
    <circle cx="7.8" cy="11.5" r="1" fill="currentColor" />
    <circle cx="10.5" cy="7.5" r="1" fill="currentColor" />
    <circle cx="15" cy="8" r="1" fill="currentColor" />
  </Icon>
);

/** A small caret: this button opens a menu of more choices. */
export const CaretIcon = () => (
  <svg viewBox="0 0 8 8" aria-hidden="true">
    <path
      d="M1.5 3 4 5.5 6.5 3"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** People: working on a board together. */
/** One person: an account. */
export const AccountIcon = () => (
  <Icon>
    <circle cx="12" cy="8.6" r="3.6" />
    <path d="M5 19.5c.9-3.6 3.6-5.7 7-5.7s6.1 2.1 7 5.7" />
  </Icon>
);

export const PeopleIcon = () => (
  <Icon>
    <circle cx="9" cy="8.5" r="3.2" />
    <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
    <circle cx="16.5" cy="9.5" r="2.6" />
    <path d="M15.5 14.2c2.6-.3 4.5 1.3 5 4.3" />
  </Icon>
);

/** A note leaving for another device: a phone with an arrow out. */
export const HandoffIcon = () => (
  <Icon>
    <rect x="3.5" y="4" width="9.5" height="16" rx="2" />
    <path d="M7 17h2.5" />
    <path d="M14.5 12h6.5M18 8.5l3.5 3.5-3.5 3.5" />
  </Icon>
);

/** A note arriving from another device: an arrow into a phone. */
export const ReceiveIcon = () => (
  <Icon>
    <rect x="11" y="4" width="9.5" height="16" rx="2" />
    <path d="M14.5 17H17" />
    <path d="M2.5 12H9M5.5 8.5 9 12l-3.5 3.5" />
  </Icon>
);

/** A keyboard: the keyboard shortcuts. */
export const KeyboardIcon = () => (
  <Icon>
    <rect x="3" y="6.5" width="18" height="11" rx="2" />
    <path d="M7 10h.01M10 10h.01M13 10h.01M16 10h.01M7 13.5h.01M17 13.5h.01M9.5 14h5" strokeWidth="2" />
  </Icon>
);

/* Paragraph formats, for the format bar. */

export const BulletListIcon = () => (
  <Icon>
    <circle cx="5" cy="6.5" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="5" cy="17.5" r="1.2" fill="currentColor" stroke="none" />
    <path d="M9.5 6.5H20M9.5 12H20M9.5 17.5H20" />
  </Icon>
);

export const NumberListIcon = () => (
  <Icon>
    <path d="M4 4.8 5.4 4v5" />
    <path d="M3.8 14.2a1.5 1.5 0 0 1 2.6 1c0 1.2-2.6 2.2-2.6 3.8h2.8" />
    <path d="M10 6.5H20M10 12H20M10 17.5H20" />
  </Icon>
);

export const TodoListIcon = () => (
  <Icon>
    <rect x="3.5" y="4" width="6" height="6" rx="1.4" />
    <path d="m5 7 1.2 1.2L8.3 5.8" />
    <rect x="3.5" y="14" width="6" height="6" rx="1.4" />
    <path d="M13 7h7.5M13 17h7.5" />
  </Icon>
);

export const QuoteIcon = () => (
  <Icon>
    <path d="M5 4.5v15" strokeWidth="2.4" />
    <path d="M10 7.5h10M10 12h10M10 16.5h6.5" />
  </Icon>
);

export const CalloutIcon = () => (
  <Icon>
    <rect x="2.8" y="4.5" width="18.4" height="15" rx="3.5" />
    <path d="M7.6 9.2a1.9 1.9 0 0 1 3.8 0c0 1.2-1.1 1.6-1.1 2.6h-1.6c0-1-1.1-1.4-1.1-2.6Z" />
    <path d="M8.9 14h1.2" />
    <path d="M14 10h4M14 13.5h3" />
  </Icon>
);

export const IndentIcon = () => (
  <Icon>
    <path d="M10 6h10M10 12h10M10 18h10" />
    <path d="m4 9 3 3-3 3" />
  </Icon>
);

export const OutdentIcon = () => (
  <Icon>
    <path d="M10 6h10M10 12h10M10 18h10" />
    <path d="M7 9 4 12l3 3" />
  </Icon>
);
