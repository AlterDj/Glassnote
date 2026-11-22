import { motion } from 'motion/react';
import { useContext, useEffect, useId, useRef, type ReactNode } from 'react';
import { strokePathData } from '../../engine/ink/outline';
import { resolveColor } from '../../engine/pens';
import { paintStroke } from '../../engine/render/paint';
import type { PenKind } from '../../engine/types';
import type { NamedColor } from '../palette';
import { SurfaceDark } from '../surface';

export const SPRING = { type: 'spring', stiffness: 520, damping: 36 } as const;

/** A wavy test line, pressed harder in the middle the way a real stroke swells. */
function samplePoints(width: number, height: number, size: number): number[] {
  const margin = Math.max(8, size / 2 + 5);
  const amp = Math.max(0, Math.min(height * 0.24, (height - size) / 2 - 3));
  const points: number[] = [];
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    points.push(
      margin + t * (width - margin * 2),
      height / 2 + Math.sin(t * Math.PI * 2.5) * amp,
      0.22 + 0.62 * Math.sin(t * Math.PI),
    );
  }
  return points;
}

/** A line drawn by the real ink engine, so what you pick is exactly what you get. */
export function StrokeSample({
  pen,
  color,
  size,
  width = 124,
  height = 40,
}: {
  pen: PenKind;
  color: string;
  size: number;
  width?: number;
  height?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dark = useContext(SurfaceDark);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const points = samplePoints(width, height, size);
    paintStroke(ctx, { pen, color }, new Path2D(strokePathData({ pen, size, points })), dark);
  }, [pen, color, size, width, height, dark]);

  return <canvas ref={ref} style={{ width, height }} aria-hidden="true" />;
}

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

export function Swatches({
  label,
  colors,
  value,
  onPick,
  children,
}: {
  label: string;
  colors: NamedColor[];
  value: string;
  onPick(color: string): void;
  children?: ReactNode;
}) {
  const dark = useContext(SurfaceDark);
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {colors.map((c) => (
        <button
          key={c.color}
          type="button"
          role="radio"
          className="swatch"
          aria-checked={c.color === value}
          aria-label={c.label}
          style={{ background: resolveColor(c.color, dark) }}
          onClick={() => onPick(c.color)}
        />
      ))}
      {children}
    </div>
  );
}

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

/** A line as thick as a size, for picking sizes by eye. */
export function SizeGlyph({ width }: { width: number }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14" stroke="currentColor" strokeWidth={width} strokeLinecap="round" />
    </svg>
  );
}

/** "Aa" in a font, at a weight: fonts and weights are picked by how they look. */
export function FontGlyph({
  family,
  weight = 500,
  text = 'Aa',
  scale = 1,
}: {
  family: string;
  weight?: number;
  text?: string;
  scale?: number;
}) {
  return (
    <span
      className="font-glyph"
      aria-hidden="true"
      style={{ fontFamily: family, fontWeight: weight, fontSize: `${16 * scale}px` }}
    >
      {text}
    </span>
  );
}
