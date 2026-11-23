import { useSettings } from '@/features/settings';
import {
  FLOW_OPTIONS,
  ORIENTATION_OPTIONS,
  PAGE_SIZE_OPTIONS,
  STYLE_OPTIONS,
  TEMPLATE_OPTIONS,
} from '@/constants/pageOptions';
import { type Orientation, type PageFlow, type PageSize, type PageTemplate } from '@/engine/pageSetup';
import { useState } from 'react';
import { CanvasIcon, PagesIcon } from '@/components/ui/icons';
import { Segmented } from '@/components/ui/Segmented';

/** The page choices for a new note (or a copy as pages), as last chosen. */
export function newPageOptions() {
  const s = useSettings.getState();
  return {
    size: s.newPageSize,
    orientation: s.newPageOrientation,
    pattern: s.newPagePattern,
    template: s.newPageTemplate,
    flow: s.newPageFlow,
  };
}

/** Choosing what kind of note to start: an endless canvas, or pages set up as wanted. */
export function NewNotePanel({ onCreate }: { onCreate(kind: 'canvas' | 'pages'): void }) {
  const s = useSettings();
  const [kind, setKind] = useState<'canvas' | 'pages'>(s.newNotes === 'canvas' ? 'canvas' : 'pages');
  return (
    <div className="new-note">
      <div className="new-note__kinds" role="radiogroup" aria-label="Kind of note">
        <button
          type="button"
          role="radio"
          aria-checked={kind === 'canvas'}
          className="new-note__kind"
          onClick={() => setKind('canvas')}
        >
          <CanvasIcon />
          <span className="new-note__name">Endless canvas</span>
          <span className="new-note__about">Room in every direction, for ideas, maps and sketches.</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={kind === 'pages'}
          className="new-note__kind"
          onClick={() => setKind('pages')}
        >
          <PagesIcon />
          <span className="new-note__name">Pages</span>
          <span className="new-note__about">Real sheets with school paper, for lessons and study.</span>
        </button>
      </div>
      {kind === 'pages' && (
        <div className="new-note__pages">
          <Segmented<PageSize>
            label="Page size"
            value={s.newPageSize}
            options={PAGE_SIZE_OPTIONS}
            onChange={(newPageSize) => s.set({ newPageSize })}
          />
          <Segmented<Orientation>
            label="Orientation"
            value={s.newPageOrientation}
            options={ORIENTATION_OPTIONS}
            onChange={(newPageOrientation) => s.set({ newPageOrientation })}
          />
          <Segmented<'ruled' | 'grid' | 'dots' | 'blank'>
            label="Paper"
            value={s.newPagePattern}
            options={STYLE_OPTIONS}
            onChange={(newPagePattern) => s.set({ newPagePattern })}
          />
          <Segmented<PageTemplate>
            label="Layout of each page"
            value={s.newPageTemplate}
            options={TEMPLATE_OPTIONS}
            onChange={(newPageTemplate) => s.set({ newPageTemplate })}
          />
          <Segmented<PageFlow>
            label="Turning pages"
            value={s.newPageFlow}
            options={FLOW_OPTIONS}
            onChange={(newPageFlow) => s.set({ newPageFlow })}
          />
        </div>
      )}
      <p className="sheet__note">A note stays the kind you choose. You can make a copy as the other kind later.</p>
      <button type="button" className="solid-button new-note__create" onClick={() => onCreate(kind)}>
        Create {kind === 'pages' ? 'pages' : 'canvas'}
      </button>
    </div>
  );
}
