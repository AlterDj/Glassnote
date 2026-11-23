import { useEffect, type RefObject } from 'react';
import { isDarkColor } from '@/engine/types';
import { backdropColor } from '@/engine/pageSetup';
import { type LoadedNote } from '@/lib/storage/db';
import { setStatusBar } from '@/lib/statusBar';
import { SurfaceDark } from '@/components/ui/surface';
import { useNoteEngine } from '../hooks/useNoteEngine';

import { Chrome } from './Chrome';

export function Editor({
  note,
  unsaved = false,
  temporary = false,
  onBack,
  leaveRef,
}: {
  note: LoadedNote;
  unsaved?: boolean;
  /** A live board joined to look at or work on now, never kept on this device. */
  temporary?: boolean;
  /** Return to the library. Absent when there is no library to return to. */
  onBack?: () => void;
  /** The editor puts its "save everything before leaving" routine here. */
  leaveRef?: RefObject<(() => Promise<void>) | null>;
}) {
  const { hostRef, engine, paper, title, rename, noteFile, changePaper, saveForHandoff } = useNoteEngine(note, {
    temporary,
    leaveRef,
  });

  const dark = isDarkColor(paper.color);
  const backdrop = backdropColor(paper, dark);
  useEffect(() => setStatusBar(backdrop), [backdrop]);

  return (
    <SurfaceDark.Provider value={dark}>
      <div className={dark ? 'editor surface-dark' : 'editor'} style={{ background: backdrop }}>
        <div ref={hostRef} className="canvas-host" />
        {engine && (
          <Chrome
            engine={engine}
            unsaved={unsaved}
            paper={paper}
            onPaper={changePaper}
            title={title}
            onRename={rename}
            onBack={onBack}
            noteFile={unsaved ? undefined : noteFile}
            noteId={unsaved ? undefined : note.meta.id}
            boardId={note.meta.id}
            temporary={temporary}
            onHandoff={unsaved ? undefined : saveForHandoff}
          />
        )}
      </div>
    </SurfaceDark.Provider>
  );
}
