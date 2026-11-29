import { useEffect, useState, type RefObject } from 'react';
import type { Engine } from '@/engine/engine';
import { BackChevronIcon, CloseIcon, SearchIcon } from '@/components/ui/icons';
import { useKeyboardInset } from '../hooks/useFind';

interface FindBarProps {
  engine: Engine;
  /** Matches found, and which is shown, from the engine's state. */
  found: { count: number; current: number } | null;
  inputRef: RefObject<HTMLInputElement | null>;
  /** Changes whenever the field should take the caret again. */
  focusTick: number;
  onClose(): void;
}

/**
 * Find in the note: what to look for, how many there are, and stepping through them.
 * Enter goes to the next, Shift+Enter back, Escape closes. On a phone it rides above the
 * keyboard.
 */
export function FindBar({ engine, found, inputRef, focusTick, onClose }: FindBarProps) {
  const [query, setQuery] = useState('');
  const keyboard = useKeyboardInset();

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusTick, inputRef]);
  // Closing (or leaving the note) puts the highlights away.
  useEffect(() => () => void engine.find(null), [engine]);

  const step = (dir: 1 | -1) => found && found.count > 0 && engine.findGo(found.current + dir);
  const count = !query.trim()
    ? ''
    : !found || found.count === 0
      ? 'No matches'
      : `${found.current + 1} of ${found.count}`;

  return (
    <div
      className="find-bar glass"
      role="search"
      style={keyboard ? { bottom: keyboard + 8 } : undefined}
      // Pressing the bar must not reach the canvas under it.
      onPointerDown={(e) => e.stopPropagation()}
    >
      <SearchIcon />
      <input
        ref={inputRef}
        className="find-bar__field"
        type="search"
        enterKeyHint="search"
        aria-label="Find in this note"
        placeholder="Find in note"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          engine.find(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
      />
      <span className="find-bar__count" aria-live="polite">
        {count}
      </span>
      <button
        type="button"
        className="icon-button"
        aria-label="Previous match"
        disabled={!found?.count}
        onClick={() => step(-1)}
      >
        <BackChevronIcon />
      </button>
      <button
        type="button"
        className="icon-button find-bar__next"
        aria-label="Next match"
        disabled={!found?.count}
        onClick={() => step(1)}
      >
        <BackChevronIcon />
      </button>
      <button type="button" className="icon-button" aria-label="Close find" onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  );
}
