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

export const accountsAvailable = !!(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

/**
 * App Check's reCAPTCHA v3 site key. With it, every request carries proof that it came from
 * this site, so once App Check is enforced in the console nobody can use the public settings
 * above from a script or another site to fill the free plan's limits.
 */
const appCheckKey = env.VITE_FIREBASE_APPCHECK_KEY as string | undefined;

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
    // Before sign-in or Firestore start, so their very first requests carry a token.
    if (appCheckKey) await startAppCheck(app, appCheckKey);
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

async function startAppCheck(app: FirebaseApp, siteKey: string): Promise<void> {
  const { initializeAppCheck, ReCaptchaV3Provider } = await import('firebase/app-check');
  // reCAPTCHA won't vouch for localhost, so a development build uses a debug token: set
  // VITE_FIREBASE_APPCHECK_DEBUG_TOKEN to one registered in the console, or leave it out and
  // the console prints a new one to register.
  if (env.DEV) {
    (self as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN =
      (env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN as string | undefined) || true;
  }
  initializeAppCheck(app, { provider: new ReCaptchaV3Provider(siteKey), isTokenAutoRefreshEnabled: true });
}
