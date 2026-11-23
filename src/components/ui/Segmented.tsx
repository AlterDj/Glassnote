import { motion } from 'motion/react';
import { useId } from 'react';
import { SPRING } from './motion';

/** One of a few choices, side by side; the chosen one sits on a sliding thumb. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange(value: T): void;
}) {
  const groupId = useId();
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.value === value && <motion.span className="segmented__thumb" layoutId={groupId} transition={SPRING} />}
          <span className="segmented__text">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
