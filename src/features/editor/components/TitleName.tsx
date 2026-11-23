import { useState } from 'react';

/** The note's title beside the menu; tap it to change it. */
export function TitleName({ title, onRename }: { title: string; onRename(title: string): void }) {
  const [editing, setEditing] = useState(false);
  return editing ? (
    <input
      className="title-name__input"
      aria-label="Note title"
      defaultValue={title}
      maxLength={80}
      autoFocus
      enterKeyHint="done"
      onFocus={(e) => e.target.select()}
      onBlur={(e) => {
        onRename(e.target.value);
        setEditing(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          e.currentTarget.value = title;
          e.currentTarget.blur();
        }
      }}
    />
  ) : (
    <button
      type="button"
      className="title-name"
      aria-label={`Title: ${title}. Tap to rename.`}
      data-tip="Rename"
      onClick={() => setEditing(true)}
    >
      {title}
    </button>
  );
}
