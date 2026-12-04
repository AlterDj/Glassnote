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
     `glassnotes-git-<branch>-dhruvjoshi-8540s-projects.vercel.app`. Firebase takes no wildcards, so a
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

## The free plan's limits

Spark allows, per project: **1 GiB stored**, **50,000 reads and 20,000 writes a day**.
For one person's notes that is plenty; what fills the space fastest is pictures and PDF
pages, which are stored as they are. Usage shows under **Firestore Database → Usage**. If
a limit is reached, syncing pauses until the next day (or until space is freed), and
every note stays usable on its device meanwhile.

## How it fits together

- Notes stay in each device's own storage, as before; the account keeps a copy. Each
  person's things live under `users/{uid}`: a note's details in `notes/{id}`, and its
  contents, pictures and handwriting as files in `blobs/{id}`, cut into parts of 700 KB
  (`blobs/{id}/parts/{i}`), as a Firestore document holds at most 1 MiB.
- Changes sync on opening the app, a few seconds after writing pauses, when the
  connection returns, and as soon as another device saves.
- A note changed on two devices before they synced is kept twice: the one saved last as
  the note, the other as "Title (from your phone)".
- Signing out stops syncing and keeps every note on the device.
