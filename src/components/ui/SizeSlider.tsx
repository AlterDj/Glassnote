import { useId } from 'react';

/** A labelled slider for a size or amount, with its value shown beside it. */
export function SizeSlider({
  label,
  value,
  min,
  max,
  step = 0.5,
  hideLabel = false,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** The name is for screen readers only (the row above already says what this is). */
  hideLabel?: boolean;
  onChange(value: number): void;
}) {
  const id = useId();
  return (
    <div className={hideLabel ? 'slider slider--bare' : 'slider'}>
      <label className={hideLabel ? 'visually-hidden' : 'slider__label'} htmlFor={id}>
        {label}
      </label>
      <span className="slider__track">
        <span className="slider__wedge" />
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </span>
      <output className="slider__value" htmlFor={id}>
        {Number.isInteger(value) ? value : value.toFixed(1)}
      </output>
    </div>
  );
}
