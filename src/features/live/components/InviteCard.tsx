import { Button } from '@/components/ui/Button';
import { CopyButton, ShowCode } from '@/features/handoff';
import type { Invite, Keep, Rights } from '../session';

const describe = (rights: Rights, keep: Keep) =>
  `${rights === 'edit' ? 'Can edit' : 'View only'} · ${keep === 'copy' ? 'they keep a copy' : 'nothing kept on their device'}`;

interface InviteCardProps {
  invite: Invite;
  /** Someone besides the host has joined. */
  joined: boolean;
  onNew(): void;
}

/** An invite to share: its code, what it allows, and whether anyone has come. */
export function InviteCard({ invite, joined, onNew }: InviteCardProps) {
  return (
    <>
      <ShowCode
        showing={invite}
        note="Scan with the other device’s camera, or type the code there under Receive. Anyone with this code can join until you end the board."
      />
      <p className="live__invite-kind">{describe(invite.rights, invite.keep)}</p>
      <p className={invite.error ? 'handoff__status handoff__status--error' : 'handoff__status'} role="status">
        {invite.error ?? (invite.ready ? (joined ? '' : 'Waiting for people to join…') : 'Getting the invite ready…')}
      </p>
      <div className="handoff__foot">
        <CopyButton text={invite.qrText} label="Copy link" />
        <span />
        <Button onClick={onNew}>New invite</Button>
      </div>
    </>
  );
}
