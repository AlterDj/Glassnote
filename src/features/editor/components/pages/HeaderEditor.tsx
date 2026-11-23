import { useState } from 'react';
import type { Engine } from '@/engine/engine';
import { headerDate } from '@/engine/pageSetup';
import { SheetForm } from '@/components/ui/Sheet';

/** Changing what a page's header says: its topic and its date. */
export function HeaderEditor({ engine, page, onClose }: { engine: Engine; page: number; onClose(): void }) {
  const start = engine.pageHeader(page);
  const [topic, setTopic] = useState(start.topic);
  const [date, setDate] = useState(start.date);
  const save = () => {
    engine.setPageHeader(page, { topic: topic.trim(), date: date.trim() });
    onClose();
  };
  return (
    <SheetForm
      anchor="top"
      label={`Header of page ${page + 1}`}
      className="header-editor"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="sheet__label">Page {page + 1} header</p>
      <label className="header-editor__field">
        <span>Topic</span>
        <input value={topic} onChange={(e) => setTopic(e.target.value)} autoFocus />
      </label>
      <label className="header-editor__field">
        <span>Date</span>
        <input value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <div className="header-editor__foot">
        <button type="button" className="soft-button" onClick={() => setDate(headerDate())}>
          Today
        </button>
        <span />
        <button type="button" className="soft-button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="solid-button">
          Done
        </button>
      </div>
    </SheetForm>
  );
}
