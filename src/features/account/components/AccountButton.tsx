import { AccountIcon } from '@/components/ui/icons';
import { useAccount } from '../session';

/** The account, in the library's top bar: your picture when signed in. Absent without a Firebase project. */
export function AccountButton({ open, onOpen }: { open: boolean; onOpen(): void }) {
  const status = useAccount((s) => s.status);
  const user = useAccount((s) => s.user);
  const phase = useAccount((s) => s.sync?.phase);
  if (status === 'unavailable') return null;
  return (
    <button
      type="button"
      className="icon-button account-button"
      aria-label={user ? `Account: ${user.email}` : 'Sign in to sync notes across devices'}
      aria-expanded={open}
      data-sync={phase}
      onClick={onOpen}
    >
      {user?.photo ? (
        <img className="account-button__photo" src={user.photo} alt="" referrerPolicy="no-referrer" />
      ) : (
        <AccountIcon />
      )}
    </button>
  );
}
