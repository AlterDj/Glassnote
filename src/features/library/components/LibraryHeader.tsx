import { CloseIcon, MoreIcon, PlusIcon, ReceiveIcon, SearchIcon, SortIcon, TutorialIcon } from '@/components/ui/icons';
import { AccountButton } from '@/features/account';
import { useSettings } from '@/features/settings';
import type { Folder } from '@/lib/storage/db';
import type { LibraryMenu } from '../menu';
import { Chip } from './NoteCard';

interface LibraryHeaderProps {
  /** The folder being shown, or null for every note. */
  folder: Folder | null;
  folders: Folder[];
  /** How many notes are listed; null while they load. */
  count: number | null;
  search: string;
  onSearch(search: string): void;
  menu: LibraryMenu;
  onMenu(menu: LibraryMenu): void;
  onFolder(id: string | null): void;
}

/** The library's title and buttons, the search field, the tour card and the folders. */
export function LibraryHeader({
  folder,
  folders,
  count,
  search,
  onSearch,
  menu,
  onMenu,
  onFolder,
}: LibraryHeaderProps) {
  const tutorialSeen = useSettings((s) => s.tutorialSeen);
  const folderId = folder?.id ?? null;
  return (
    <>
      <header className="library__head">
        <div className="library__titles">
          <h1>{folder ? folder.name : 'Notes'}</h1>
          <p>{count === null ? ' ' : count === 1 ? '1 note' : `${count} notes`}</p>
        </div>
        <div className="library__actions glass pill">
          <AccountButton open={menu?.kind === 'account'} onOpen={() => onMenu({ kind: 'account' })} />
          <button
            type="button"
            className="icon-button"
            aria-label="Receive notes from another device"
            aria-expanded={menu?.kind === 'receive'}
            onClick={() => onMenu({ kind: 'receive' })}
          >
            <ReceiveIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Sort notes"
            aria-expanded={menu?.kind === 'sort'}
            onClick={() => onMenu({ kind: 'sort' })}
          >
            <SortIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Backup, import and folder options"
            aria-expanded={menu?.kind === 'more'}
            onClick={() => onMenu({ kind: 'more' })}
          >
            <MoreIcon />
          </button>
        </div>
      </header>

      <label className="search">
        <SearchIcon />
        <input
          type="search"
          className="field"
          placeholder="Search titles"
          aria-label="Search notes by title"
          enterKeyHint="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
        {search.trim() !== '' && (
          <button type="button" aria-label="Clear search" onClick={() => onSearch('')}>
            <CloseIcon />
          </button>
        )}
      </label>

      {!tutorialSeen && (
        <div className="tour-card" role="note">
          <TutorialIcon />
          <p>New here? Take the one-minute tour.</p>
          <button type="button" className="solid-button" onClick={() => onMenu({ kind: 'tutorial' })}>
            Show me
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Not now"
            onClick={() => useSettings.getState().set({ tutorialSeen: true })}
          >
            <CloseIcon />
          </button>
        </div>
      )}

      <nav className="chips" aria-label="Folders">
        <Chip label="All notes" selected={folderId === null} onPress={() => onFolder(null)} />
        {folders.map((f) => (
          <Chip
            key={f.id}
            label={f.name}
            selected={folderId === f.id}
            onPress={() => onFolder(f.id)}
            onHold={() => onMenu({ kind: 'folder', id: f.id })}
          />
        ))}
        <button
          type="button"
          className="chip chip--add"
          aria-label="New folder"
          onClick={() => onMenu({ kind: 'new-folder' })}
        >
          <PlusIcon />
        </button>
      </nav>
    </>
  );
}
