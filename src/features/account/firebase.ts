import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

/**
 * The Firebase project behind accounts, set in the build's environment (see
 * docs/firebase-setup.md). Without it there is no account button and the app is as it
 * always was. These values are public by design; the access rules guard the data.
 */
const env = import.meta.env;
export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

/**
 * The one account allowed to sync (VITE_ACCOUNT_OWNER_UID). The Firestore rules are what
 * enforce it; this only signs anyone else straight back out with a plain reason.
 */
export const ownerUid = (env.VITE_ACCOUNT_OWNER_UID as string | undefined) || null;

/**
 * Syncing is the owner's alone, so the account button only appears on a device opened once
 * with `?account` in the address, or one already signed in. Everyone else gets the app as it
 * always was, without an account.
 */
const DEVICE = 'glassnote.account.device';
function accountDevice(): boolean {
  try {
    const url = new URL(location.href);
    if (url.searchParams.has('account')) {
      localStorage.setItem(DEVICE, '1');
      url.searchParams.delete('account');
      history.replaceState(history.state, '', url);
    }
    return localStorage.getItem(DEVICE) === '1' || localStorage.getItem('glassnote.account.signedIn') === '1';
  } catch {
    return false;
  }
}

export const accountsAvailable =
  !!(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId) && accountDevice();

export interface Services {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let services: Promise<Services> | null = null;

/** Firebase, loaded the first time an account is used: people without one never fetch it. */
export function firebase(): Promise<Services> {
  services ??= (async () => {
    const [{ initializeApp }, authMod, fs] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
    ]);
    const app = initializeApp(firebaseConfig);
    const auth = authMod.initializeAuth(app, {
      persistence: [authMod.indexedDBLocalPersistence, authMod.browserLocalPersistence],
      popupRedirectResolver: authMod.browserPopupRedirectResolver,
    });
    // This device's own storage already keeps every note, so Firestore needn't keep a copy.
    const db = fs.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: fs.memoryLocalCache() });
    return { app, auth, db };
  })();
  return services;
}
