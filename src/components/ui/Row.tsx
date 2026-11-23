import type { ReactNode } from 'react';

interface RowProps {
  icon: ReactNode;
  label: string;
  /** Deleting or otherwise final: shown in red. */
  danger?: boolean;
  onPress(): void;
  /** Anything after the label, such as a check mark. */
  children?: ReactNode;
}

/** One choice in a list of rows (inside `.rows`): an icon and what it does. */
export function Row({ icon, label, danger, onPress, children }: RowProps) {
  return (
    <button type="button" className={danger ? 'row row--danger' : 'row'} onClick={onPress}>
      {icon}
      <span className="row__label">{label}</span>
      {children}
    </button>
  );
}

interface SwitchRowProps {
  label: string;
  /** A smaller line under the label, saying what it does. */
  note?: string;
  value: boolean;
  onChange(value: boolean): void;
}

/** A row with an on/off switch. */
export function SwitchRow({ label, note, value, onChange }: SwitchRowProps) {
  return (
    <button
      type="button"
      role="switch"
      className="row row--switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
    >
      <span className="row__label">
        {label}
        {note && <small>{note}</small>}
      </span>
      <span className="switch" aria-hidden="true" />
    </button>
  );
}
