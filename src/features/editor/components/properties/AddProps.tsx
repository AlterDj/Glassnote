import type { ShapeStyle, StickySize, TextAlign } from '@/engine/types';
import { IconChoice, SizeSlider } from '@/components/ui';
import { TableSizePicker } from '../EditorSheets';
import { isShapeKind, useTools } from '../../tools';
import { SHAPE_OPTIONS } from './options';
import { Section } from './rows';
import { StyleSections } from './StyleSections';

export function AddProps() {
  const t = useTools();
  if (t.addKind === 'table') {
    return (
      <Section label="Size">
        <TableSizePicker rows={t.tableRows ?? 3} cols={t.tableCols ?? 3} onPick={t.setTableSize} />
      </Section>
    );
  }
  if (t.addKind === 'sticky') {
    const n: { size: StickySize; weight: number; align: TextAlign; fontSize: number | null } = Object.assign(
      { size: 'M', weight: 450, align: 'left', fontSize: null },
      t.sticky,
    );
    return (
      <StyleSections
        look={{
          noteColor: t.stickyColor,
          font: t.stickyFont,
          noteSize: n.size,
          noteFontSize: n.fontSize,
          weight: n.weight,
          align: n.align,
        }}
        parts={{ noteColor: true, font: true, noteSize: true, textSize: 'note', weight: true, align: true }}
        apply={(p) => {
          if (p.noteColor) t.setStickyColor(p.noteColor);
          if (p.font) t.setStickyFont(p.font);
          const patch: Partial<typeof n> = {};
          if (p.noteSize) patch.size = p.noteSize;
          if (p.fontSize !== undefined) patch.fontSize = p.fontSize;
          if (p.weight) patch.weight = p.weight;
          if (p.align) patch.align = p.align;
          if (Object.keys(patch).length) t.setStickyStyle(patch);
        }}
      />
    );
  }
  if (t.addKind === 'text') {
    return (
      <StyleSections
        look={{
          color: t.penColor,
          font: t.textFont,
          fontSize: t.textSize,
          weight: t.textWeight,
          align: t.textAlign ?? 'left',
        }}
        parts={{ color: 'Colour', font: true, textSize: 'text', weight: true, align: true }}
        apply={(p) => {
          if (p.color) t.setPenColor(p.color);
          if (p.font) t.setTextFont(p.font);
          if (p.fontSize) t.setTextSize(p.fontSize);
          if (p.weight) t.setTextWeight(p.weight);
          if (p.align) t.setTextAlign(p.align);
        }}
      />
    );
  }
  const kind = isShapeKind(t.addKind) ? t.addKind : 'rect';
  const line = kind === 'line' || kind === 'arrow';
  const s = t.shapeStyle ?? {};
  return (
    <>
      <Section label="Shape">
        <IconChoice
          label="Shape"
          value={isShapeKind(t.addKind) ? t.addKind : ''}
          options={SHAPE_OPTIONS}
          onChange={t.setAddKind}
        />
      </Section>
      <StyleSections
        look={{
          color: t.penColor,
          fill: s.fill ?? null,
          fillStyle: s.fillStyle ?? 'solid',
          dash: s.dash ?? 'solid',
          round: !!s.round,
          startHead: s.startHead ?? 'none',
          endHead: s.endHead ?? (kind === 'arrow' ? 'arrow' : 'none'),
          size: t.shapeSize,
          opacity: s.opacity ?? 1,
          route: s.route ?? 'straight',
          connect: !!s.connect,
        }}
        parts={{
          color: 'Stroke',
          fill: !line,
          dash: true,
          edges: !line && kind !== 'ellipse',
          heads: line,
          route: line,
          connect: line,
          opacity: true,
        }}
        apply={(p) => {
          if (p.color) t.setPenColor(p.color);
          if (p.size) t.setShapeSize(p.size);
          const { color: _c, size: _s, fill, route, ...rest } = p;
          const patch: Partial<ShapeStyle> = { ...rest };
          if (fill !== undefined) patch.fill = fill ?? undefined;
          if (route !== undefined) patch.route = route === 'elbow' ? 'elbow' : undefined;
          if (Object.keys(patch).length) t.setShapeStyle(patch);
        }}
      />
      <SizeSlider label="Stroke width" hideLabel value={t.shapeSize} min={1} max={10} onChange={t.setShapeSize} />
    </>
  );
}
