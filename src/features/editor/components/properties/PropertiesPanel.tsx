import { motion } from 'motion/react';
import { type ReactNode } from 'react';
import type { Engine, SelectionInfo } from '@/engine/engine';
import { PENS } from '@/engine/pens';
import { SPRING } from '@/components/ui/motion';
import { BackChevronIcon, CloseIcon } from '@/components/ui/icons';
import { useTools } from '../../tools';
import { ADD_LABELS, KIND_NAMES } from './options';
import { PenProps, HighlighterProps, EraserProps } from './ToolProps';
import { AddProps } from './AddProps';
import { SelectionProps } from './SelectionProps';

/**
 * What the panel is about: the selection when there is one, else the tool in hand.
 * Null when there is nothing to set (the Hand, or Select with nothing picked).
 */
export function panelTitle(selection: SelectionInfo | null): string | null {
  if (selection) {
    if (selection.count === 1) return KIND_NAMES[selection.style.types[0]] ?? 'Selected';
    return `${selection.count} selected`;
  }
  const t = useTools.getState();
  switch (t.active) {
    case 'pen':
      return PENS[t.pen].label;
    case 'highlighter':
      return 'Highlighter';
    case 'eraser':
      return 'Eraser';
    case 'laser':
      return 'Laser pointer';
    case 'frame':
      return 'Frame';
    case 'add':
      return ADD_LABELS[t.addKind];
    default:
      return null;
  }
}

/**
 * The properties panel, in the order Excalidraw uses: the settings of the tool in hand,
 * or of what is selected, as small labelled rows of icons. On roomy screens it stays
 * out (and can be folded away); on phones it opens on demand.
 */
export function PropertiesPanel({
  engine,
  selection,
  title,
  roomy,
  onClose,
  onExport,
}: {
  engine: Engine;
  selection: SelectionInfo | null;
  title: string;
  /** Open the export sheet (for a frame). */
  onExport?: () => void;
  /** A roomy screen: the panel is folded rather than closed. */
  roomy: boolean;
  onClose(): void;
}) {
  const t = useTools();
  let body: ReactNode;
  if (selection) body = <SelectionProps engine={engine} selection={selection} onExport={onExport} />;
  else if (t.active === 'pen') body = <PenProps engine={engine} />;
  else if (t.active === 'highlighter') body = <HighlighterProps engine={engine} />;
  else if (t.active === 'eraser') body = <EraserProps />;
  else if (t.active === 'add') body = <AddProps />;
  else if (t.active === 'laser')
    body = <p className="props__note">Points without writing: the trail fades and is never saved.</p>;
  else if (t.active === 'frame')
    body = (
      <p className="props__note">
        Drag out a frame. What lies in it moves with it, is cut at its edge, and can be exported on its own.
      </p>
    );

  return (
    <motion.aside
      className="props glass"
      aria-label={`${title} options`}
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -10, transition: { duration: 0.13 } }}
      transition={SPRING}
    >
      <header className="props__head">
        <span className="props__title">{title}</span>
        <button
          type="button"
          className="icon-button props__close"
          aria-label={roomy ? 'Fold the panel away' : 'Close the panel'}
          data-tip={roomy ? 'Fold away' : 'Close'}
          onClick={onClose}
        >
          {roomy ? <BackChevronIcon /> : <CloseIcon />}
        </button>
      </header>
      {body}
    </motion.aside>
  );
}
