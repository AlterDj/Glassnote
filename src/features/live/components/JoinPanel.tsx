import { useEffect, useRef, useState } from 'react';
import { joinBoard, myName, useLive, type Guest } from '@/features/live/session';
import type { LoadedNote } from '@/lib/storage/db';
import { useSettings } from '@/features/settings/settings';

/**
 * Joining a live board with a code: the name others will see, then the board opens,
 * saved in the library (a kept copy) or only on screen (live only).
 */
export function JoinPanel({
  code,
  onOpen,
  onOpenLive,
  onClose,
}: {
  code: string;
  onOpen(id: string): void;
  onOpenLive(note: LoadedNote): void;
  onClose(): void;
}) {
  const live = useLive();
  const name = useSettings((s) => s.myName);
  const [joining, setJoining] = useState(false);
  const guest = useRef<Guest | null>(null);
  /** Once the board is open, closing this sheet must not leave it. */
  const welcomed = useRef(false);

  useEffect(
    () => () => {
      if (!welcomed.current) guest.current?.leave();
    },
    [],
  );

  const join = () => {
    setJoining(true);
    welcomed.current = false;
    guest.current = joinBoard(code, (w) => {
      welcomed.current = true;
      onClose();
      if (w.keep === 'copy') onOpen(w.meta.id);
      else onOpenLive({ meta: w.meta, elements: w.elements });
    });
  };

  const failed = joining && live.role === 'guest' && live.stage === 'error';
  return (
    <form
      className="handoff"
      onSubmit={(e) => {
        e.preventDefault();
        if (!joining || failed) join();
      }}
    >
      <p className="sheet__note">Someone invited you to work on a board with them, live.</p>
      <label className="live__field">
        <span className="handoff__type-label">Your name, as others see it</span>
        <input
          className="live__name-input"
          value={name}
          placeholder={myName()}
          maxLength={40}
          disabled={joining && !failed}
          onChange={(e) => useSettings.getState().set({ myName: e.target.value })}
        />
      </label>
      <p className={failed ? 'handoff__status handoff__status--error' : 'handoff__status'} role="status">
        {failed ? live.message : joining ? 'Joining the board…' : ''}
      </p>
      <div className="handoff__foot">
        <span />
        <button type="button" className="soft-button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="solid-button" disabled={joining && !failed}>
          {failed ? 'Try again' : 'Join'}
        </button>
      </div>
    </form>
  );
}
