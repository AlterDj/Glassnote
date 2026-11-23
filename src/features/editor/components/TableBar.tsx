import { AnimatePresence, motion } from 'motion/react';
import { useContext, useEffect, useState, type ReactNode } from 'react';
import type { Engine, SelectionInfo } from '@/engine/engine';
import { SPRING } from '@/components/ui/motion';
import {
  CheckIcon,
  ColAddIcon,
  CopyIcon,
  DuplicateIcon,
  HeaderRowIcon,
  LockIcon,
  MoreIcon,
  NextCellIcon,
  RenameIcon,
  RowAddIcon,
  RowDeleteIcon,
  SaveIcon,
  TrashIcon,
  UnlockIcon,
} from '@/components/ui/icons';
import { SurfaceDark } from '@/components/ui/surface';
import { TABLE_FILLS } from '@/engine/table/fill';
import { MARK_KEYS } from '@/engine/richText';
import { MarkIcon, MARK_NAMES } from './properties/FormatBar';

/**
 * With one table selected: its own buttons, for the cell last tapped. They keep the
 * keyboard up, so ↓ and → move on to the next cell while typing.
 */
export type TablePop = 'rows' | 'cols' | 'style' | 'more' | null;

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
        {MARK_KEYS.map((k) => (
          <BarButton
            key={k}
            label={MARK_NAMES[k]}
            icon={<MarkIcon mark={k} />}
            onPointerDown={keep}
            onClick={() => engine.formatText(k)}
          />
        ))}
        <BarButton
          label="Below"
          icon={<NextCellIcon down />}
          onPointerDown={keep}
          onClick={() => engine.nextCell(1, 0)}
        />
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
            <TablePopItems pop={pop} engine={engine} t={t} dark={dark} run={run} onCopy={onCopy} onSave={onSave} />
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

export const BAR_MOTION = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 6, transition: { duration: 0.13 } },
  transition: SPRING,
} as const;

export function BarButton({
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

export function PopItem({
  icon,
  label,
  onClick,
  danger,
  disabled,
  checked,
  current,
  keys,
}: {
  icon: ReactNode;
  label: string;
  onClick(): void;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  /** The tool this item picks is the one in hand. */
  current?: boolean;
  /** Its keyboard shortcut. */
  keys?: string;
}) {
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
      aria-checked={checked}
      aria-current={current || undefined}
      className={['table-pop__item', danger && 'table-pop__item--danger', current && 'table-pop__item--on']
        .filter(Boolean)
        .join(' ')}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
      {keys && <kbd className="table-pop__key">{keys}</kbd>}
      {checked !== undefined && <span className="table-pop__check" data-on={checked} aria-hidden="true" />}
    </button>
  );
}

/** What each of the table bar's menus holds. */
function TablePopItems({
  pop,
  engine,
  t,
  dark,
  run,
  onCopy,
  onSave,
}: {
  pop: Exclude<TablePop, null>;
  engine: Engine;
  t: NonNullable<SelectionInfo['table']>;
  dark: boolean;
  run(fn: () => void): () => void;
  onCopy(): void;
  onSave(kind: 'csv' | 'md'): void;
}) {
  return (
    <>
      {pop === 'rows' && (
        <>
          <PopItem icon={<RowAddIcon />} label="Add row above" onClick={run(() => engine.tableAction('row-above'))} />
          <PopItem
            icon={<RowAddIcon below />}
            label="Add row below"
            onClick={run(() => engine.tableAction('row-below'))}
          />
          <PopItem
            icon={<RowDeleteIcon />}
            label="Delete this row"
            danger
            disabled={t.rows < 2}
            onClick={run(() => engine.tableAction('delete-row'))}
          />
        </>
      )}
      {pop === 'cols' && (
        <>
          <PopItem icon={<ColAddIcon />} label="Add column left" onClick={run(() => engine.tableAction('col-left'))} />
          <PopItem
            icon={<ColAddIcon right />}
            label="Add column right"
            onClick={run(() => engine.tableAction('col-right'))}
          />
          <PopItem
            icon={<RowDeleteIcon col />}
            label="Delete this column"
            danger
            disabled={t.cols < 2}
            onClick={run(() => engine.tableAction('delete-col'))}
          />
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
    </>
  );
}
