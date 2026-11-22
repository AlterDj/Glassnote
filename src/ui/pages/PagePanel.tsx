import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Engine } from '../../engine/engine';
import { SPRING } from '@/components/ui/motion';
import { PagesIcon, PlusIcon } from '@/components/ui/icons';
import { useSettings } from '@/features/settings/settings';
import { Thumb } from './PageStrip';

/**
 * On tablets and computers: a slim strip of page thumbnails down the right edge (the left
 * for a left hand), across from the properties panel. Tap one to go there; fold it away
 * when not wanted. It fades back while writing. Phones use the page strip instead.
 */
export function PagePanel({ engine }: { engine: Engine }) {
  const open = useSettings((s) => s.pagePanel ?? true);
  const set = useSettings((s) => s.set);
  const state = useSyncExternalStore(engine.subscribe, engine.getState);
  const [version, setVersion] = useState(0);
  useEffect(() => engine.onPersist(() => setVersion((v) => v + 1)), [engine]);
  const rects = engine.pageRects();
  const current = state.page?.index ?? 0;

  return (
    <AnimatePresence initial={false} mode="wait">
      {open ? (
        <motion.nav
          key="panel"
          className="page-panel glass"
          aria-label="Pages"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 12, transition: { duration: 0.14 } }}
          transition={SPRING}
        >
          <button
            type="button"
            className="icon-button page-panel__fold"
            aria-label="Hide the pages"
            data-tip="Hide the pages"
            onClick={() => set({ pagePanel: false })}
          >
            <PagesIcon />
          </button>
          <ol className="page-panel__list">
            {rects.map((r, i) => (
              <li key={i} data-current={i === current}>
                <button
                  type="button"
                  className="page-panel__thumb"
                  aria-label={`Go to page ${i + 1}`}
                  onClick={() => engine.goToPage(i)}
                >
                  <Thumb
                    engine={engine}
                    index={i}
                    aspect={(r.maxY - r.minY) / (r.maxX - r.minX)}
                    version={version}
                    width={88}
                  />
                </button>
                <span className="page-panel__number">{i + 1}</span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="icon-button page-panel__add"
            aria-label="Add a page"
            data-tip="Add a page"
            onClick={() => engine.addPage()}
          >
            <PlusIcon />
          </button>
        </motion.nav>
      ) : (
        <motion.button
          key="tab"
          type="button"
          className="page-panel-tab glass"
          aria-label="Show the pages"
          data-tip="Show the pages"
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
