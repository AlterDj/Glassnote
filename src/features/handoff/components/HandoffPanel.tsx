import { useEffect, useState } from 'react';
import { startSending, startSendingTo, type Showing, type Status } from '../link';
import type { NoteMeta } from '@/lib/storage/db';
import { CodeField } from './CodeField';
import { StatusLine, Foot, moving } from './HandoffStatus';
import { ShowCode } from './ShowCode';

/**
 * Handing notes to another device: pick them (unless already chosen). Then either show a
 * code for the other device to scan, or, with `to` (the other device showed its code and
 * this one scanned it), send them straight there.
 */
export function HandoffPanel({
  noteIds,
  notes,
  to,
  onClose,
}: {
  noteIds: string[] | null;
  notes?: NoteMeta[];
  to?: string;
  onClose(): void;
}) {
  const [chosen, setChosen] = useState<string[] | null>(noteIds);
  /** Null until changed: the three most recently changed notes. */
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [showing, setShowing] = useState<Showing | null>(null);
  /** A code typed from the other device (it chose Receive and shows a code): send there. */
  const [typed, setTyped] = useState<{ code: string; n: number } | null>(null);
  const target = to ?? typed?.code;

  useEffect(() => {
    if (!chosen) return;
    if (target) {
      setStatus(null);
      const s = startSendingTo(target, chosen, setStatus);
      return () => s.cancel();
    }
    const s = startSending(chosen, setStatus);
    setShowing(s);
    return () => s.cancel();
  }, [chosen, target, typed?.n]);

  if (!chosen) {
    const list = notes ?? [];
    const sel = picked ?? new Set(list.slice(0, 3).map((n) => n.id));
    return (
      <div className="handoff">
        <p className="sheet__note">
          {to
            ? 'Pick the notes to send to your other device.'
            : 'Pick the notes to take with you. Then scan the code with your other device’s camera.'}
        </p>
        <ul className="handoff__pick">
          {list.map((n) => (
            <li key={n.id}>
              <label>
                <input
                  type="checkbox"
                  checked={sel.has(n.id)}
                  onChange={(e) => {
                    const next = new Set(sel);
                    if (e.target.checked) next.add(n.id);
                    else next.delete(n.id);
                    setPicked(next);
                  }}
                />
                <span>{n.title}</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="handoff__foot">
          <button type="button" className="soft-button" onClick={() => setPicked(new Set(list.map((n) => n.id)))}>
            All notes
          </button>
          <span />
          <button type="button" className="solid-button" disabled={sel.size === 0} onClick={() => setChosen([...sel])}>
            {to ? 'Send' : 'Hand off'} {sel.size === 1 ? '1 note' : `${sel.size} notes`}
          </button>
        </div>
      </div>
    );
  }

  const over = status?.stage === 'done' || status?.stage === 'error';
  return (
    <div className="handoff">
      {!target && !over && !moving(status) && (
        <ShowCode
          showing={showing}
          note="Scan this with your other device’s camera, or type the code there under Receive."
        />
      )}
      <StatusLine status={status} />
      {!to && status?.stage !== 'done' && !moving(status) && (
        <CodeField
          label="Or type a code shown on the other device"
          focus={false}
          onCode={(code) => setTyped((t) => ({ code, n: (t?.n ?? 0) + 1 }))}
        />
      )}
      <Foot status={status} onClose={onClose} />
    </div>
  );
}
