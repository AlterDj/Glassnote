# Setting up accounts (Firebase)

Glassnote works without accounts. Once the Firebase project below exists and its
settings are in the build, a person can **sign in with Google** and their notes, pictures,
folders, trash and handwriting stay in step on every device they sign in on.

Everything here is done once. Every value is safe to be public: what keeps each person's
notes private is the access rules (`firestore.rules`, `storage.rules`).

## 1. The project

1. Go to <https://console.firebase.google.com> and **Add project**, named for example `glassnote`.
   Google Analytics isn't needed.
2. **Build → Authentication → Get started → Sign-in method → Google → Enable.** Pick the
   support email, then **Save**.
3. Still in Authentication: **Settings → Authorized domains → Add domain**:
   - `glassnotes.vercel.app` (and any domain of your own);
   - to sign in on a branch preview, its branch address too, such as
     `glassnotes-git-account-sync-<team>.vercel.app`. Firebase takes no wildcards, so a
     preview whose address isn't listed shows "Signing in isn't set up for this address
     yet".

   `localhost` is there already, for development.

## 2. Where the notes are kept

1. **Build → Firestore Database → Create database.** Start in **production mode**, and pick
   a location near you (for example `eur3` for Europe). The location can't be changed later.
2. **Build → Storage → Get started**, in the same location. Storage needs the **Blaze**
   plan: it asks for a card, but use within the free allowance costs nothing (5 GB stored
   and 1 GB downloaded a day, in US locations; other locations have their own allowance).
3. **Set a budget alert** so nothing surprises you: in the Google Cloud console,
   **Billing → Budgets & alerts → Create budget**, €1 (or $1), alerts at 50 %, 90 % and
   100 %.

## 3. The access rules

Paste the rules from this repository in the console, then **Publish**:

- **Firestore Database → Rules**: the contents of `firestore.rules`.
- **Storage → Rules**: the contents of `storage.rules`.

(With the Firebase CLI instead: `firebase deploy --only firestore:rules,storage`.)

## 4. The settings in the build

1. **Project settings (gear) → General → Your apps → Web (`</>`)**, named `Glassnote web`.
   Firebase Hosting isn't needed.
2. From the `firebaseConfig` it shows, put these in **Vercel → Project → Settings →
   Environment Variables**, for Production and Preview:

   | Variable                       | From `firebaseConfig` |
   | ------------------------------ | --------------------- |
   | `VITE_FIREBASE_API_KEY`        | `apiKey`              |
   | `VITE_FIREBASE_AUTH_DOMAIN`    | `authDomain`          |
   | `VITE_FIREBASE_PROJECT_ID`     | `projectId`           |
   | `VITE_FIREBASE_STORAGE_BUCKET` | `storageBucket`       |
   | `VITE_FIREBASE_APP_ID`         | `appId`               |

3. For development, the same lines in `.env.local` at the project's root (it stays out of
   git), for example `VITE_FIREBASE_API_KEY=AIza…`.
4. Redeploy. The account button appears in the library's top bar.

## How it fits together

- Notes stay in each device's own storage, as before; the account keeps a copy. Each
  person's things live under `users/{uid}`: a note's details in Firestore, its contents
  (`notes/{id}/….json.gz`), pictures (`assets/{id}`) and handwriting in Storage.
- Changes sync on opening the app, a few seconds after writing pauses, when the
  connection returns, and as soon as another device saves.
- A note changed on two devices before they synced is kept twice: the one saved last as
  the note, the other as "Title (from your phone)".
- Signing out stops syncing and keeps every note on the device.
