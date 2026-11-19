import type { LineSpacing, Orientation, PageFlow, PageSize, PageTemplate } from '../../engine/pageSetup';

export const PAGE_SIZE_OPTIONS: { value: PageSize; label: string }[] = [
  { value: 'A5', label: 'A5' },
  { value: 'A4', label: 'A4' },
  { value: 'A3', label: 'A3' },
  { value: 'Letter', label: 'Letter' },
];

export const ORIENTATION_OPTIONS: { value: Orientation; label: string }[] = [
  { value: 'portrait', label: 'Portrait' },
  { value: 'landscape', label: 'Landscape' },
];

export const SPACING_OPTIONS: { value: LineSpacing; label: string }[] = [
  { value: 'narrow', label: 'Narrow' },
  { value: 'college', label: 'College' },
  { value: 'wide', label: 'Wide' },
];

export const TEMPLATE_OPTIONS: { value: PageTemplate; label: string }[] = [
  { value: 'plain', label: 'Plain' },
  { value: 'cornell', label: 'Cornell' },
];

export const FLOW_OPTIONS: { value: PageFlow; label: string }[] = [
  { value: 'scroll', label: 'Scroll' },
  { value: 'flip', label: 'Flip' },
];

export const STYLE_OPTIONS: { value: 'ruled' | 'grid' | 'dots' | 'blank'; label: string }[] = [
  { value: 'ruled', label: 'Ruled' },
  { value: 'grid', label: 'Grid' },
  { value: 'dots', label: 'Dots' },
  { value: 'blank', label: 'Blank' },
];
