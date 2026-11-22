import { useRef, useState } from 'react';
import { formatCode } from '@/features/handoff/seal';

/** Where a keyboard is likely, the field is ready to type into at once. */
const keyboardLikely = () => {
  try {
    return matchMedia('(pointer: fine)').matches;
  } catch {
    return false;
  }
};

/**
 * Typing a code from the other device: tidied as it is typed (or pasted, link and all),
 * and used as soon as it is whole and correct; a typo is pointed out instead.
 */
export function CodeField({
  label,
  onCode,
  focus = keyboardLikely(),
}: {
  label: string;
  onCode(code: string): void;
  focus?: boolean;
}) {
  const [text, setText] = useState('');
  /** The last code handed on, so a finished code is used once (Connect tries again). */
  const used = useRef('');
  const code = formatCode(text);

  const take = (value: string) => {
    const next = formatCode(value);
    setText(next.text);
    if (next.valid && next.text !== used.current) {
      used.current = next.text;
      onCode(next.text);
    }
  };

  return (
    <form
      className="handoff__type"
      onSubmit={(e) => {
        e.preventDefault();
        if (!code.valid) return;
        used.current = code.text;
        onCode(code.text);
      }}
    >
      <label className="handoff__type-label" htmlFor="handoff-code">
        {label}
      </label>
      <div className="handoff__type-row">
        <input
          id="handoff-code"
          aria-label="Code from the other device"
          aria-invalid={code.complete && !code.valid}
          placeholder="XXXX-XXXX-XXXX-XXXX-X"
          value={text}
          autoFocus={focus}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          enterKeyHint="go"
          onChange={(e) => take(e.target.value)}
        />
        <button type="submit" className="solid-button" disabled={!code.valid}>
          Connect
        </button>
      </div>
      {code.complete && !code.valid && (
        <p className="handoff__typo">That code has a typo. Check the letters against the other screen.</p>
      )}
    </form>
  );
}
