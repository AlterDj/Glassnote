import { create } from 'zustand';
import type { User } from 'firebase/auth';
import { accountsAvailable, firebase, ownerUid } from './firebase';
import type { SceneElement } from '@/engine/types';
import { changedElsewhere, getPref, setPref, type NoteMeta } from '@/lib/storage/db';
import type { OpenNote, Syncer, SyncStatus } from './sync/syncer';

/**
 * The person's account: signing in with Google and out again, and the syncer that runs
 * while they are signed in. Firebase is only fetched once someone signs in, or was
 * signed in when the app was last open.
 */

export interface AccountUser {
  uid: string;
  name: string;
  email: string;
  photo: string | null;
}

export type AccountStatus = 'unavailable' | 'signed-out' | 'working' | 'signed-in';

interface AccountState {
  status: AccountStatus;
  user: AccountUser | null;
  sync: SyncStatus | null;
  /** Something to tell the person, such as why signing in did not work. */
  message: string | null;
  /** Signing out: sending what is left, or asking first as some notes could not be sent. */
  leaving: 'sending' | { unsent: number } | null;
}

export const useAccount = create<AccountState>(() => ({
  status: accountsAvailable ? 'signed-out' : 'unavailable',
  user: null,
  sync: null,
  message: null,
  leaving: null,
}));

/** Set while signed in, so the next start reconnects without a tap. */
const SIGNED_IN = 'glassnote.account.signedIn';
/** Set while a sign-in left the page for Google's, to finish it on return. */
const REDIRECTING = 'glassnote.account.redirecting';

/** The account whose notes are on this device (a preference). */
const ACCOUNT_HERE = 'account.here';
/** How long signing out waits for the last changes to be sent before it asks. */
const LAST_CHANGES_MS = 20_000;

const flag = {
  get: (k: string, s: Storage = localStorage) => {
    try {
      return s.getItem(k) === '1';
    } catch {
      return false;
    }
  },
  set: (k: string, on: boolean, s: Storage = localStorage) => {
    try {
      if (on) s.setItem(k, '1');
      else s.removeItem(k);
    } catch {
      // Storage blocked: the person signs in again next time.
    }
  },
};

/** What kind of device this is, noted with what it sends. */
export function deviceKind(): string {
  const touch = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) return 'tablet';
  if (touch && /Mobile|iPhone|Android/.test(ua)) return 'phone';
  return 'computer';
}

let syncer: Syncer | null = null;
let open: OpenNote | null = null;
let connected: Promise<void> | null = null;
/** This window, or another, is signing out: the account going away is no surprise. */
let leaving = false;

/**
 * Other windows of the app on this device. One syncs at a time, so the others hear from
 * it what changed, and all of them stop when one signs out.
 */
type WindowMessage =
  | { kind: 'applied'; meta: NoteMeta; elements: SceneElement[] | null; before: SceneElement[] | null }
  | { kind: 'leaving' };
const windows = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('glassnote-account');
const tellWindows = (m: WindowMessage) => windows?.postMessage(m);
windows?.addEventListener('message', ({ data }: MessageEvent<WindowMessage>) => {
  if (data.kind === 'leaving') {
    leaving = true;
    return end();
  }
  if (open?.id === data.meta.id) open.apply(data.meta, data.elements, data.before);
  changedElsewhere();
});

/** Tell syncing which note is open in the editor, so changes to it arrive in place. */
export function syncOpenNote(note: OpenNote | null): () => void {
  open = note;
  syncer?.setOpen(note);
  return () => {
    if (open === note) {
      open = null;
      syncer?.setOpen(null);
    }
  };
}

async function begin(user: User): Promise<void> {
  const services = await firebase();
  const [{ Syncer }, { firebaseRemote }, { deviceLocal }, { takeOff }] = await Promise.all([
    import('./sync/syncer'),
    import('./sync/firebaseRemote'),
    import('./sync/deviceLocal'),
    import('./sync/takeOff'),
  ]);
  // Another account's notes still here, as Google ended that session: they are not this one's.
  const before = await getPref<string>(ACCOUNT_HERE);
  if (before && before !== user.uid) await takeOff(before);
  await setPref(ACCOUNT_HERE, user.uid);
  syncer?.stop();
  syncer = new Syncer(firebaseRemote(services, user.uid), deviceLocal(user.uid), deviceKind(), {
    onStatus: (sync) => useAccount.setState({ sync }),
    // A note new here is in storage; only one already open elsewhere needs the change itself.
    onApplied: (meta, elements, before) => tellWindows({ kind: 'applied', meta, elements: before && elements, before }),
  });
  syncer.setOpen(open);
  syncer.start();
}

function end(): void {
  syncer?.stop();
  syncer = null;
  useAccount.setState({ sync: null });
}

