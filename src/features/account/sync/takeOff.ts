import { useHandwriting } from '@/features/handwriting';
import { deleteFolder, deleteNote, dropPrefs, getPref, listAllNotes, setPref } from '@/lib/storage/db';
import { HANDWRITING_KEY } from '@/lib/storage/handwriting';
import { alone, deviceLocal, printsPrefix, stateKey } from './deviceLocal';
import { unsentNotes } from './syncer';

/**
 * Taking an account's notes off this device, when signing out. They stay in the account.
 * What to take off is written down first and the record of what was synced goes before
 * any note does: cut short at any moment, the missing notes can never be read as deleted
 * here and go from the account too. The next start finishes the job.
 */

const LEAVING = 'account.leaving';

interface Leaving {
  uid: string;
  notes: string[];
  folders: string[];
  handwriting: boolean;
}

/** Take the account's notes, folders and letters off this device, but nothing never sent. */
export function takeOff(uid: string): Promise<void> {
  return alone(async () => {
    const local = deviceLocal(uid);
    const state = await local.state();
    const unsent = new Set(await unsentNotes(local));
    await setPref(LEAVING, {
      uid,
      notes: Object.keys(state.notes).filter((id) => !unsent.has(id)),
      folders: Object.keys(state.folders),
      handwriting: !!state.handwriting,
    } satisfies Leaving);
    await finish();
  });
}

/** Finish taking notes off, if that was cut short last time. */
export const finishTakingOff = () => alone(finish);

async function finish(): Promise<void> {
  const leaving = await getPref<Leaving>(LEAVING);
  if (!leaving) return;
  await dropPrefs([stateKey(leaving.uid)]);
  await dropPrefs({ prefix: printsPrefix(leaving.uid) });
  for (const id of leaving.notes) await deleteNote(id);
  // A folder stays while a note never sent is still in it.
  const used = new Set((await listAllNotes()).map((n) => n.folderId));
  for (const id of leaving.folders) if (!used.has(id)) await deleteFolder(id);
  if (leaving.handwriting) {
    await dropPrefs([HANDWRITING_KEY]);
    await useHandwriting.getState().load();
  }
  await dropPrefs([LEAVING]);
}
