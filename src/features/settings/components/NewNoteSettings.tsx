import { useSettings } from '../settings';
import { PAGE_SIZE_OPTIONS } from '@/constants/pageOptions';
import { type PageSize } from '@/engine/pageSetup';
import { Segmented } from '@/components/ui/Segmented';
import { SwitchRow } from '@/components/ui/Row';

/** New notes: canvas or pages, their page size, and the left-handed layout. */
export function NewNoteSettings() {
  const s = useSettings();
  return (
    <>
      <p className="sheet__label">New notes</p>
      <Segmented<'ask' | 'canvas' | 'pages'>
        label="New notes start as"
        value={s.newNotes}
        options={[
          { value: 'ask', label: 'Ask each time' },
          { value: 'canvas', label: 'Canvas' },
          { value: 'pages', label: 'Pages' },
        ]}
        onChange={(newNotes) => s.set({ newNotes })}
      />
      {s.newNotes === 'pages' && (
        <Segmented<PageSize>
          label="Page size for new notes"
          value={s.newPageSize}
          options={PAGE_SIZE_OPTIONS}
          onChange={(newPageSize) => s.set({ newPageSize })}
        />
      )}
      <p className="sheet__note">
        A note is an endless canvas or a set of pages for good. Pages suit lessons and study: A4 or A3 sheets with
        school paper, page numbers and a PDF that prints true to size. To change a note's kind, use Copy as pages or
        Copy as canvas in its menu.
      </p>
      <div className="rows">
        <SwitchRow
          label="Left-handed layout"
          note="Side controls move to the right on wide screens"
          value={s.leftHanded}
          onChange={(leftHanded) => s.set({ leftHanded })}
        />
      </div>
    </>
  );
}
