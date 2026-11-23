import { useState } from 'react';

export function NameForm({
  label,
  initial,
  submit,
  onSubmit,
}: {
  label: string;
  initial: string;
  submit: string;
  onSubmit(name: string): void;
}) {
  const [value, setValue] = useState(initial);
  const name = value.trim();
  return (
    <form
      className="name-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (name) onSubmit(name);
      }}
    >
      <input
        className="field field--boxed"
        aria-label={label}
        placeholder={label}
        value={value}
        maxLength={80}
        autoFocus
        enterKeyHint="done"
        onFocus={(e) => e.target.select()}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="submit" className="solid-button" disabled={!name}>
        {submit}
      </button>
    </form>
  );
}
