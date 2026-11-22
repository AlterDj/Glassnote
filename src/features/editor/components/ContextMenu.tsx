import { motion } from 'motion/react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Engine, SelectionInfo } from '@/engine/engine';
import { MOD } from '@/engine/input/shortcuts';
import { SPRING } from '@/components/ui/motion';
import {
  BackIcon,
  BackwardIcon,
  CopyIcon,
  DuplicateIcon,
  ForwardIcon,
  FrontIcon,
  ImageIcon,
  LockIcon,
  PagesIcon,
  PaperIcon,
  PasteIcon,
  RenameIcon,
  ShareIcon,
  TrashIcon,
  UnlockIcon,
} from '@/components/ui/icons';
import { FlipIcon, GroupIcon, StyleIcon, UngroupIcon } from '@/features/editor/components/properties/styleIcons';

/** A scissors: cut. */
const CutIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="6.5" cy="17" r="2.7" />
    <circle cx="17.5" cy="17" r="2.7" />
    <path d="M8.6 15.2 18 4M15.4 15.2 6 4" />
  </svg>
);

/** A dashed box round everything: select all. */
const SelectAllIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="4" y="4" width="16" height="16" rx="2.5" strokeDasharray="3 2.6" />
    <path d="M8.5 12.5 11 15l4.5-5.5" />
  </svg>
);

export interface MenuAt {
  x: number;
  y: number;
  onObject: boolean;
}

/**
 * The context menu: a right click, or holding still on the page. For the selection:
 * cut, copy, paste, duplicate, layers, lock and delete; for the paper: paste, select
 * all, fit and paper. Each item names its keyboard shortcut.
 */
export function ContextMenu({
  engine,
  at,
  selection,
  pages,
  onCopy,
  onPaste,
  onCopyPicture,
  onPaper,
  onExport,
  onRename,
  onClose,
}: {
  engine: Engine;
  at: MenuAt;
  selection: SelectionInfo | null;
  pages: boolean;
  onCopy(cut: boolean): void;
  onPaste(): void;
  onCopyPicture(): void;
  onPaper(): void;
  onExport(): void;
  onRename(frame: { id: string; name: string }): void;
  onClose(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const host = engine.host.getBoundingClientRect();
  const [place, setPlace] = useState({ left: host.left + at.x, top: host.top + at.y });
  // Kept on screen: it opens up or to the left when there is no room below or right.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = host.left + at.x;
    const y = host.top + at.y;
    setPlace({
      left: Math.max(8, x + r.width > innerWidth - 8 ? x - r.width : x),
      top: Math.max(8, y + r.height > innerHeight - 8 ? Math.max(8, y - r.height) : y),
    });
  }, [at.x, at.y]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };
  const object = at.onObject && !!selection;
  const locked = selection?.locked ?? false;

  return (
    <motion.div
      ref={ref}
      className="context-menu glass"
      role="menu"
      aria-label={object ? 'Selection' : 'Page'}
      style={place}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.1 } }}
      transition={SPRING}
      onContextMenu={(e) => e.preventDefault()}
    >
      {object && selection?.frame && !locked && (
        <>
          <Item icon={<RenameIcon />} label="Rename frame" onClick={run(() => onRename(selection.frame!))} />
          <Item icon={<ShareIcon />} label="Export frame" onClick={run(onExport)} />
          <Item
            icon={<UngroupIcon />}
            label="Remove frame, keep contents"
            onClick={run(() => engine.removeFramesKeepContents())}
          />
          <Rule />
        </>
      )}
      {object ? (
        <>
          {!locked && <Item icon={<CutIcon />} label="Cut" keys={`${MOD} X`} onClick={run(() => onCopy(true))} />}
          <Item icon={<CopyIcon />} label="Copy" keys={`${MOD} C`} onClick={run(() => onCopy(false))} />
          <Item icon={<PasteIcon />} label="Paste" keys={`${MOD} V`} onClick={run(onPaste)} />
          {!locked && (
            <>
              <Item
                icon={<DuplicateIcon />}
                label="Duplicate"
                keys={`${MOD} D`}
                onClick={run(() => engine.duplicateSelection())}
              />
              <Rule />
              <Item
                icon={<ForwardIcon />}
                label="Forward one"
                keys={`${MOD} ]`}
                onClick={run(() => engine.bringForward())}
              />
              <Item
                icon={<BackwardIcon />}
                label="Back one"
                keys={`${MOD} [`}
                onClick={run(() => engine.sendBackward())}
              />
              <Item
                icon={<FrontIcon />}
                label="To the front"
                keys={`${MOD} Shift ]`}
                onClick={run(() => engine.bringToFront())}
              />
              <Item
                icon={<BackIcon />}
                label="To the back"
                keys={`${MOD} Shift [`}
                onClick={run(() => engine.sendToBack())}
              />
            </>
          )}
          {!locked && selection && selection.units > 1 && (
            <Item icon={<GroupIcon />} label="Group" keys={`${MOD} G`} onClick={run(() => engine.groupSelection())} />
          )}
          {!locked && selection?.grouped && (
            <Item
              icon={<UngroupIcon />}
              label="Ungroup"
              keys={`${MOD} Shift G`}
              onClick={run(() => engine.ungroupSelection())}
            />
          )}
          {!locked && (
            <>
              <Item
                icon={<FlipIcon axis="x" />}
                label="Flip across"
                keys="Shift H"
                onClick={run(() => engine.flipSelection('x'))}
              />
              <Item
                icon={<FlipIcon axis="y" />}
                label="Flip down"
                keys="Shift V"
                onClick={run(() => engine.flipSelection('y'))}
              />
            </>
          )}
          <Rule />
          <Item icon={<StyleIcon />} label="Copy style" keys={`${MOD} Alt C`} onClick={run(() => engine.copyStyle())} />
          {!locked && engine.hasCopiedStyle() && (
            <Item
              icon={<StyleIcon />}
              label="Paste style"
              keys={`${MOD} Alt V`}
              onClick={run(() => engine.pasteStyle())}
            />
          )}
          <Item icon={<ImageIcon />} label="Copy as picture" onClick={run(onCopyPicture)} />
          <Item
            icon={locked ? <UnlockIcon /> : <LockIcon />}
            label={locked ? 'Unlock' : 'Lock'}
            keys={`${MOD} Shift L`}
            onClick={run(() => engine.toggleLock())}
          />
          {!locked && (
            <Item
              icon={<TrashIcon />}
              label="Delete"
              keys="Delete"
              danger
              onClick={run(() => engine.deleteSelection())}
            />
          )}
        </>
      ) : (
        <>
          <Item icon={<PasteIcon />} label="Paste" keys={`${MOD} V`} onClick={run(onPaste)} />
          <Item icon={<SelectAllIcon />} label="Select all" keys={`${MOD} A`} onClick={run(() => engine.selectAll())} />
          <Rule />
          <Item
            icon={<PagesIcon />}
            label={pages ? 'Fit the page' : 'Fit everything'}
            keys="Shift 1"
            onClick={run(() => engine.fitContent())}
          />
          <Item
            icon={<PaperIcon />}
            label={pages ? 'Background and pages' : 'Background and paper'}
            onClick={run(onPaper)}
          />
        </>
      )}
    </motion.div>
  );
}

function Item({
  icon,
  label,
  keys,
  danger,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  keys?: string;
  danger?: boolean;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className={danger ? 'context-menu__item context-menu__item--danger' : 'context-menu__item'}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
      {keys && <kbd>{keys}</kbd>}
    </button>
  );
}

const Rule = () => <span className="context-menu__rule" />;
