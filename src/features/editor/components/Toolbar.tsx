import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Engine } from '@/engine/engine';
import { PENS } from '@/engine/pens';
import { SPRING } from '@/components/ui/motion';
import {
  AddKindIcon,
  EraserIcon,
  HighlighterIcon,
  ImageIcon,
  LaserIcon,
  LassoIcon,
  LockIcon,
  MoreIcon,
  PanIcon,
  PdfIcon,
  PenIcon,
  RulerIcon,
  TableIcon,
  UnlockIcon,
  ZoomBoxIcon,
} from '@/components/ui/icons';
import { isShapeKind, SHAPE_KINDS, useTools, type ActiveTool, type AddKind, type ToolsState } from '../tools';
import { FrameIcon } from './properties/styleIcons';
import { PopItem } from './TableBar';
import { HandButton, ToolButton } from './ToolButtons';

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
              <MoreTools
                engine={engine}
                t={t}
                ruler={ruler}
                frames={frames}
                compact={compact}
                zoomBox={zoomBox}
                adding={adding}
                pick={pick}
                run={run}
                onPickImage={onPickImage}
                onPickPdf={onPickPdf}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/** The Toolbar's "more" menu: tables, frames, pictures, PDF pages, the laser, the ruler and the rest. */
function MoreTools({
  engine,
  t,
  ruler,
  frames,
  compact,
  zoomBox,
  adding,
  pick,
  run,
  onPickImage,
  onPickPdf,
}: {
  engine: Engine;
  t: ToolsState;
  ruler: boolean;
  frames?: boolean;
  compact: boolean;
  zoomBox?: { open: boolean; toggle(): void };
  adding(kind: AddKind): boolean;
  pick(tool: ActiveTool, kind?: AddKind): void;
  run(fn: () => void): () => void;
  onPickImage(): void;
  onPickPdf(): void;
}) {
  const { active } = t;
  return (
    <>
      <PopItem icon={<TableIcon />} label="Table" current={adding('table')} onClick={() => pick('add', 'table')} />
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
        <PopItem icon={<ZoomBoxIcon />} label="Zoom writing box" checked={zoomBox.open} onClick={run(zoomBox.toggle)} />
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
  );
}
