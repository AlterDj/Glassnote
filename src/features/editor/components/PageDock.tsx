import type { Engine, EngineState } from '@/engine/engine';
import { HelpIcon, PaletteIcon, SearchIcon } from '@/components/ui/icons';
import { MOD } from '@/engine/input/shortcuts';
import { WhatsNewButton, useWhatsNewUnseen } from '@/features/whatsNew';

export interface PageDockProps {
  engine: Engine;
  compact: boolean;
  zoomText: string;
  fitLabel: string;
  /** Which page is showing, on a pages note. */
  page: EngineState['page'];
  pagesOpen: boolean;
  /** What the options panel would show; empty when nothing is picked. */
  propsTitle: string | null;
  propsOpen: boolean;
  onPages(): void;
  onOptions(): void;
  onHelp(): void;
  onWhatsNew(): void;
  /** Find in the note; on while the find bar is open. */
  onFind(): void;
  findOpen: boolean;
}

/**
 * Bottom right: the zoom on phones, the page count, the options on phones, what's new (on
 * phones only while something is unseen), find, and help.
 */
export function PageDock({
  engine,
  compact,
  zoomText,
  fitLabel,
  page,
  pagesOpen,
  propsTitle,
  propsOpen,
  onPages,
  onOptions,
  onHelp,
  onWhatsNew,
  onFind,
  findOpen,
}: PageDockProps) {
  const unseen = useWhatsNewUnseen();
  return (
    <div className="dock dock--bottom-right bottom-bar">
      {compact && (
        <button type="button" className="glass zoom-chip" aria-label={fitLabel} onClick={() => engine.fitContent()}>
          {zoomText}
        </button>
      )}
      {page && (
        <button
          type="button"
          className="glass page-count"
          aria-label={`Page ${page.index + 1} of ${page.count}. Show all pages`}
          data-tip="All pages"
          aria-expanded={pagesOpen}
          onClick={onPages}
        >
          {page.index + 1} / {page.count}
        </button>
      )}
      {compact && propsTitle && (
        <button
          type="button"
          className="glass icon-button round-button"
          aria-label={propsOpen ? 'Hide the options' : `Options: ${propsTitle}`}
          aria-pressed={propsOpen}
          onClick={onOptions}
        >
          <PaletteIcon />
        </button>
      )}
      {(!compact || unseen) && <WhatsNewButton onOpen={onWhatsNew} />}
      <button
        type="button"
        className="glass icon-button round-button"
        aria-label="Find in this note"
        aria-pressed={findOpen}
        data-tip="Find"
        data-key={`${MOD} F`}
        onClick={onFind}
      >
        <SearchIcon />
      </button>
      {!compact && (
        <button
          type="button"
          className="glass icon-button round-button"
          aria-label="Help: shortcuts and tutorial"
          data-tip="Help"
          data-key="?"
          onClick={onHelp}
        >
          <HelpIcon />
        </button>
      )}
    </div>
  );
}
