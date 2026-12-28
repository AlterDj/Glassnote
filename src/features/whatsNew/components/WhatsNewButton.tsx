import { SparkleIcon } from '@/components/ui/icons';
import { useSettings } from '@/features/settings';
import { RELEASES } from '../changes';

/** True while the newest release hasn't been looked at on this device. */
export function useWhatsNewUnseen(): boolean {
  return useSettings((s) => s.whatsNewSeen) !== RELEASES[0].date;
}

/** A round sparkle that opens What's new, with a dot while something in it is unseen. */
export function WhatsNewButton({ onOpen, className = '' }: { onOpen(): void; className?: string }) {
  const unseen = useWhatsNewUnseen();
  return (
    <button
      type="button"
      className={`glass icon-button whats-new-button ${className}`}
      aria-label={unseen ? 'What’s new: something new since you last looked' : 'What’s new'}
      data-tip="What’s new"
      onClick={onOpen}
    >
      <SparkleIcon />
      {unseen && <span className="whats-new-button__dot" aria-hidden="true" />}
    </button>
  );
}
