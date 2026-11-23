import { type Status } from '../link';

/** What a status says, in a line. */
export function statusLine(s: Status | null): string {
  if (!s) return '';
  switch (s.stage) {
    case 'preparing':
      return 'Getting the notes ready…';
    case 'waiting':
      return 'Waiting for your other device…';
    case 'connecting':
      return 'Reaching the other device…';
    case 'sending':
      return 'Handing over…';
    case 'receiving':
      return 'Receiving…';
    case 'saving':
      return 'Saving the notes…';
    default:
      return s.message ?? '';
  }
}

export function Progress({ status }: { status: Status | null }) {
  if (!status || (status.stage !== 'sending' && status.stage !== 'receiving')) return null;
  return (
    <div
      className="handoff__bar"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round((status.progress ?? 0) * 100)}
    >
      <span style={{ width: `${Math.round((status.progress ?? 0) * 100)}%` }} />
    </div>
  );
}

export function StatusLine({ status }: { status: Status | null }) {
  return (
    <>
      <p
        className={status?.stage === 'error' ? 'handoff__status handoff__status--error' : 'handoff__status'}
        role="status"
      >
        {statusLine(status)}
      </p>
      <Progress status={status} />
    </>
  );
}

export function Foot({ status, onClose }: { status: Status | null; onClose(): void }) {
  const over = status?.stage === 'done' || status?.stage === 'error';
  return (
    <div className="handoff__foot">
      <span />
      <button type="button" className={over ? 'solid-button' : 'soft-button'} onClick={onClose}>
        {over ? 'Done' : 'Cancel'}
      </button>
    </div>
  );
}

export const moving = (s: Status | null) => !!s && s.stage !== 'waiting' && s.stage !== 'preparing';
