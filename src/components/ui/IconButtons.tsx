import type { ReactNode } from 'react';

/** One choice among a few, shown as a row of icons; each says what it is on hover. */
export interface IconOption<T extends string> {
  value: T;
  label: string;
  icon: ReactNode;
}

export function IconChoice<T extends string>({
  label,
  options,
  value,
  onChange,
  keepFocus,
}: {
  label: string;
  options: IconOption<T>[];
  /** The chosen one; '' when nothing (or a mix) is chosen. */
  value: T | '';
  onChange(value: T): void;
  /** Pressing it leaves the focus (and the keyboard) where it is, in text being typed. */
  keepFocus?: boolean;
}) {
  return (
    <div className="icon-choice" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          className="icon-choice__item"
          aria-checked={o.value === value}
          aria-label={o.label}
          data-tip={o.label}
          onPointerDown={keepFocus ? (e) => e.preventDefault() : undefined}
          onClick={() => onChange(o.value)}
        >
          {o.icon}
        </button>
      ))}
    </div>
  );
}

/** A single icon that is on or off. */
export function IconToggle({
  label,
  icon,
  on,
  onChange,
  keepFocus,
}: {
  label: string;
  icon: ReactNode;
  on: boolean;
  onChange(on: boolean): void;
  /** Pressing it leaves the focus (and the keyboard) where it is, in text being typed. */
  keepFocus?: boolean;
}) {
  return (
    <button
      type="button"
      className="icon-choice__item"
      aria-pressed={on}
      aria-label={label}
      data-tip={label}
      onPointerDown={keepFocus ? (e) => e.preventDefault() : undefined}
      onClick={() => onChange(!on)}
    >
      {icon}
    </button>
  );
}

/** A plain icon button that does something once. */
export function IconAction({
  label,
  icon,
  onPress,
  danger,
  disabled,
}: {
  label: string;
  icon: ReactNode;
  onPress(): void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={danger ? 'icon-choice__item icon-choice__item--danger' : 'icon-choice__item'}
      aria-label={label}
      data-tip={label}
      disabled={disabled}
      onClick={onPress}
    >
      {icon}
    </button>
  );
}
