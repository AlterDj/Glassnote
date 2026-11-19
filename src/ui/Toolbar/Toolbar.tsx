import { AnimatePresence, motion } from 'motion/react';
import { useContext, useEffect, useState, type ReactNode } from 'react';
import type { Engine, SelectionInfo } from '../../engine/engine';
import { PENS, resolveColor } from '../../engine/pens';
import { SPRING } from '../controls/controls';
import {
  AddKindIcon,
  BackIcon,
  CheckIcon,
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
  MoreIcon,
  NextCellIcon,
  PenIcon,
  RenameIcon,
  RowAddIcon,
  RowDeleteIcon,
  SaveIcon,
  TrashIcon,
  UnlockIcon,
  ZoomBoxIcon,
} from '../icons';
import type { SheetId } from '../sheets/Sheets';
import { useTools, type ActiveTool } from '../state/tools';
import { useSettings } from '../state/settings';
import { penOnlyFor } from '../../engine/input/pen';
import { SurfaceDark } from '../surface';
import { TABLE_FILLS } from '../../engine/table/fill';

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
  zoomBox,
}: {
  sheet: SheetId | null;
  onSheet(sheet: SheetId | null): void;
  selection: SelectionInfo | null;
  /** On pages: the zoom writing box, open or not. */
  zoomBox?: { open: boolean; toggle(): void };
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

      {zoomBox && (
        <ToolButton
          label={zoomBox.open ? 'Close the zoom writing box' : 'Zoom writing box'}
          active={zoomBox.open}
          onPress={zoomBox.toggle}
        >
          <ZoomBoxIcon />
        </ToolButton>
      )}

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
type TablePop = 'rows' | 'cols' | 'style' | 'more' | null;

/**
 * The table's own bar, in place of the selection bar while one table is selected. Six
 * buttons; rows, columns, style and the rest open a small menu above it. While a cell is
 * being typed in, it is a slim row for moving between cells instead.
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
  const [pop, setPop] = useState<TablePop>(null);
  const dark = useContext(SurfaceDark);
  const t = selection.table;
  // The menu closes when the page is touched.
  useEffect(() => {
    if (!pop) return;
    const close = () => setPop(null);
    engine.host.addEventListener('pointerdown', close);
    return () => engine.host.removeEventListener('pointerdown', close);
  }, [pop, engine]);
  if (!t) return null;

  // Pressing a button must not take the keyboard away from the cell.
  const keep = (e: React.PointerEvent) => e.preventDefault();
  const toggle = (p: TablePop) => setPop((now) => (now === p ? null : p));
  const run = (fn: () => void) => () => {
    fn();
    setPop(null);
  };

  if (selection.locked) {
    return (
      <motion.div className="table-bar glass" role="toolbar" aria-label="Locked table" {...BAR_MOTION}>
        <BarButton label="Unlock" icon={<UnlockIcon />} onClick={() => engine.setSelectionLocked(false)} />
      </motion.div>
    );
  }

  if (t.typing) {
    return (
      <motion.div
        className="table-bar table-bar--typing glass"
        role="toolbar"
        aria-label={`Typing in row ${t.row + 1}, column ${t.col + 1}`}
        {...BAR_MOTION}
      >
        <BarButton label="Below" icon={<NextCellIcon down />} onPointerDown={keep} onClick={() => engine.nextCell(1, 0)} />
        <BarButton label="Next" icon={<NextCellIcon />} onPointerDown={keep} onClick={() => engine.nextCell(0, 1)} />
        <BarButton label="Done" icon={<CheckIcon />} onClick={() => engine.stopEditing()} />
      </motion.div>
    );
  }

  return (
    <motion.div
      className="table-bar glass"
      role="toolbar"
      aria-label={`Table, ${t.rows} by ${t.cols}; row ${t.row + 1}, column ${t.col + 1}`}
      {...BAR_MOTION}
    >
      <AnimatePresence>
        {pop && (
          <motion.div
            key={pop}
            className="table-pop glass"
            role="menu"
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, transition: { duration: 0.1 } }}
            transition={SPRING}
          >
            {pop === 'rows' && (
              <>
                <PopItem icon={<RowAddIcon />} label="Add row above" onClick={run(() => engine.tableAction('row-above'))} />
                <PopItem icon={<RowAddIcon below />} label="Add row below" onClick={run(() => engine.tableAction('row-below'))} />
                <PopItem icon={<RowDeleteIcon />} label="Delete this row" danger disabled={t.rows < 2} onClick={run(() => engine.tableAction('delete-row'))} />
              </>
            )}
            {pop === 'cols' && (
              <>
                <PopItem icon={<ColAddIcon />} label="Add column left" onClick={run(() => engine.tableAction('col-left'))} />
                <PopItem icon={<ColAddIcon right />} label="Add column right" onClick={run(() => engine.tableAction('col-right'))} />
                <PopItem icon={<RowDeleteIcon col />} label="Delete this column" danger disabled={t.cols < 2} onClick={run(() => engine.tableAction('delete-col'))} />
              </>
            )}
            {pop === 'style' && (
              <>
                <PopItem
                  icon={<HeaderRowIcon />}
                  label="Header row"
                  checked={t.header}
                  onClick={() => engine.tableAction('header')}
                />
                <div className="table-pop__label">Background</div>
                <div className="swatches table-pop__swatches" role="radiogroup" aria-label="Table background">
                  {TABLE_FILLS.map((f) => (
                    <button
                      key={f.fill}
                      type="button"
                      role="radio"
                      className={`swatch swatch--fill${f.fill === 'none' ? ' swatch--none' : ''}`}
                      aria-checked={t.fill === f.fill}
                      aria-label={`${f.label} background`}
                      title={f.label}
                      style={f.fill === 'none' ? undefined : { background: dark ? f.dark : f.light }}
                      onClick={() => engine.setTableFill(f.fill)}
                    />
                  ))}
                </div>
              </>
            )}
            {pop === 'more' && (
              <>
                <PopItem icon={<CopyIcon />} label="Copy table" onClick={run(onCopy)} />
                <PopItem icon={<SaveIcon />} label="Save as CSV" onClick={run(() => onSave('csv'))} />
                <PopItem icon={<SaveIcon />} label="Save as Markdown" onClick={run(() => onSave('md'))} />
                <PopItem icon={<DuplicateIcon />} label="Duplicate" onClick={run(() => engine.duplicateSelection())} />
                <PopItem icon={<LockIcon />} label="Lock" onClick={run(() => engine.setSelectionLocked(true))} />
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <BarButton label="Type" icon={<RenameIcon />} onPointerDown={keep} onClick={() => engine.nextCell(0, 0)} />
      <BarButton label="Rows" icon={<RowAddIcon below />} open={pop === 'rows'} onClick={() => toggle('rows')} />
      <BarButton label="Columns" icon={<ColAddIcon right />} open={pop === 'cols'} onClick={() => toggle('cols')} />
      <BarButton label="Style" icon={<HeaderRowIcon />} open={pop === 'style'} onClick={() => toggle('style')} />
      <BarButton label="Delete" icon={<TrashIcon />} onClick={() => engine.deleteSelection()} />
      <BarButton label="More" icon={<MoreIcon />} open={pop === 'more'} onClick={() => toggle('more')} />
    </motion.div>
  );
}

const BAR_MOTION = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 6, transition: { duration: 0.13 } },
  transition: SPRING,
} as const;

function BarButton({
  label,
  icon,
  open,
  onClick,
  onPointerDown,
}: {
  label: string;
  icon: ReactNode;
  /** It opens a menu, and the menu is showing. */
  open?: boolean;
  onClick(): void;
  onPointerDown?(e: React.PointerEvent): void;
}) {
  return (
    <button
      type="button"
      className={open ? 'action action--on' : 'action'}
      aria-expanded={open === undefined ? undefined : open}
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function PopItem({
  icon,
  label,
  onClick,
  danger,
  disabled,
  checked,
}: {
  icon: ReactNode;
  label: string;
  onClick(): void;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
}) {
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
      aria-checked={checked}
      className={danger ? 'table-pop__item table-pop__item--danger' : 'table-pop__item'}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
      {checked !== undefined && <span className="table-pop__check" data-on={checked} aria-hidden="true" />}
    </button>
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
