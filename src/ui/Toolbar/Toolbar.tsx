import { motion } from 'motion/react';
import { useContext, type ReactNode } from 'react';
import type { Engine, SelectionInfo } from '../../engine/engine';
import { PENS, resolveColor } from '../../engine/pens';
import { SPRING } from '../controls/controls';
import {
  AddKindIcon,
  BackIcon,
  ColAddIcon,
  CopyIcon,
  DuplicateIcon,
  EraserIcon,
  FrontIcon,
  HandDrawIcon,
  HandMoveIcon,
  HeaderRowIcon,
  HighlighterIcon,
  LaserIcon,
  LassoIcon,
  LockIcon,
  NextCellIcon,
  PenIcon,
  RenameIcon,
  RowAddIcon,
  RowDeleteIcon,
  SaveIcon,
  TrashIcon,
  UnlockIcon,
} from '../icons';
import type { SheetId } from '../sheets/Sheets';
import { useTools, type ActiveTool } from '../state/tools';
import { useSettings } from '../state/settings';
import { penOnlyFor } from '../../engine/input/pen';
import { SurfaceDark } from '../surface';

/** A touch screen that also has a fine pointer (a pen or a trackpad), such as a Surface. */
const touchAndPen =
  typeof navigator !== 'undefined' &&
  navigator.maxTouchPoints > 0 &&
  typeof matchMedia === 'function' &&
  matchMedia('(any-pointer: fine)').matches;

/**
 * With a pen around: whether fingers move the page (pen mode) or draw too. Shown once a
 * pen has been seen, or on any touch screen that also has a pen or trackpad.
 */
function HandButton() {
  const { fingers, stylusAuto, penSeen, set } = useSettings();
  if (!penSeen && !touchAndPen) return null;
  const pan = penOnlyFor(fingers, stylusAuto, penSeen);
  return (
    <motion.button
      type="button"
      className="tool"
      aria-label={pan ? 'Fingers move the page. Tap so fingers draw too' : 'Fingers draw. Tap so only the pen draws'}
      aria-pressed={pan}
      whileTap={{ scale: 0.9 }}
      transition={SPRING}
      onClick={() => set({ fingers: pan ? 'draw' : 'pan' })}
    >
      <span className="tool__icon">{pan ? <HandMoveIcon /> : <HandDrawIcon />}</span>
    </motion.button>
  );
}

function ToolButton({
  label,
  active,
  expanded,
  onPress,
  children,
}: {
  label: string;
  active: boolean;
  expanded?: boolean;
  onPress(): void;
  children: ReactNode;
}) {
  return (
    <motion.button
      type="button"
      className="tool"
      aria-label={label}
      aria-pressed={active}
      aria-expanded={expanded}
      whileTap={{ scale: 0.9 }}
      transition={SPRING}
      onClick={onPress}
    >
      {active && <motion.span className="tool__capsule" layoutId="tool-capsule" transition={SPRING} />}
      <span className="tool__icon">{children}</span>
    </motion.button>
  );
}

export function Toolbar({
  sheet,
  onSheet,
  selection,
}: {
  sheet: SheetId | null;
  onSheet(sheet: SheetId | null): void;
  selection: SelectionInfo | null;
}) {
  const t = useTools();
  const dark = useContext(SurfaceDark);
  const { active } = t;

  // First tap selects a tool; tapping the selected tool opens (or closes) its options.
  const press = (tool: Exclude<ActiveTool, 'lasso'>) => {
    if (active !== tool) {
      t.setActive(tool);
      // Add always needs a choice (what to add), so it opens straight away.
      onSheet(tool === 'add' ? 'add' : null);
    } else {
      onSheet(sheet === tool ? null : tool);
    }
  };

  // The dot shows the colour the next mark will have. With the lasso it repaints the selection.
  const recolouring = active === 'lasso' && !!selection && !selection.locked;
  const lasing = active === 'pen' && t.laser;
  const penName = t.laser ? 'Laser pointer' : PENS[t.pen].label;
  const colourOff = active === 'eraser' || lasing || (active === 'lasso' && !recolouring);
  const colour =
    active === 'highlighter'
      ? t.highlighterColor
      : (active === 'add' && t.addKind === 'sticky') || (recolouring && selection?.allSticky)
        ? t.stickyColor
        : t.penColor;
  const colourLabel = recolouring
    ? 'Colour of the selection'
    : active === 'highlighter'
      ? 'Highlighter colour'
      : active === 'add' && t.addKind === 'sticky'
        ? 'Note colour'
        : 'Ink colour';

  return (
    <motion.div
      className="toolbar glass"
      role="toolbar"
      aria-label="Tools"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={SPRING}
    >
      <ToolButton
        label={active === 'pen' ? `${penName}. Tap for options.` : penName}
        active={active === 'pen'}
        expanded={active === 'pen' ? sheet === 'pen' : undefined}
        onPress={() => press('pen')}
      >
        {t.laser ? <LaserIcon /> : <PenIcon kind={t.pen} />}
      </ToolButton>
      <ToolButton
        label={active === 'highlighter' ? 'Highlighter. Tap for options.' : 'Highlighter'}
        active={active === 'highlighter'}
        expanded={active === 'highlighter' ? sheet === 'highlighter' : undefined}
        onPress={() => press('highlighter')}
      >
        <HighlighterIcon />
      </ToolButton>
      <ToolButton
        label={active === 'eraser' ? 'Eraser. Tap for options.' : 'Eraser'}
        active={active === 'eraser'}
        expanded={active === 'eraser' ? sheet === 'eraser' : undefined}
        onPress={() => press('eraser')}
      >
        <EraserIcon />
      </ToolButton>
      <ToolButton
        label="Select and move"
        active={active === 'lasso'}
        onPress={() => {
          t.setActive('lasso');
          onSheet(null);
        }}
      >
        <LassoIcon />
      </ToolButton>
      <ToolButton
        label="Add a note, text, picture or shape"
        active={active === 'add'}
        expanded={sheet === 'add'}
        onPress={() => press('add')}
      >
        <AddKindIcon kind={t.addKind} />
      </ToolButton>

      <HandButton />

      <span className="toolbar__rule" />

      <motion.button
        type="button"
        className="color-dot"
        aria-label={colourLabel}
        aria-expanded={sheet === 'color'}
        disabled={colourOff}
        whileTap={colourOff ? undefined : { scale: 0.9 }}
        transition={SPRING}
        onClick={() => onSheet(sheet === 'color' ? null : 'color')}
      >
        <span style={{ background: resolveColor(colour, dark) }} />
      </motion.button>
    </motion.div>
  );
}

