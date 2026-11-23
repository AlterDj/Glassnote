import { STICKY_TEXT_SIZES, TEXT_FONTS, type TextFont } from '@/engine/text';
import type { Arrowhead, PenKind, SceneElement, StickySize } from '@/engine/types';
import { FontGlyph } from '../inkControls';
import { type IconOption } from '@/components/ui/IconButtons';
import { AddKindIcon } from '@/components/ui/icons';
import type { AlignHow } from '@/engine/arrange';
import { SHAPE_KINDS, TEXT_FONT_OPTIONS, TEXT_SIZES, TEXT_WEIGHTS, type AddKind } from '../../tools';

/** Quick sizes for each pen, thin to bold; the slider below gives every size between. */
export const PEN_SIZES: Record<PenKind, number[]> = {
  fountain: [2, 3, 5, 7],
  fineliner: [1.5, 2, 3, 4.5],
  pencil: [1.5, 2.5, 4, 5.5],
  marker: [6, 9, 14, 20],
  highlighter: [14, 20, 28, 38],
};

export const SHAPE_SIZES = [1.5, 2.5, 4, 6];

export const ERASER_SIZES = [8, 14, 22, 32];

/** How thick each quick size looks on its button. */
export const GLYPH_WIDTHS = [1.6, 2.6, 4, 5.6];

export const SIZE_NAMES = ['Thin', 'Medium', 'Bold', 'Extra bold'];

export const ADD_LABELS: Record<AddKind, string> = {
  sticky: 'Sticky note',
  text: 'Text',
  table: 'Table',
  rect: 'Rectangle',
  diamond: 'Diamond',
  ellipse: 'Ellipse',
  triangle: 'Triangle',
  line: 'Line',
  arrow: 'Arrow',
};

export const KIND_NAMES: Record<SceneElement['type'], string> = {
  stroke: 'Ink',
  shape: 'Shape',
  text: 'Text',
  sticky: 'Sticky note',
  image: 'Picture',
  table: 'Table',
  frame: 'Frame',
};

export const FONT_OPTIONS: IconOption<TextFont>[] = TEXT_FONT_OPTIONS.map((o) => ({
  value: o.value,
  label: o.label,
  icon: <FontGlyph family={TEXT_FONTS[o.value].family} scale={TEXT_FONTS[o.value].scale} />,
}));

export const TEXT_SIZE_OPTIONS: IconOption<string>[] = TEXT_SIZES.map((o) => ({
  value: o.value,
  label: `Size ${o.label}`,
  icon: <FontGlyph family="inherit" weight={650} text={o.label} scale={0.82} />,
}));

export const WEIGHT_OPTIONS: IconOption<string>[] = TEXT_WEIGHTS.map((o) => ({
  value: o.value,
  label: o.label,
  icon: <FontGlyph family="inherit" weight={Number(o.value)} text="B" />,
}));

export const SHAPE_OPTIONS: IconOption<AddKind>[] = SHAPE_KINDS.map((k) => ({
  value: k,
  label: ADD_LABELS[k],
  icon: <AddKindIcon kind={k} />,
}));

export const HEADS: Arrowhead[] = ['none', 'arrow', 'triangle', 'dot', 'bar'];

export const ALIGNS: [AlignHow, string][] = [
  ['left', 'Align left'],
  ['centerX', 'Centre across'],
  ['right', 'Align right'],
  ['top', 'Align top'],
  ['centerY', 'Centre down'],
  ['bottom', 'Align bottom'],
];

export const HEAD_NAMES: Record<Arrowhead, string> = {
  none: 'No end',
  arrow: 'Arrow',
  triangle: 'Triangle',
  dot: 'Dot',
  bar: 'Bar',
};

export const OPACITIES = [100, 80, 60, 40, 20];

export const TABLE_SIZES = [
  { value: '12', label: 'S' },
  { value: '15', label: 'M' },
  { value: '20', label: 'L' },
  { value: '26', label: 'XL' },
];

export const NOTE_TEXT = [
  { value: 'auto', label: 'Fit' },
  ...STICKY_TEXT_SIZES.map((v, i) => ({ value: String(v), label: ['S', 'M', 'L'][i] })),
];

export const NOTE_SIZES: { value: StickySize; label: string }[] = [
  { value: 'S', label: 'S' },
  { value: 'M', label: 'M' },
  { value: 'L', label: 'L' },
  { value: 'wide', label: 'Wide' },
];

export const letters = <T extends string>(o: { value: T; label: string }, name: string): IconOption<T> => ({
  value: o.value,
  label: `${name} ${o.label}`,
  icon: <FontGlyph family="inherit" weight={650} text={o.label} scale={o.label.length > 2 ? 0.62 : 0.82} />,
});
