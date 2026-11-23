import { Modal } from '@/components/ui/Modal';
import { CheckIcon } from '@/components/ui/icons';
import { SORTS } from '../arrange';
import { useLibraryPrefs } from '../prefs';

/** How the notes are ordered; pinned notes always come first. */
export function SortSheet({ onClose }: { onClose(): void }) {
  const prefs = useLibraryPrefs();
  return (
    <Modal title="Sort by" onClose={onClose}>
      <div className="rows" role="radiogroup" aria-label="Sort by">
        {SORTS.map((s) => (
          <button
            key={s.value}
            type="button"
            role="radio"
            className="row"
            aria-checked={prefs.sort === s.value}
            onClick={() => {
              prefs.setSort(s.value);
              onClose();
            }}
          >
            <span className="row__label">{s.label}</span>
            {prefs.sort === s.value && <CheckIcon />}
          </button>
        ))}
      </div>
      <p className="sheet__note">Pinned notes always stay first.</p>
    </Modal>
  );
}
