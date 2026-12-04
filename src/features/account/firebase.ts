import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import type { FirebaseStorage } from 'firebase/storage';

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
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const accountsAvailable = !!(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

export interface Services {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
}

let services: Promise<Services> | null = null;

/** Firebase, loaded the first time an account is used: people without one never fetch it. */
export function firebase(): Promise<Services> {
  services ??= (async () => {
    const [{ initializeApp }, authMod, fs, { getStorage }] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
      import('firebase/storage'),
    ]);
    const app = initializeApp(firebaseConfig);
    const auth = authMod.initializeAuth(app, {
      persistence: [authMod.indexedDBLocalPersistence, authMod.browserLocalPersistence],
      popupRedirectResolver: authMod.browserPopupRedirectResolver,
    });
    // This device's own storage already keeps every note, so Firestore needn't keep a copy.
    const db = fs.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: fs.memoryLocalCache() });
    return { app, auth, db, storage: getStorage(app) };
  })();
  return services;
}