/** What can be done with the current selection. Sits where the option sheets open. */
/**
 * With one table selected: its own buttons, for the cell last tapped. They keep the
 * keyboard up, so ↓ and → move on to the next cell while typing.
 */
export function TableBar({
  engine,
  selection,
  onCopy,
  onSave,
}: {
  engine: Engine;
  selection: SelectionInfo;
  onCopy(): void;
  onSave(kind: 'csv' | 'md'): void;
}) {
  const t = selection.table;
  if (!t || selection.locked) return null;
  const actions: { label: string; icon: ReactNode; run(): void }[] = [
    { label: 'Type', icon: <RenameIcon />, run: () => engine.nextCell(0, 0) },
    { label: 'Next', icon: <NextCellIcon down />, run: () => engine.nextCell(1, 0) },
    { label: 'Right', icon: <NextCellIcon />, run: () => engine.nextCell(0, 1) },
    { label: 'Row', icon: <RowAddIcon />, run: () => engine.tableAction('row-above') },
    { label: 'Row', icon: <RowAddIcon below />, run: () => engine.tableAction('row-below') },
    { label: 'Column', icon: <ColAddIcon />, run: () => engine.tableAction('col-left') },
    { label: 'Column', icon: <ColAddIcon right />, run: () => engine.tableAction('col-right') },
    { label: 'Row', icon: <RowDeleteIcon />, run: () => engine.tableAction('delete-row') },
    { label: 'Column', icon: <RowDeleteIcon col />, run: () => engine.tableAction('delete-col') },
    { label: t.header ? 'Header on' : 'Header', icon: <HeaderRowIcon />, run: () => engine.tableAction('header') },
    { label: 'Copy', icon: <CopyIcon />, run: onCopy },
    { label: 'CSV', icon: <SaveIcon />, run: () => onSave('csv') },
    { label: 'Markdown', icon: <SaveIcon />, run: () => onSave('md') },
  ];
  const describe = ['Type in the cell', 'Type in the cell below', 'Type in the cell to the right', 'Add a row above',
    'Add a row below', 'Add a column to the left', 'Add a column to the right', 'Delete this row',
    'Delete this column', 'Header row on or off', 'Copy the table', 'Save as CSV', 'Save as Markdown'];
  return (
    <motion.div
      className="table-bar glass"
      role="toolbar"
      aria-label={`Table, ${t.rows} by ${t.cols}; row ${t.row + 1}, column ${t.col + 1}`}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 6, transition: { duration: 0.13 } }}
      transition={SPRING}
    >
      {actions.map((a, i) => (
        <button
          key={i}
          type="button"
          className={t.header && i === 9 ? 'action action--on' : 'action'}
          aria-label={describe[i]}
          // Pressing a button must not take the keyboard away from the cell.
          onPointerDown={(e) => e.preventDefault()}
          onClick={a.run}
        >
          {a.icon}
          <span>{a.label}</span>
        </button>
      ))}
    </motion.div>
  );
}

export function SelectionBar({ engine, selection }: { engine: Engine; selection: SelectionInfo }) {
  const actions = selection.locked
    ? [{ label: 'Unlock', icon: <UnlockIcon />, run: () => engine.setSelectionLocked(false) }]
    : [
        { label: 'Duplicate', icon: <DuplicateIcon />, run: () => engine.duplicateSelection() },
        { label: 'Front', icon: <FrontIcon />, run: () => engine.bringToFront() },
        { label: 'Back', icon: <BackIcon />, run: () => engine.sendToBack() },
        { label: 'Lock', icon: <LockIcon />, run: () => engine.setSelectionLocked(true) },
        { label: 'Delete', icon: <TrashIcon />, run: () => engine.deleteSelection() },
      ];

  return (
    <motion.div
      className="selection-bar glass"
      role="toolbar"
      aria-label={`${selection.count} selected`}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.13 } }}
      transition={SPRING}
    >
      {actions.map((a) => (
        <motion.button
          key={a.label}
          type="button"
          className="action"
          whileTap={{ scale: 0.92 }}
          transition={SPRING}
          onClick={a.run}
        >
          {a.icon}
          <span>{a.label}</span>
        </motion.button>
      ))}
    </motion.div>
  );
}
