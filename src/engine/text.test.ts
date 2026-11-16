import { describe, expect, it } from 'vitest';
import { fitSticky, fontFor, measureTextBox, styleOf, type Measure } from './text';

describe('fonts for typed text', () => {
  it('keeps text written before fonts existed in the original Sans 450', () => {
    expect(styleOf({})).toEqual({ font: 'sans', weight: 450 });
    expect(fontFor(20)).toBe('450 20px "Instrument Sans Variable", system-ui, sans-serif');
  });

  it('draws each font at its own scale and weight', () => {
    expect(fontFor(20, { font: 'hand', weight: 700 })).toBe('700 25px "Caveat Variable", "Segoe Print", cursive');
    expect(fontFor(20, { font: 'mono', weight: 400 })).toMatch(/^400 18px "JetBrains Mono Variable"/);
  });

  it('measures and fits with the font of the text', () => {
    const seen: string[] = [];
    // A fake measure: monospace text is wider.
    const measure: Measure = (text, size, style) => {
      seen.push(style?.font ?? 'none');
      return text.length * size * (style?.font === 'mono' ? 0.6 : 0.5);
    };
    const sans = measureTextBox('hello', 20, measure, styleOf({}));
    const mono = measureTextBox('hello', 20, measure, { font: 'mono', weight: 400 });
    expect(mono.w).toBeGreaterThan(sans.w);
    fitSticky('a long sticky note text', 168, 168, measure, { font: 'hand', weight: 450 });
    expect(seen).toContain('hand');
  });
});
