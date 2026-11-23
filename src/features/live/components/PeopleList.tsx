import { CloseIcon } from '@/components/ui/icons';
import type { Guest, Host, Person } from '../session';

interface PeopleListProps {
  people: Person[];
  board: Host | Guest | null;
  /** Given to the host only: people can be taken off the board. */
  host: Host | null;
  onClose(): void;
}

/** Who is on the board; tapping a name goes to where they point. */
export function PeopleList({ people, board, host, onClose }: PeopleListProps) {
  return (
    <ul className="live__people" aria-label="People on the board">
      {people.map((p) => (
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
}
