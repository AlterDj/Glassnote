import type { RefObject } from 'react';

export interface FilePickerProps {
  inputRef: RefObject<HTMLInputElement | null>;
  accept: string;
  id?: string;
  /** Which of the chosen files to take; the first, unless told otherwise. */
  choose?: (files: FileList | null) => File | null | undefined;
  onFile(file: File): void;
}

/** A hidden file input, opened from a button elsewhere. It empties itself so the same file can be picked again. */
export function FilePicker({ inputRef, accept, id, choose, onFile }: FilePickerProps) {
  return (
    <input
      ref={inputRef}
      id={id}
      type="file"
      accept={accept}
      hidden
      onChange={(e) => {
        const file = choose ? choose(e.target.files) : e.target.files?.[0];
        e.target.value = '';
        if (file) onFile(file);
      }}
    />
  );
}
