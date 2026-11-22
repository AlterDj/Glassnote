import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Engine } from '../../engine/engine';
import { renderPageThumb } from '../../engine/render/thumbnail';
import { SPRING } from '../controls/controls';
import { PagesIcon } from '../icons';
import { useSettings } from '../state/settings';

/** A frame's picture: what is in it, cut at its edge. */
function FrameThumb({
  engine,
  id,
  rect,
  version,
}: {
  engine: Engine;
  id: string;
  rect: { minX: number; minY: number; maxX: number; maxY: number };
  version: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const w = 88;
  const h = Math.max(24, Math.min(140, Math.round((w * (rect.maxY - rect.minY)) / Math.max(1, rect.maxX - rect.minX))));
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const raf = requestAnimationFrame(() => {
      const zoom = w / Math.max(1, rect.maxX - rect.minX);
      const page = { minX: rect.minX, minY: rect.minY, maxX: rect.maxX, maxY: rect.minY + h / zoom };
      const canvas = renderPageThumb(engine.frameElements(id), engine.snapshot().paper, page, engine.loadedImage, w, h);
      canvas.className = 'page-strip__canvas';
      host.replaceChildren(canvas);
    });
    return () => cancelAnimationFrame(raf);
  }, [engine, id, rect.minX, rect.minY, rect.maxX, rect.maxY, version, h]);
  return <div ref={ref} className="page-strip__picture" style={{ aspectRatio: `${w} / ${h}` }} />;
}

/**
 * On canvas notes with frames, on roomy screens: the frames in a slim list down the
 * right edge, like the pages panel. Tap one to fly there; double-tap its name to rename
 * it; the arrows move the one picked up or down the list.
 */
export function FramePanel({
  engine,
  onRename,
}: {
  engine: Engine;
  onRename(frame: { id: string; name: string }): void;
}) {
  const open = useSettings((s) => s.pagePanel ?? true);
  const set = useSettings((s) => s.set);
  const state = useSyncExternalStore(engine.subscribe, engine.getState);
  const [version, setVersion] = useState(0);
  useEffect(() => engine.onPersist(() => setVersion((v) => v + 1)), [engine]);
  const frames = engine.frames();
  const current = state.selection?.frame?.id ?? null;

  return (
    <AnimatePresence initial={false} mode="wait">
      {open ? (
        <motion.nav
          key="panel"
          className="page-panel frame-panel glass"
          aria-label="Frames"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 12, transition: { duration: 0.14 } }}
          transition={SPRING}
        >
          <button
            type="button"
            className="icon-button page-panel__fold"
            aria-label="Hide the frames"
            data-tip="Hide the frames"
            onClick={() => set({ pagePanel: false })}
          >
            <PagesIcon />
          </button>
          <ol className="page-panel__list">
            {frames.map((f, i) => (
              <li key={f.id} data-current={f.id === current}>
                <button
                  type="button"
                  className="page-panel__thumb"
                  aria-label={`Go to ${f.name}`}
                  onClick={() => engine.goToFrame(f.id)}
                >
                  <FrameThumb engine={engine} id={f.id} rect={f.rect} version={version} />
                </button>
                <span
                  className="page-panel__number"
                  title="Double-click to rename"
                  onDoubleClick={() => onRename({ id: f.id, name: f.name })}
                >
                  {f.name}
                </span>
                {f.id === current && frames.length > 1 && (
                  <span className="frame-panel__order">
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Move up the list"
                      data-tip="Up the list"
                      disabled={i === 0}
                      onClick={() => engine.moveFrame(f.id, -1)}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Move down the list"
                      data-tip="Down the list"
                      disabled={i === frames.length - 1}
                      onClick={() => engine.moveFrame(f.id, 1)}
                    >
                      ▼
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        </motion.nav>
      ) : (
        <motion.button
          key="tab"
          type="button"
          className="page-panel-tab glass"
          aria-label="Show the frames"
          data-tip="Show the frames"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => set({ pagePanel: true })}
        >
          <PagesIcon />
        </motion.button>
      )}
    </AnimatePresence>
  );
}

/** Renaming a frame. */
export function FrameNameEditor({
  engine,
  frame,
  onClose,
}: {
  engine: Engine;
  frame: { id: string; name: string };
  onClose(): void;
}) {
  const [name, setName] = useState(frame.name);
  return (
    <motion.form
      className="sheet sheet--top glass header-editor"
      role="dialog"
      aria-label="Rename frame"
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.13 } }}
      transition={SPRING}
      onSubmit={(e) => {
        e.preventDefault();
        engine.renameFrame(frame.id, name);
        onClose();
      }}
    >
      <label className="header-editor__field">
        <span>Frame name</span>
        <input
          value={name}
          maxLength={60}
          autoFocus
          onFocus={(e) => e.target.select()}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="header-editor__foot">
        <span />
        <button type="button" className="soft-button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="solid-button">
          Done
        </button>
      </div>
    </motion.form>
  );
}
