import { useRef, useState, type RefObject } from 'react';
import type { Engine, SelectionInfo } from '@/engine/engine';
import { toCSV, toHTML, toMarkdown, toTSV } from '@/engine/table/edit';
import { stashFor } from '@/engine/clipboard';
import { exportNote, fileName, saveFile } from '@/features/export';
import { parseClipboardTable, type ImportedTable } from '@/features/import';
import { DEFAULT_TITLE, getAsset } from '@/lib/storage/db';
import type { MenuAt } from '../components/ContextMenu';
import { addImage } from '../images';
import { htmlText, isEmpty, readClipboard, type Pasted } from '../paste';

type Say = (text: string, ms?: number) => void;

/**
 * Pasting and copying in the editor: whatever was copied lands on the page (a picture, a
 * table, or text); the context menu's place and the box to paste into where the clipboard
 * cannot be read; tables copied or saved; the selection copied as itself or as a picture.
 */
export function useEditorClipboard(
  engine: Engine,
  say: Say,
  selectionRef: RefObject<SelectionInfo | null>,
  title: string,
) {
  /** Where the context menu is showing (and the paste box pastes to); null when not. */
  const [pasteAt, setPasteAt] = useState<MenuAt | null>(null);
  const pasteAtRef = useRef(pasteAt);
  pasteAtRef.current = pasteAt;
  /** The clipboard could not be read: a box to paste into with the phone's own menu. */
  const [pasteBox, setPasteBox] = useState(false);
  const pasteDataRef = useRef<((data: Pasted, at?: { x: number; y: number }) => void) | null>(null);

  /** A table brought in: on the page, selected, and a word about what came across. */
  const placeTable = (table: ImportedTable | null, at?: { x: number; y: number }) => {
    if (!table) return say('No table found there');
    const el = engine.insertTable(table, at);
    if (!el) return say('That table was empty');
    const size = `${el.rows.length} × ${el.colWidths.length}`;
    say(table.truncated ? `Table added (${size}); the rest was too large to bring in` : `Table added: ${size}`);
  };

  const closePaste = () => {
    setPasteAt(null);
    setPasteBox(false);
    engine.dismissPasteMenu();
  };

  /** Whatever was copied, on the page: a picture, a table, or else the text in a text box. */
  const pasteData = (data: Pasted, at?: { x: number; y: number }) => {
    closePaste();
    if (data.image) {
      void addImage(engine, data.image, at).then(
        () => say('Picture added', 2000),
        (err) => {
          console.error('Could not add the picture', err);
          say('That picture could not be added');
        },
      );
      return;
    }
    const table = parseClipboardTable(data.html, data.text);
    if (table) return placeTable(table, at);
    const text = data.text ?? (data.html ? htmlText(data.html) : '');
    if (text.trim() && engine.insertText(text, at)) return say('Text added', 2000);
    say('Nothing to paste. Copy some text, a table or a picture first.');
  };

  pasteDataRef.current = pasteData;

  /** Phones have no paste key on a canvas: read the clipboard when asked, or offer a box. */
  const pasteFromClipboard = async (at?: { x: number; y: number }) => {
    try {
      const data = await readClipboard();
      // Things copied here come back as themselves.
      const own = stashFor(data.text);
      if (own) {
        closePaste();
        return engine.pasteElements(own, at);
      }
      if (isEmpty(data)) {
        closePaste();
        return say('Nothing to paste. Copy some text, a table or a picture first.');
      }
      pasteData(data, at);
    } catch (err) {
      // Not allowed to read it: the phone's own Paste works in a box.
      console.info('Clipboard not readable here; offering a paste box', err);
      setPasteAt(at ? { onObject: false, ...at } : pasteAtRef.current);
      setPasteBox(true);
    }
  };

  /** Copy the selected table so it pastes into Notion, Sheets or Docs as a table. */
  const copyTable = async () => {
    const t = engine.selectedTable();
    if (!t) return;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([toHTML(t)], { type: 'text/html' }),
            'text/plain': new Blob([toTSV(t)], { type: 'text/plain' }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(toTSV(t));
      }
      say('Table copied');
    } catch (err) {
      console.error('Could not copy the table', err);
      say('The table could not be copied here');
    }
  };

  /** Save the selected table as CSV or Markdown. */
  const saveTable = async (kind: 'csv' | 'md') => {
    const t = engine.selectedTable();
    if (!t) return;
    const text = kind === 'csv' ? '﻿' + toCSV(t) : toMarkdown(t) + '\n';
    const blob = new Blob([text], { type: kind === 'csv' ? 'text/csv' : 'text/markdown' });
    const base = `${title || DEFAULT_TITLE} table`;
    try {
      const done = await saveFile(fileName(base, kind), blob);
      if (done === 'saved') say(kind === 'csv' ? 'Saved as CSV' : 'Saved as Markdown');
    } catch (err) {
      // Some places only accept some kinds of file: a .txt still opens anywhere.
      if ((err as { code?: string } | null)?.code === 'rejected_extension') {
        await saveFile(fileName(base, `${kind}.txt`), blob);
        say(`Saved as .${kind}.txt: rename it to .${kind} to open it as a table`, 5000);
      } else {
        console.error('Could not save the table', err);
        say('The table could not be saved');
      }
    }
  };

  /** Copy the selection from the menu: through the page's own copy, else the clipboard. */
  const copyFromMenu = (cut: boolean) => {
    let done = false;
    try {
      done = document.execCommand('copy');
    } catch {
      done = false;
    }
    if (!done) {
      const text = engine.copySelection(false);
      if (text !== null) void navigator.clipboard?.writeText(text).catch(() => undefined);
    }
    if (cut && !selectionRef.current?.locked) engine.deleteSelection();
  };

  /** The selection as a picture on the clipboard, to paste into other apps. */
  const copyPicture = () => {
    const els = engine.selectedElements();
    if (els.length === 0) return;
    const blob = exportNote('png', {
      elements: els,
      paper: engine.currentPaper(),
      withPaper: false,
      image: engine.loadedImage,
      assetBlob: getAsset,
    }).then((b) => b ?? new Blob());
    try {
      void navigator.clipboard
        .write([new ClipboardItem({ 'image/png': blob })])
        .then(() => say('Copied as a picture', 2000))
        .catch(() => say('Pictures cannot be copied here'));
    } catch {
      say('Pictures cannot be copied here');
    }
  };

  return {
    pasteAt,
    setPasteAt,
    pasteAtRef,
    pasteBox,
    setPasteBox,
    pasteDataRef,
    placeTable,
    closePaste,
    pasteData,
    pasteFromClipboard,
    copyTable,
    saveTable,
    copyFromMenu,
    copyPicture,
  };
}
