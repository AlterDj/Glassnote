import { AnimatePresence, motion } from 'motion/react';
import { useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Engine, SelectionInfo } from '@/engine/engine';
import { PENS } from '@/engine/pens';
import { SPRING } from '@/components/ui/motion';
import {
  AddKindIcon,
  CaretIcon,
  CheckIcon,
  ColAddIcon,
  CopyIcon,
  DuplicateIcon,
  EraserIcon,
  HandDrawIcon,
  HandMoveIcon,
  HeaderRowIcon,
  HighlighterIcon,
  ImageIcon,
  LaserIcon,
  LassoIcon,
  LockIcon,
  MoreIcon,
  NextCellIcon,
  PanIcon,
  PdfIcon,
  PenIcon,
  RenameIcon,
  RowAddIcon,
  RowDeleteIcon,
  RulerIcon,
  SaveIcon,
  TableIcon,
  TrashIcon,
  UnlockIcon,
  ZoomBoxIcon,
} from '@/components/ui/icons';
import { isShapeKind, SHAPE_KINDS, useTools, type ActiveTool, type AddKind } from '@/features/editor/tools';
import { useSettings } from '@/features/settings/settings';
import { penOnlyFor } from '@/engine/input/pen';
import { SurfaceDark } from '@/components/ui/surface';
import { TABLE_FILLS } from '@/engine/table/fill';
import { MARK_KEYS } from '@/engine/richText';
import { FrameIcon } from '@/features/editor/components/properties/styleIcons';
import { MarkIcon, MARK_NAMES } from '@/features/editor/components/properties/FormatBar';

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
  const label = pan ? 'Fingers move the page; tap so they draw too' : 'Fingers draw; tap so only the pen draws';
  return (
    <motion.button
      type="button"
      className="tool"
      aria-label={label}
      data-tip={label}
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
  caret,
  shortcut,
  onPress,
  children,
}: {
  label: string;
  active: boolean;
  expanded?: boolean;
  /** It also opens a small menu of choices. */
  caret?: boolean;
  /** Its key, shown small in the corner where there is a keyboard. */
  shortcut?: string;
  onPress(): void;
  children: ReactNode;
}) {
  return (
    <motion.button
      type="button"
      className="tool"
      aria-label={label}
      aria-keyshortcuts={shortcut}
      data-tip={label}
      data-key={shortcut}
      aria-pressed={active}
      aria-expanded={expanded}
      whileTap={{ scale: 0.9 }}
      transition={SPRING}
      onClick={onPress}
    >
      {active && <motion.span className="tool__capsule" layoutId="tool-capsule" transition={SPRING} />}
      <span className="tool__icon">{children}</span>
      {shortcut && <span className="tool__key">{shortcut}</span>}
      {caret && (
        <span className="tool__caret">
          <CaretIcon />
        </span>
      )}
    </motion.button>
  );
}

type Fly = 'shapes' | 'more' | null;

/** The key for each shape (the triangle has none). */
const SHAPE_KEYS: Record<string, string | undefined> = { rect: 'R', diamond: 'D', ellipse: 'O', arrow: 'A', line: 'L' };

const SHAPE_NAMES: Record<string, string> = {
  rect: 'Rectangle',
  diamond: 'Diamond',
  ellipse: 'Ellipse',
  triangle: 'Triangle',
  line: 'Line',
  arrow: 'Arrow',
};

/**
 * The tools, along the top in the middle as in Excalidraw: Hand, Select, the pens, the
 * eraser, shapes, text and sticky notes, and More for the rest. Pressing the tool in
 * hand again shows or hides its options.
 */