/** Load Firebase and follow who is signed in. */
function connect(): Promise<void> {
  connected ??= (async () => {
    const { auth } = await firebase();
    const { onAuthStateChanged, getRedirectResult } = await import('firebase/auth');
    if (flag.get(REDIRECTING, sessionStorage)) {
      flag.set(REDIRECTING, false, sessionStorage);
      await getRedirectResult(auth).catch((err) => say(err));
    }
    onAuthStateChanged(auth, (user) => {
      if (user && ownerUid && user.uid !== ownerUid) {
        leaving = true;
        useAccount.setState({ message: "Syncing is private to this site's owner. Glassnote works fully without it." });
        void import('firebase/auth').then((m) => m.signOut(auth));
        return;
      }
      if (user) {
        leaving = false;
        flag.set(SIGNED_IN, true);
        useAccount.setState({
          status: 'signed-in',
          message: null,
          user: {
            uid: user.uid,
            name: user.displayName ?? '',
            email: user.email ?? '',
            photo: user.photoURL,
          },
        });
        void begin(user).catch((err) => say(err));
      } else {
        // Google ended the session by itself: the notes stay here until signed in again.
        const surprise = flag.get(SIGNED_IN) && !leaving;
        flag.set(SIGNED_IN, false);
        end();
        useAccount.setState({
          status: 'signed-out',
          user: null,
          ...(surprise && { message: 'You were signed out. Sign in again to carry on syncing.' }),
        });
      }
    });
  })();
  return connected;
}

/** Explain a failed sign-in in plain words. */
function say(err: unknown): void {
  const code = (err as { code?: string } | null)?.code ?? '';
  console.error('Account', err);
  const message =
    code === 'auth/network-request-failed'
      ? "Couldn't reach Google. Check the connection and try again."
      : code === 'auth/unauthorized-domain'
        ? `Signing in isn't set up for ${location.hostname} yet: add it to Firebase's authorized domains.`
        : code.startsWith('auth/api-key') || code === 'auth/invalid-api-key'
          ? "This build's Firebase API key isn't right: check VITE_FIREBASE_API_KEY."
          : code === 'auth/operation-not-allowed'
            ? 'Google sign-in is turned off in the Firebase project.'
            : `Signing in did not work (${code || 'unknown error'}). Try again in a moment.`;
  useAccount.setState({ message, status: useAccount.getState().user ? 'signed-in' : 'signed-out' });
}

/** At start: reconnect if signed in last time, or finish a sign-in that left the page. */
export function startAccount(): void {
  if (!accountsAvailable) return;
  const tidy = getPref(ACCOUNT_HERE)
    .then((here) => (here ? import('./sync/takeOff').then((m) => m.finishTakingOff()) : undefined))
    .catch((err) => console.error('Could not finish signing out', err));
  if (flag.get(SIGNED_IN) || flag.get(REDIRECTING, sessionStorage)) {
    useAccount.setState({ status: 'working' });
    void tidy.then(connect).catch((err) => say(err));
  }
}

/** Sign in with Google: a pop-up, or the whole page where pop-ups can't open. */
export async function signIn(): Promise<void> {
  useAccount.setState({ status: 'working', message: null });
  try {
    await connect();
    const { auth } = await firebase();
    const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = await import('firebase/auth');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        useAccount.setState({ status: 'signed-out' });
        return;
      }
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        flag.set(REDIRECTING, true, sessionStorage);
        await signInWithRedirect(auth, provider);
        return;
      }
      throw err;
    }
  } catch (err) {
    say(err);
  }
}

/**
 * Sign out: the last changes are sent, then the account's notes go from this device. If
 * some can't be sent it asks first (`leaving.unsent`); `anyway` leaves those on the device.
 */
export async function signOut(anyway = false): Promise<void> {
  const uid = useAccount.getState().user?.uid;
  if (!uid) return;
  useAccount.setState({ leaving: 'sending', message: null });
  try {
    const { deviceLocal } = await import('./sync/deviceLocal');
    const { unsentNotes } = await import('./sync/syncer');
    const { takeOff } = await import('./sync/takeOff');
    if (!anyway) {
      await Promise.race([syncer?.run(), new Promise((r) => setTimeout(r, LAST_CHANGES_MS))]);
      const unsent = (await unsentNotes(deviceLocal(uid))).length;
      if (unsent) return useAccount.setState({ leaving: { unsent } });
    }
    leaving = true;
    tellWindows({ kind: 'leaving' });
    end();
    await takeOff(uid);
    await setPref(ACCOUNT_HERE, null);
    const { auth } = await firebase();
    const { signOut: out } = await import('firebase/auth');
    await out(auth);
    useAccount.setState({ leaving: null });
  } catch (err) {
    console.error('Account', err);
    useAccount.setState({ leaving: null, message: 'Signing out did not finish. Try again in a moment.' });
  }
}

/** Not signing out after all. */
export const staySignedIn = () => useAccount.setState({ leaving: null });

/** Sync now: after signing in, or when asked. */
export function syncNow(): void {
  syncer?.check(true);
}

/** Signed in, and the account's notes are on their way here for the first time. */
export const useArriving = () =>
  useAccount(
    ({ status, sync }) =>
      status === 'signed-in' &&
      (!sync || (sync.at === null && (sync.phase === 'starting' || sync.phase === 'syncing'))),
  );
