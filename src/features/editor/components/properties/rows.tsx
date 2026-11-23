import { useState, type ReactNode } from 'react';
import { SizeSlider } from '@/components/ui/SizeSlider';
import { SizeGlyph, Swatches } from '../inkControls';
import { IconChoice } from '@/components/ui/IconButtons';
import { type NamedColor } from '@/constants/palettes';
import { ColorPicker } from '../ColorPicker';
import { GLYPH_WIDTHS, SIZE_NAMES } from './options';

export function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="props__section" aria-label={label}>
      <h3 className="props__label">{label}</h3>
      {children}
    </section>
  );
}

/** Quick sizes as lines of their thickness, and a slider for anything between. */
export function SizeRow({
  label,
  presets,
  value,
  min,
  max,
  step = 0.5,
  onChange,
}: {
  label: string;
  presets: number[];
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange(value: number): void;
}) {
  const at = presets.findIndex((p) => Math.abs(p - value) < 0.01);
  return (
    <Section label={label}>
      <IconChoice
        label={label}
        value={at >= 0 ? String(at) : ''}
        options={presets.map((_, i) => ({
          value: String(i),
          label: SIZE_NAMES[i],
          icon: <SizeGlyph width={GLYPH_WIDTHS[i]} />,
        }))}
        onChange={(v) => onChange(presets[Number(v)])}
      />
      <SizeSlider label={label} hideLabel value={value} min={min} max={max} step={step} onChange={onChange} />
    </Section>
  );
}

/** Colour swatches, "none" where it can be taken away, and more colours on demand. */
export function ColourRow({
  label,
  colors,
  value,
  onPick,
  mixed = false,
  none,
}: {
  label: string;
  colors: NamedColor[];
  value: string;
  onPick(color: string): void;
  /** Offer shades, a hex code and any colour as well as the palette. */
  mixed?: boolean;
  /** A "none" swatch, and whether it is the choice. */
  none?: { checked: boolean; pick(): void };
}) {
  const [more, setMore] = useState(false);
  const custom = !!value && !colors.some((c) => c.color === value);
  return (
    <Section label={label}>
      <Swatches label={label} colors={colors} value={value} onPick={onPick}>
        {none && (
          <button
            type="button"
            role="radio"
            className="swatch swatch--fill swatch--none"
            aria-checked={none.checked}
            aria-label="None"
            data-tip="None"
            onClick={none.pick}
          />
        )}
        {mixed && (
          <button
            type="button"
            className="swatch swatch--custom"
            data-checked={custom}
            aria-expanded={more}
            aria-label="More colours"
            data-tip="More colours"
            onClick={() => setMore((m) => !m)}
          />
        )}
      </Swatches>
      {mixed && more && <ColorPicker value={value} onPick={onPick} />}
    </Section>
  );
}

/** Quick sizes only: for a selection, where each choice is one undo step. */
export function PresetRow({
  label,
  presets,
  value,
  onChange,
}: {
  label: string;
  presets: number[];
  value?: number;
  onChange(v: number): void;
}) {
  const at = value === undefined ? -1 : presets.findIndex((p) => Math.abs(p - value) < 0.01);
  return (
    <Section label={label}>
      <IconChoice
        label={label}
        value={at >= 0 ? String(at) : ''}
        options={presets.map((_, i) => ({
          value: String(i),
          label: SIZE_NAMES[i],
          icon: <SizeGlyph width={GLYPH_WIDTHS[i]} />,
        }))}
        onChange={(v) => onChange(presets[Number(v)])}
      />
    </Section>
  );
}