export function Toolbar({
  engine,
  compact,
  onToolAgain,
  onPickImage,
  onPickPdf,
  zoomBox,
  frames,
}: {
  engine: Engine;
  /** A narrow screen: the lock moves into More. */
  compact: boolean;
  /** The tool in hand was pressed again: show or hide its options. */
  onToolAgain(): void;
  onPickImage(): void;
  onPickPdf(): void;
  /** On pages: the zoom writing box, open or not. */
  zoomBox?: { open: boolean; toggle(): void };
  /** Canvas notes can have frames. */
  frames?: boolean;
}) {
  const t = useTools();
  const { active } = t;
  const [fly, setFly] = useState<Fly>(null);
  const ruler = useSyncExternalStore(engine.subscribe, () => engine.getState().ruler);

  // A menu closes when the page is touched, or with Escape.
  useEffect(() => {
    if (!fly) return;
    const close = () => setFly(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    engine.host.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      engine.host.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [fly, engine]);

  const pick = (tool: ActiveTool, kind?: AddKind) => {
    setFly(null);
    const same = active === tool && (kind === undefined || t.addKind === kind);
    if (same) return onToolAgain();
    t.setActive(tool);
    if (kind) t.setAddKind(kind);
  };
  const adding = (kind: AddKind) => active === 'add' && t.addKind === kind;
  const shapeOn = active === 'add' && isShapeKind(t.addKind);
  const lastShape = t.lastShape ?? 'rect';
  const toggleFly = (f: Exclude<Fly, null>) => setFly((now) => (now === f ? null : f));
  const run = (fn: () => void) => () => {
    setFly(null);
    fn();
  };

  return (
    <motion.div
      className="toolbar glass"
      role="toolbar"
      aria-label="Tools"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING}
    >
      {!compact && (
        <>
          <ToolButton
            label={t.lockTool ? 'The tool stays in hand after placing' : 'Keep the tool in hand after placing'}
            active={false}
            shortcut="Q"
            onPress={() => t.setLockTool(!t.lockTool)}
          >
            <span className="tool__lock" data-on={t.lockTool}>
              {t.lockTool ? <LockIcon /> : <UnlockIcon />}
            </span>
          </ToolButton>
          <span className="toolbar__rule" />
        </>
      )}
      <ToolButton label="Hand: move the view" shortcut="H" active={active === 'hand'} onPress={() => pick('hand')}>
        <PanIcon />
      </ToolButton>
      <ToolButton label="Select" shortcut="V" active={active === 'lasso'} onPress={() => pick('lasso')}>
        <LassoIcon />
      </ToolButton>
      <ToolButton label={PENS[t.pen].label} shortcut="P" active={active === 'pen'} onPress={() => pick('pen')}>
        <PenIcon kind={t.pen} />
      </ToolButton>
      <ToolButton
        label="Highlighter"
        shortcut="I"
        active={active === 'highlighter'}
        onPress={() => pick('highlighter')}
      >
        <HighlighterIcon />
      </ToolButton>
      <ToolButton label="Eraser" shortcut="E" active={active === 'eraser'} onPress={() => pick('eraser')}>
        <EraserIcon />
      </ToolButton>
      {!compact && <span className="toolbar__rule" />}
      <ToolButton
        label="Shapes"
        active={shapeOn}
        expanded={fly === 'shapes'}
        caret
        shortcut={SHAPE_KEYS[shapeOn ? t.addKind : lastShape]}
        onPress={() => (shapeOn ? toggleFly('shapes') : pick('add', lastShape))}
      >
        <AddKindIcon kind={shapeOn ? t.addKind : lastShape} />
      </ToolButton>
      <ToolButton label="Text" shortcut="T" active={adding('text')} onPress={() => pick('add', 'text')}>
        <AddKindIcon kind="text" />
      </ToolButton>
      <ToolButton label="Sticky note" shortcut="N" active={adding('sticky')} onPress={() => pick('add', 'sticky')}>
        <AddKindIcon kind="sticky" />
      </ToolButton>
      <ToolButton
        label="More tools"
        active={active === 'laser' || active === 'frame' || adding('table')}
        expanded={fly === 'more'}
        onPress={() => toggleFly('more')}
      >
        <MoreIcon />
      </ToolButton>
      <HandButton />

      <AnimatePresence>
        {fly && (
          <motion.div
            key={fly}
            className={`tool-fly tool-fly--${fly} glass`}
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.1 } }}
            transition={SPRING}
          >
            {fly === 'shapes' &&
              SHAPE_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="menuitemradio"
                  className="icon-choice__item"
                  aria-checked={t.addKind === k}
                  aria-label={SHAPE_NAMES[k]}
                  data-tip={SHAPE_NAMES[k]}
                  data-key={SHAPE_KEYS[k]}
                  onClick={run(() => t.setAddKind(k))}
                >
                  <AddKindIcon kind={k} />
                </button>
              ))}
            {fly === 'more' && (
              <>
                <PopItem
                  icon={<TableIcon />}
                  label="Table"
                  current={adding('table')}
                  onClick={() => pick('add', 'table')}
                />
                {frames && (
                  <PopItem
                    icon={<FrameIcon />}
                    label="Frame"
                    keys="F"
                    current={active === 'frame'}
                    onClick={() => pick('frame')}
                  />
                )}
                <PopItem icon={<ImageIcon />} label="Picture" keys="9" onClick={run(onPickImage)} />
                <PopItem icon={<PdfIcon />} label="PDF pages" onClick={run(onPickPdf)} />
                <PopItem
                  icon={<LaserIcon />}
                  label="Laser pointer"
                  keys="K"
                  current={active === 'laser'}
                  onClick={() => pick('laser')}
                />
                <PopItem icon={<RulerIcon />} label="Ruler" checked={ruler} onClick={run(() => engine.toggleRuler())} />
                {zoomBox && (
                  <PopItem
                    icon={<ZoomBoxIcon />}
                    label="Zoom writing box"
                    checked={zoomBox.open}
                    onClick={run(zoomBox.toggle)}
                  />
                )}
                {compact && (
                  <PopItem
                    icon={<LockIcon />}
                    label="Keep the tool after placing"
                    checked={t.lockTool}
                    onClick={() => t.setLockTool(!t.lockTool)}
                  />
                )}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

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
            {pop === 'rows' && (
              <>
                <PopItem
                  icon={<RowAddIcon />}
                  label="Add row above"
                  onClick={run(() => engine.tableAction('row-above'))}
                />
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
                <PopItem
                  icon={<ColAddIcon />}
                  label="Add column left"
                  onClick={run(() => engine.tableAction('col-left'))}
                />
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
