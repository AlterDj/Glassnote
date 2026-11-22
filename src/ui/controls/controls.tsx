import { useContext, useEffect, useId, useRef, type ReactNode } from 'react';
import { strokePathData } from '../../engine/ink/outline';
import { resolveColor } from '../../engine/pens';
import { paintStroke } from '../../engine/render/paint';
import type { PenKind } from '../../engine/types';
import type { NamedColor } from '@/constants/palettes';
import { SurfaceDark } from '../surface';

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
