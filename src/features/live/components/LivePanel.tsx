import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Guest, Host, liveBoard, useLive, type Keep, type Rights } from '../session';
import { InviteCard } from './InviteCard';
import { InviteForm } from './InviteForm';
import { PeopleList } from './PeopleList';

/**
 * A live board: for the host, invites (what joining allows, then the code to share) and
 * the people on the board; for a guest, who is here and a way to leave.
 */
export function LivePanel({ onClose }: { onClose(): void }) {
  const live = useLive();
  const board = liveBoard();
  const host = board instanceof Host ? board : null;
  const [making, setMaking] = useState(live.invites.length === 0);
  const [rights, setRights] = useState<Rights>('edit');
  const [keep, setKeep] = useState<Keep>('copy');
  const latest = live.invites[live.invites.length - 1];
  const people = <PeopleList people={live.people} board={board} host={host} onClose={onClose} />;

  if (!host) {
    return (
      <div className="handoff">
        <p className="sheet__note">
          {live.rights === 'edit' ? 'You can edit this board.' : 'You can look at this board, not change it.'}{' '}
          {live.keep === 'copy' ? 'A copy stays in your notes.' : 'It is not kept on this device.'}
        </p>
        {people}
        <div className="handoff__foot">
          <Button
            onClick={() => {
              if (board instanceof Guest) board.leave();
              onClose();
            }}
          >
            Leave the board
          </Button>
          <span />
          <Button variant="solid" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="handoff">
      {making ? (
        <InviteForm
          host={host}
          rights={rights}
          keep={keep}
          onRights={setRights}
          onKeep={setKeep}
          canGoBack={live.invites.length > 0}
          onBack={() => setMaking(false)}
          onMade={() => setMaking(false)}
        />
      ) : (
        latest && <InviteCard invite={latest} joined={live.people.length > 1} onNew={() => setMaking(true)} />
      )}
      {live.people.length > 1 && people}
      <div className="handoff__foot">
        <Button
          className="live__end"
          onClick={() => {
            host.end();
            onClose();
          }}
        >
          End live board
        </Button>
        <span />
        <Button variant="solid" onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  );
}
