# Setting up accounts (Firebase, free plan)

Glassnote works without accounts. Once the Firebase project below exists and its
settings are in the build, a person can **sign in with Google** and their notes, pictures,
folders, trash and handwriting stay in step on every device they sign in on.

Everything runs on Firebase's free **Spark** plan: Google sign-in and Firestore only, with
no Storage, no card and no bill. Every value here is safe to be public: what keeps each
person's notes private is the access rules in `firestore.rules`.

## 1. Sign-in

In the [Firebase console](https://console.firebase.google.com), open the project:

1. **Build → Authentication → Get started → Sign-in method → Google → Enable.** Pick the
   support email, then **Save**.
2. **Authentication → Settings → Authorized domains → Add domain**:
   - the site's own address, `glassnotes-ten.vercel.app` (and any domain of your own);
   - to sign in on a branch preview, its address too, such as
     `glassnotes-git-<branch>-your-team-projects.vercel.app`. Firebase takes no wildcards, so a
     preview whose address isn't listed shows "Signing in isn't set up for this address
     yet".

   `localhost` is there already, for development.

## 2. The database

1. **Build → Firestore Database → Create database.** Choose **Standard edition** if asked,
   start in **production mode**, and pick a location near you (for example `eur3` for
   Europe, `asia-south1` for India). The location can't be changed later.
2. **Firestore Database → Rules**: replace what is there with the contents of
   `firestore.rules` from this repository, then **Publish**.

## 3. The settings in the build

1. **Project settings (the gear) → General → Your apps → Web (`</>`)**, named
   `Glassnote web`. Firebase Hosting isn't needed.
2. From the `firebaseConfig` it shows, put these in **Vercel → Project → Settings →
   Environment Variables**, for Production and Preview:

   | Variable                    | From `firebaseConfig` |
   | --------------------------- | --------------------- |
   | `VITE_FIREBASE_API_KEY`     | `apiKey`              |
   | `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain`          |
   | `VITE_FIREBASE_PROJECT_ID`  | `projectId`           |
   | `VITE_FIREBASE_APP_ID`      | `appId`               |

   Copy each value from the `firebaseConfig` code block itself. Some screens show keys as
   dots (`AIzaSyBW•••`); a key copied from there has the dots in it, and signing in fails
   with "This build's Firebase API key isn't right".

3. For development, the same four lines in `.env.local` at the project's root (it stays
   out of git), for example `VITE_FIREBASE_API_KEY=AIza…`.
4. Redeploy. The account button appears in the library's top bar.

## 4. App Check (keeps others out of the project)

The settings above are public, so anyone could use them from a script to sign in and fill the
free plan's limits. App Check makes Firebase accept only requests from the site itself.

1. **A reCAPTCHA v3 key:** at [reCAPTCHA admin](https://www.google.com/recaptcha/admin/create),
   choose **Score based (v3)** and add the domain `glassnotes-ten.vercel.app`. To sign in on a
   branch preview once App Check is enforced, add that preview's address too. `localhost` isn't
   needed. Keep the **site key** and the **secret key** it shows.
2. **Firebase console → Build → App Check → Apps → Glassnote web → reCAPTCHA**: paste the
   secret key, then **Save**.
3. **Vercel → Environment Variables**, for Production and Preview: `VITE_FIREBASE_APPCHECK_KEY`
   set to the site key. Redeploy.
4. **Wait before enforcing.** Under **App Check → APIs**, Cloud Firestore and Authentication
   show how many requests were verified. Once nearly all are, after a day of use on every
   device, choose **Enforce** for both. Enforcing earlier blocks devices still on an older
   version of the app.

For development, add `VITE_FIREBASE_APPCHECK_KEY` to `.env.local` too. The first run prints
a debug token in the browser console. Register it under **App Check → Apps → ⋮ → Manage debug
tokens**, and put it in `.env.local` as `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN` so it stays the
same. A debug token lets anything past App Check, so keep it out of git and Vercel.

## The free plan's limits

Spark allows, per project: **1 GiB stored**, **50,000 reads and 20,000 writes a day**.
For one person's notes that is plenty; what fills the space fastest is pictures and PDF
pages, which are stored as they are. Usage shows under **Firestore Database → Usage**. If
a limit is reached, syncing pauses until the next day (or until space is freed), and
every note stays usable on its device meanwhile.

## How it fits together

- The account holds the notes; each device keeps a working copy while signed in, so
  writing never waits for a connection. Each person's things live under `users/{uid}`: a
  note's details in `notes/{id}`, and its contents, pictures and handwriting as files in
  `blobs/{id}`, cut into parts of 256 KB (`blobs/{id}/parts/{i}`) that get through on a
  slow connection too.
- Changes go out about a second after a note is saved, and at once when the app is hidden
  or the note is closed. Other devices hear of them straight away, and a note open there
  changes in place. Coming back to the app or online again asks for anything newer.
- There is only ever one of each note. Changed on two devices before they synced, it is
  merged: what either added stays, what either deleted goes, and the later change counts
  where both changed the same stroke or text box (`src/features/account/sync/merge.ts`).
- The first sync on a device also folds older copies, such as "Plan (from your phone)",
  and exact duplicates back into one note (`sync/fold.ts`).
- Signing out sends the last changes, then takes the account's notes off the device. If
  some can't be sent it asks first, and those stay. Signing in brings everything back.
