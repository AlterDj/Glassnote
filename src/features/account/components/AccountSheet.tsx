import { useEffect, useState } from 'react';
import { AccountIcon } from '@/components/ui/icons';
import { signIn, signOut, staySignedIn, syncNow, useAccount } from '../session';
import type { SyncStatus } from '../sync/syncer';

/** How syncing stands, in a few words. */
export function syncLine(sync: SyncStatus | null, now = Date.now()): string {
  if (!sync) return 'Getting ready to sync…';
  switch (sync.phase) {
    case 'starting':
      return 'Connecting…';
    case 'syncing':
      return (sync.total ?? 0) > 1 ? `Syncing ${(sync.done ?? 0) + 1} of ${sync.total}…` : 'Syncing…';
    case 'offline':
      return "Offline: your notes sync when you're back online";
    case 'error':
      if (sync.reason === 'full')
        return "The account's free space or today's limit is used up; it will try again later";
      if (sync.reason === 'slow') return 'The connection is slow or gone; it will keep trying';
      return "Couldn't sync just now; it will try again";
    case 'synced': {
      const ago = sync.at ? Math.round((now - sync.at) / 60000) : 0;
      return ago < 1 ? 'Synced just now' : ago === 1 ? 'Synced a minute ago' : `Synced ${ago} minutes ago`;
    }
  }
}

/**
 * The account: signing in with Google to have the same notes on every device, or, once
 * in, who you are, how syncing stands, and signing out. Using Glassnote without one is
 * just as fine.
 */
export function AccountSheet() {
  const { status, user, sync, message, leaving } = useAccount();
  const [, tick] = useState(0);
  // "Synced 3 minutes ago" keeps up while the sheet is open.
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  if (!user) {
    return (
      <div className="account">
        <p className="account__lead">
          Sign in to have your notes, pictures, folders and handwriting on every device, kept in step as you write.
        </p>
        <button
          type="button"
          className="solid-button account__google"
          disabled={status === 'working'}
          onClick={() => void signIn()}
        >
          {status === 'working' ? 'Signing in…' : 'Sign in with Google'}
        </button>
        {message && <p className="account__message">{message}</p>}
        <p className="sheet__note">
          No account is needed to use Glassnote: without one, notes stay on this device only. When you sign in, the
          notes already here join your account.
        </p>
      </div>
    );
  }

  return (
    <div className="account">
      <div className="account__who">
        {user.photo ? (
          <img className="account__photo" src={user.photo} alt="" referrerPolicy="no-referrer" />
        ) : (
          <span className="account__photo account__photo--none">
            <AccountIcon />
          </span>
        )}
        <div>
          <p className="account__name">{user.name || user.email}</p>
          {user.name && <p className="account__email">{user.email}</p>}
        </div>
      </div>
      <p className={`account__sync account__sync--${sync?.phase ?? 'starting'}`} role="status">
        {syncLine(sync)}
      </p>
      {message && <p className="account__message">{message}</p>}
      {leaving && leaving !== 'sending' ? (
        <>
          <p className="account__message">
            {leaving.unsent === 1 ? "1 note couldn't" : `${leaving.unsent} notes couldn't`} be sent to your account yet.
            If you sign out now, {leaving.unsent === 1 ? 'it stays' : 'they stay'} on this device only.
          </p>
          <div className="account__actions">
            <button type="button" className="soft-button" onClick={staySignedIn}>
              Stay signed in
            </button>
            <button type="button" className="soft-button" onClick={() => void signOut(true)}>
              Sign out anyway
            </button>
          </div>
        </>
      ) : (
        <div className="account__actions">
          <button
            type="button"
            className="soft-button"
            onClick={syncNow}
            disabled={sync?.phase === 'syncing' || leaving !== null}
          >
            Sync now
          </button>
          <button type="button" className="soft-button" onClick={() => void signOut()} disabled={leaving !== null}>
            {leaving ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      )}
      <p className="sheet__note">
        Your notes are kept in your account. Signing out takes them off this device, and signing in brings them back.
      </p>
    </div>
  );
}
