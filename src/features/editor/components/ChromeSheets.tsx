import { AnimatePresence } from 'motion/react';
import type { Dispatch, SetStateAction } from 'react';
import type { Engine, SelectionInfo } from '@/engine/engine';
import { activePages } from '@/engine/pageSetup';
import type { Paper } from '@/engine/types';
import { Sheet } from '@/components/ui/Sheet';
import { ExportPanel } from '@/features/export';
import { PaperSheet } from './EditorSheets';
import { ImportSheet, type ImportSheetProps } from './ImportSheet';
import type { ChromeSheet } from './MainMenu';
import { PageStrip } from './pages/PageStrip';

export interface ChromeSheetsProps {
  engine: Engine;
  sheet: ChromeSheet | null;
  setSheet: Dispatch<SetStateAction<ChromeSheet | null>>;
  setHeaderPage: Dispatch<SetStateAction<number | null>>;
  title: string;
  selection: SelectionInfo | null;
  noteFile?: () => Promise<Blob>;
  paper: Paper;
  onPaper(paper: Paper): void;
  importActions: ImportSheetProps;
}

/** The sheet opened from the menus: all pages, share or export, import, or the paper. */
export function ChromeSheets({
  engine,
  sheet,
  setSheet,
  setHeaderPage,
  title,
  selection,
  noteFile,
  paper,
  onPaper,
  importActions,
}: ChromeSheetsProps) {
  return (
    <AnimatePresence>
      {sheet === 'pages' ? (
        <PageStrip
          key="pages"
          engine={engine}
          onClose={() => setSheet(null)}
          onHeader={(i) => {
            setSheet(null);
            setHeaderPage(i);
          }}
        />
      ) : sheet === 'export' ? (
        <Sheet key="export" anchor="top" label="Share or export">
          <ExportPanel
            title={title}
            load={() => {
              engine.settle();
              const snap = engine.snapshot();
              return { elements: snap.elements, paper: snap.paper, ready: engine.loadedImage };
            }}
            selected={selection ? () => engine.selectedElements() : undefined}
            pagesSetup={() => {
              const setup = activePages(engine.currentPaper());
              return setup ? { count: engine.pageRects().length, size: setup.size } : null;
            }}
            noteFile={noteFile}
          />
        </Sheet>
      ) : sheet === 'import' ? (
        <ImportSheet key="import" {...importActions} />
      ) : sheet === 'paper' ? (
        <PaperSheet key="paper" paper={paper} onChange={onPaper} onPages={() => setSheet('pages')} />
      ) : null}
    </AnimatePresence>
  );
}
