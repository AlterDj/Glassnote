import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { Engine } from '../../engine/engine';
import { renderPageThumb } from '../../engine/render/thumbnail';
import { SPRING } from '../controls/controls';
import { DuplicateIcon, MoreIcon, PlusIcon, RenameIcon, TrashIcon } from '../icons';

const THUMB_W = 132;

/**
 * Class mode's page strip: every page as a small picture. Tap one to go to it; its menu
 * moves it up or down, duplicates or deletes it. Each change is one step to undo.
 */
export function PageStrip({
  engine,
  onClose,
  onHeader,
}: {
  engine: Engine;
  onClose(): void;
  onHeader?(page: number): void;
}) {
  // Pictures are drawn again whenever the note changes.
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    const a = engine.subscribe(bump);
    const b = engine.onPersist(bump);
    return () => {
      a();
      b();
    };
  }, [engine]);
  const rects = engine.pageRects();
  const current = engine.getState().page?.index ?? 0;
  const [menu, setMenu] = useState<number | null>(null);

  const act = (fn: () => void) => {
    fn();
    setMenu(null);
  };

  return (
    <motion.div
      key="pages"
      className="sheet sheet--top glass page-strip"
      role="dialog"
      aria-label="Pages"
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.13 } }}
      transition={SPRING}
    >
      <div className="page-strip__head">
        <p className="sheet__label">
          {rects.length} {rects.length === 1 ? 'page' : 'pages'}
        </p>
        <button type="button" className="soft-button" onClick={() => engine.addPage()}>
          <PlusIcon />
          Add page
        </button>
      </div>
      <ol className="page-strip__grid">
        {rects.map((r, i) => (
          <li key={i} className="page-strip__item" data-current={i === current}>
            <button
              type="button"
              className="page-strip__thumb"
              aria-label={`Go to page ${i + 1}`}
              onClick={() => {
                engine.goToPage(i);
                onClose();
              }}
            >
              <Thumb engine={engine} index={i} aspect={(r.maxY - r.minY) / (r.maxX - r.minX)} version={version} />
            </button>
            <div className="page-strip__foot">
              <span>{i + 1}</span>
              <button
                type="button"
                className="icon-button page-strip__more"
                aria-label={`Page ${i + 1} options`}
                aria-expanded={menu === i}
                onClick={() => setMenu(menu === i ? null : i)}
              >
                <MoreIcon />
              </button>
            </div>
          </li>
        ))}
      </ol>
      {menu !== null && menu < rects.length && (
        <div className="page-strip__actions" role="toolbar" aria-label={`Page ${menu + 1}`}>
          <span className="page-strip__which">Page {menu + 1}</span>
          <button
            type="button"
            className="action"
            disabled={menu === 0}
            onClick={() => act(() => engine.movePage(menu, menu - 1))}
          >
            <span aria-hidden="true" className="page-strip__arrow">
              ↑
            </span>
            <span>Up</span>
          </button>
          <button
            type="button"
            className="action"
            disabled={menu === rects.length - 1}
            onClick={() => act(() => engine.movePage(menu, menu + 1))}
          >
            <span aria-hidden="true" className="page-strip__arrow">
              ↓
            </span>
            <span>Down</span>
          </button>
          <button type="button" className="action" onClick={() => act(() => engine.duplicatePage(menu))}>
            <DuplicateIcon />
            <span>Copy</span>
          </button>
          {onHeader && engine.currentPaper().pages?.header && (
            <button type="button" className="action" onClick={() => act(() => onHeader(menu))}>
              <RenameIcon />
              <span>Header</span>
            </button>
          )}
          <button
            type="button"
            className="action action--danger"
            disabled={rects.length < 2}
            onClick={() => act(() => engine.deletePage(menu))}
          >
            <TrashIcon />
            <span>Delete</span>
          </button>
        </div>
      )}
      <p className="sheet__note">Deleting a page takes its writing with it; undo brings both back.</p>
    </motion.div>
  );
}

export function Thumb({
  engine,
  index,
  aspect,
  version,
  width = THUMB_W,
}: {
  engine: Engine;
  index: number;
  aspect: number;
  version: number;
  width?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const w = width;
  const h = Math.round(THUMB_W * aspect);
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    // Drawn a moment later, so opening the strip never waits for the pictures.
    const id = requestAnimationFrame(() => {
      const snap = engine.snapshot();
      const canvas = renderPageThumb(
        engine.pageElements(index),
        snap.paper,
        engine.pageRects()[index],
        engine.loadedImage,
        w,
        h,
      );
      canvas.className = 'page-strip__canvas';
      host.replaceChildren(canvas);
    });
    return () => cancelAnimationFrame(id);
  }, [engine, index, version, w, h]);
  return <div ref={ref} className="page-strip__picture" style={{ aspectRatio: `${w} / ${h}` }} />;
}
