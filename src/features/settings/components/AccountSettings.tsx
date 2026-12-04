import { AccountSheet, useAccount } from '@/features/account';

/** The account, in Settings too: signing in, how syncing stands, signing out. Absent without accounts. */
export function AccountSettings() {
  const status = useAccount((s) => s.status);
  if (status === 'unavailable') return null;
  return (
    <>
      <p className="sheet__label">Account</p>
      <AccountSheet />
    </>
  );
}
