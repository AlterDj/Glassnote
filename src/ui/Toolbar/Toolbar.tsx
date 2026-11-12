import { motion } from 'motion/react';
import { useContext, type ReactNode } from 'react';
import type { Engine, SelectionInfo } from '../../engine/engine';
import { PENS, resolveColor } from '../../engine/pens';
import { SPRING } from '../controls/controls';
import {
  AddKindIcon,
  BackIcon,
  DuplicateIcon,
  EraserIcon,
  FrontIcon,
  HighlighterIcon,
  LaserIcon,
  LassoIcon,
  LockIcon,
  PenIcon,
  TrashIcon,
  UnlockIcon,
} from '../icons';
import type { SheetId } from '../sheets/Sheets';
import { useTools, type ActiveTool } from '../state/tools';
import { SurfaceDark } from '../surface';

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
