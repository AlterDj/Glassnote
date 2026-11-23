import { useEffect, useRef } from 'react';
import { fromPasteEvent, isEmpty, type Pasted } from '../paste';

/**
 * When the page may not read the clipboard itself, the phone's own Paste still works in a
 * box: press and hold in it, choose Paste, and what lands is put on the page.
 */
export function PasteBox({ onPaste, onClose }: { onPaste(data: Pasted): void; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  // Some keyboards paste by typing it in (their clipboard strip) rather than a paste event.
  const onInput = (e: React.FormEvent<HTMLDivElement>) => {
    const native = e.nativeEvent as InputEvent;
    const el = e.currentTarget;
    const typedOne = native.inputType === 'insertText' && (native.data?.length ?? 0) <= 1;
    if (typedOne) return;
    const html = el.innerHTML;
    const text = el.innerText;
    if (!text.trim() && !el.querySelector('img')) return;
    const img = el.querySelector('img');
    if (img?.src.startsWith('data:')) {
      void fetch(img.src)
        .then((r) => r.blob())
        .then((image) => onPaste({ image }));
      return;
    }
    onPaste({ image: null, html, text });
  };
  return (
    <div className="paste-box glass" role="dialog" aria-label="Paste">
      <p className="paste-box__hint">Press and hold in the box, then choose Paste.</p>
      <div
        ref={box}
        className="paste-box__field"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="Paste here"
        aria-multiline="true"
        onPaste={(e) => {
          e.preventDefault();
          const data = fromPasteEvent(e.clipboardData);
          if (isEmpty(data)) return;
          onPaste(data);
        }}
        onInput={onInput}
      />
      <div className="paste-box__foot">
        <button type="button" className="soft-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}
