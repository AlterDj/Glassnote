import { useState } from 'react';
import { Guest, Host, liveBoard, useLive, type Keep, type Rights } from '@/features/live/session';
import { useSettings } from '@/features/settings/settings';
import { Segmented } from '@/components/ui/Segmented';
import { CopyButton, ShowCode } from '@/features/handoff/components/Handoff';
import { CloseIcon } from '@/components/ui/icons';

const RIGHTS: { value: Rights; label: string }[] = [
  { value: 'edit', label: 'Can edit' },
  { value: 'view', label: 'View only' },
];

const KEEPS: { value: Keep; label: string }[] = [
  { value: 'copy', label: 'Keep a copy' },
  { value: 'live', label: 'Live only' },
];

const describe = (rights: Rights, keep: Keep) =>
  `${rights === 'edit' ? 'Can edit' : 'View only'} · ${keep === 'copy' ? 'they keep a copy' : 'nothing kept on their device'}`;

/**
 * A live board: for the host, invites (what joining allows, then the code to share) and
 * the people on the board; for a guest, who is here and a way to leave.
 */
export function LivePanel({ onClose }: { onClose(): void }) {
  const live = useLive();
  const board = liveBoard();
  const host = board instanceof Host ? board : null;
  const [rights, setRights] = useState<Rights>('edit');
  const [keep, setKeep] = useState<Keep>('copy');
  const [making, setMaking] = useState(live.invites.length === 0);
  const [busy, setBusy] = useState(false);
  const name = useSettings((s) => s.myName);
  const latest = live.invites[live.invites.length - 1];

  const people = (
    <ul className="live__people" aria-label="People on the board">
      {live.people.map((p) => (
        <li key={p.id}>
          <span className="live__swatch" style={{ background: p.color }} aria-hidden />
          <button
            type="button"
            className="live__name"
            title={`Go to where ${p.name} is pointing`}
            onClick={() => {
              if (board?.follow(p.id)) onClose();
            }}
          >
            {p.name}
            {p.host ? ' (host)' : ''}
          </button>
          <span className="live__rights">{p.host ? '' : p.rights === 'edit' ? 'Can edit' : 'View only'}</span>
          {host && !p.host && (
            <button
              type="button"
              className="icon-button live__remove"
              aria-label={`Take ${p.name} off the board`}
              onClick={() => host.remove(p.id)}
            >
              <CloseIcon />
            </button>
          )}
        </li>
      ))}
    </ul>
  );

  if (!host) {
    return (
      <div className="handoff">
        <p className="sheet__note">
          {live.rights === 'edit' ? 'You can edit this board.' : 'You can look at this board, not change it.'}{' '}
          {live.keep === 'copy' ? 'A copy stays in your notes.' : 'It is not kept on this device.'}
        </p>
        {people}
        <div className="handoff__foot">
          <button
            type="button"
            className="soft-button"
            onClick={() => {
              if (board instanceof Guest) board.leave();
              onClose();
            }}
          >
            Leave the board
          </button>
          <span />
          <button type="button" className="solid-button" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="handoff">
      {making ? (
        <>
          <p className="sheet__note">Choose what the people you invite can do, then share the code.</p>
          <Segmented<Rights> label="What they can do" value={rights} onChange={setRights} options={RIGHTS} />
          <Segmented<Keep> label="What they keep" value={keep} onChange={setKeep} options={KEEPS} />
          <label className="live__field">
            <span className="handoff__type-label">Your name, as others see it</span>
            <input
              className="live__name-input"
              value={name}
              placeholder="Your name"
              maxLength={40}
              onChange={(e) => useSettings.getState().set({ myName: e.target.value })}
            />
          </label>
          <div className="handoff__foot">
            {live.invites.length > 0 && (
              <button type="button" className="soft-button" onClick={() => setMaking(false)}>
                Back
              </button>
            )}
            <span />
            <button
              type="button"
              className="solid-button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void host.invite(rights, keep).finally(() => {
                  setBusy(false);
                  setMaking(false);
                });
              }}
            >
              Create invite
            </button>
          </div>
        </>
      ) : (
        latest && (
          <>
            <ShowCode
              showing={latest}
              note="Scan with the other device’s camera, or type the code there under Receive. Anyone with this code can join until you end the board."
            />
            <p className="live__invite-kind">{describe(latest.rights, latest.keep)}</p>
            <p className={latest.error ? 'handoff__status handoff__status--error' : 'handoff__status'} role="status">
              {latest.error ??
                (latest.ready
                  ? live.people.length > 1
                    ? ''
                    : 'Waiting for people to join…'
                  : 'Getting the invite ready…')}
            </p>
            <div className="handoff__foot">
              <CopyButton text={latest.qrText} label="Copy link" />
              <span />
              <button type="button" className="soft-button" onClick={() => setMaking(true)}>
                New invite
              </button>
            </div>
          </>
        )
      )}
      {live.people.length > 1 && people}
      <div className="handoff__foot">
        <button
          type="button"
          className="soft-button live__end"
          onClick={() => {
            host.end();
            onClose();
          }}
        >
          End live board
        </button>
        <span />
        <button type="button" className="solid-button" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}
