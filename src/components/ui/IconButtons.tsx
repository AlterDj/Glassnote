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
}: {
  label: string;
  options: IconOption<T>[];
  /** The chosen one; '' when nothing (or a mix) is chosen. */
  value: T | '';
  onChange(value: T): void;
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
}: {
  label: string;
  icon: ReactNode;
  on: boolean;
  onChange(on: boolean): void;
}) {
  return (
    <button
      type="button"
      className="icon-choice__item"
      aria-pressed={on}
      aria-label={label}
      data-tip={label}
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
