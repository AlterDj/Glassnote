import { Modal } from '@/components/ui';
import { RELEASES, releaseDate } from '../changes';

/** Every change people can notice, by the day it went live, newest first. */
export function WhatsNew({ onClose }: { onClose(): void }) {
  return (
    <Modal title="What’s new" onClose={onClose}>
      <ol className="whats-new">
        {RELEASES.map((r) => (
          <li key={r.date} className="whats-new__release">
            <h3>
              <time dateTime={r.date}>{releaseDate(r.date)}</time>
            </h3>
            <ul>
              {r.changes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </Modal>
  );
}
