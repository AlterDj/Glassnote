/** Which sheet or menu is open over the library, and what it is about. */
export type LibraryMenu =
  | { kind: 'note'; id: string }
  | { kind: 'folder'; id: string }
  | { kind: 'new-folder'; moveNoteId?: string }
  | { kind: 'sort' }
  | { kind: 'more' }
  | { kind: 'settings' }
  | { kind: 'account' }
  | { kind: 'handwriting' }
  | { kind: 'tutorial' }
  | { kind: 'whats-new' }
  | { kind: 'new-note'; from: DOMRect }
  /** Handing notes to another device: these, or pick them. */
  | { kind: 'handoff'; ids: string[] | null; to?: string }
  | { kind: 'receive'; code?: string }
  /** Joining a live board with this code. */
  | { kind: 'join'; code: string }
  | null;
