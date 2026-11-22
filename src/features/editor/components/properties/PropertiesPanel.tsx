import { motion } from 'motion/react';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Engine, SelectionInfo } from '@/engine/engine';
import { PENS } from '@/engine/pens';
import { STICKY_TEXT_SIZES, TEXT_FONTS, type TextFont } from '@/engine/text';
import type {
  Arrowhead,
  Dash,
  FillStyle,
  PenKind,
  SceneElement,
  ShapeStyle,
  StickySize,
  TextAlign,
} from '@/engine/types';
import { FontGlyph, SizeGlyph, SizeSlider, StrokeSample, Swatches } from '@/features/editor/components/inkControls';
import { IconAction, IconChoice, IconToggle, type IconOption } from '@/components/ui/IconButtons';
import { Segmented } from '@/components/ui/Segmented';
import { SPRING } from '@/components/ui/motion';
import {
  AddKindIcon,
  BackChevronIcon,
  BackIcon,
  BackwardIcon,
  CloseIcon,
  DuplicateIcon,
  ForwardIcon,
  FrontIcon,
  LettersIcon,
  LockIcon,
  NeatIcon,
  PasteIcon,
  PenIcon,
  PlusIcon,
  PreciseEraseIcon,
  RenameIcon,
  RulerIcon,
  ShareIcon,
  TrashIcon,
  UnlockIcon,
  WholeStrokeIcon,
} from '@/components/ui/icons';
import { FILL_COLORS, HIGHLIGHT_COLORS, INK_COLORS, STICKY_COLORS, type NamedColor } from '@/constants/palettes';
import { ColorPicker } from '@/features/editor/components/ColorPicker';
import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  DashDashedIcon,
  DashDottedIcon,
  DashSolidIcon,
  EdgeRoundIcon,
  EdgeSharpIcon,
  FillSoftIcon,
  FillSolidIcon,
  HeadIcon,
  StyleIcon,
  AlignIcon,
  DistributeIcon,
  FlipIcon,
  GroupIcon,
  TidyIcon,
  UngroupIcon,
  VAlignMiddleIcon,
  VAlignTopIcon,
} from './styleIcons';
import type { StylePatch } from '@/engine/style';
import type { AlignHow } from '@/engine/arrange';
import { MARK_KEYS, type MarkKey } from '@/engine/richText';
import { MarkIcon, MARK_NAMES } from './FormatBar';
import { TableSizePicker } from '@/features/editor/components/EditorSheets';
import { LETTER_LANGS, useSettings } from '@/features/settings/settings';
import {
  ERASER_MAX,
  ERASER_MIN,
  isShapeKind,
  SHAPE_KINDS,
  TEXT_FONT_OPTIONS,
  TEXT_SIZES,
  TEXT_WEIGHTS,
  useTools,
  WRITING_PENS,
  type AddKind,
} from '@/features/editor/tools';

/** Quick sizes for each pen, thin to bold; the slider below gives every size between. */
const PEN_SIZES: Record<PenKind, number[]> = {
  fountain: [2, 3, 5, 7],
  fineliner: [1.5, 2, 3, 4.5],
  pencil: [1.5, 2.5, 4, 5.5],
  marker: [6, 9, 14, 20],
  highlighter: [14, 20, 28, 38],
};
const SHAPE_SIZES = [1.5, 2.5, 4, 6];
const ERASER_SIZES = [8, 14, 22, 32];
/** How thick each quick size looks on its button. */
const GLYPH_WIDTHS = [1.6, 2.6, 4, 5.6];
const SIZE_NAMES = ['Thin', 'Medium', 'Bold', 'Extra bold'];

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

const KIND_NAMES: Record<SceneElement['type'], string> = {
  stroke: 'Ink',
  shape: 'Shape',
  text: 'Text',
  sticky: 'Sticky note',
  image: 'Picture',
  table: 'Table',
  frame: 'Frame',
};

const FONT_OPTIONS: IconOption<TextFont>[] = TEXT_FONT_OPTIONS.map((o) => ({
  value: o.value,
  label: o.label,
  icon: <FontGlyph family={TEXT_FONTS[o.value].family} scale={TEXT_FONTS[o.value].scale} />,
}));

const TEXT_SIZE_OPTIONS: IconOption<string>[] = TEXT_SIZES.map((o) => ({
  value: o.value,
  label: `Size ${o.label}`,
  icon: <FontGlyph family="inherit" weight={650} text={o.label} scale={0.82} />,
}));

const WEIGHT_OPTIONS: IconOption<string>[] = TEXT_WEIGHTS.map((o) => ({
  value: o.value,
  label: o.label,
  icon: <FontGlyph family="inherit" weight={Number(o.value)} text="B" />,
}));

const SHAPE_OPTIONS: IconOption<AddKind>[] = SHAPE_KINDS.map((k) => ({
  value: k,
  label: ADD_LABELS[k],
  icon: <AddKindIcon kind={k} />,
}));

/**
 * What the panel is about: the selection when there is one, else the tool in hand.
 * Null when there is nothing to set (the Hand, or Select with nothing picked).
 */
export function panelTitle(selection: SelectionInfo | null): string | null {
  if (selection) {
    if (selection.count === 1) return KIND_NAMES[selection.style.types[0]] ?? 'Selected';
    return `${selection.count} selected`;
  }
  const t = useTools.getState();
  switch (t.active) {
    case 'pen':
      return PENS[t.pen].label;
    case 'highlighter':
      return 'Highlighter';
    case 'eraser':
      return 'Eraser';
    case 'laser':
      return 'Laser pointer';
    case 'frame':
      return 'Frame';
    case 'add':
      return ADD_LABELS[t.addKind];
    default:
      return null;
  }
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="props__section" aria-label={label}>
      <h3 className="props__label">{label}</h3>
      {children}
    </section>
  );
}

/** Quick sizes as lines of their thickness, and a slider for anything between. */
function SizeRow({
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
function ColourRow({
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

/** Saved pens: tap one to pick it up; Replace puts the pen in hand into a slot. */
function Favourites() {
  const { favourites, saveFavourite, pickFavourite } = useTools();
  const [replacing, setReplacing] = useState(false);
  const saved = favourites.some(Boolean);
  return (
    <Section label="Favourites">
      <div className="props__favourites">
        {favourites.map((f, i) => (
          <button
            key={i}
            type="button"
            className="favourite"
            data-replacing={replacing}
            aria-label={
              !f
                ? `Save the pen in hand as favourite ${i + 1}`
                : replacing
                  ? `Put the pen in hand in favourite ${i + 1}`
                  : `Favourite ${i + 1}: ${PENS[f.pen].label}`
            }
            data-tip={!f ? 'Save the pen in hand' : replacing ? 'Put the pen in hand here' : PENS[f.pen].label}
            onClick={() => {
              if (!f || replacing) {
                saveFavourite(i);
                setReplacing(false);
              } else {
                pickFavourite(i);
              }
            }}
            // Right-click (or a long press) replaces a slot straight away.
            onContextMenu={(e) => {
              e.preventDefault();
              saveFavourite(i);
            }}
          >
            {f ? <StrokeSample pen={f.pen} color={f.color} size={f.size} width={50} height={24} /> : <PlusIcon />}
          </button>
        ))}
        {saved && (
          <IconToggle
            label="Replace a favourite with the pen in hand"
            icon={<RenameIcon />}
            on={replacing}
            onChange={setReplacing}
          />
        )}
      </div>
    </Section>
  );
}

/** Help with writing: tidier ink, writing as letters, and a ruler for straight lines. */
function WritingAids({ engine }: { engine: Engine }) {
  const { neat, neatLast, letters, lettersLang, set } = useSettings();
  const ruler = useSyncExternalStore(engine.subscribe, () => engine.getState().ruler);
  return (
    <Section label="Writing aids">
      <div className="icon-choice">
        <IconToggle
          label="Neat writing"
          icon={<NeatIcon />}
          on={neat !== 'off'}
          onChange={(on) => set({ neat: on ? neatLast : 'off' })}
        />
        <IconToggle
          label="Write as letters"
          icon={<LettersIcon />}
          on={letters}
          onChange={(on) => set({ letters: on })}
        />
        <IconToggle label="Ruler" icon={<RulerIcon />} on={ruler} onChange={() => engine.toggleRuler()} />
      </div>
      {letters && (
        <Segmented
          label="Language for letters"
          value={lettersLang}
          options={LETTER_LANGS}
          onChange={(lettersLang) => set({ lettersLang })}
        />
      )}
    </Section>
  );
}

function PenProps({ engine }: { engine: Engine }) {
  const t = useTools();
  const spec = PENS[t.pen];
  return (
    <>
      <Section label="Pen">
        <IconChoice
          label="Pen"
          value={t.pen}
          options={WRITING_PENS.map((k) => ({ value: k, label: PENS[k].label, icon: <PenIcon kind={k} /> }))}
          onChange={t.setPen}
        />
      </Section>
      <ColourRow label="Colour" colors={INK_COLORS} value={t.penColor} onPick={(c) => t.setPenColor(c)} mixed />
      <SizeRow
        label="Size"
        presets={PEN_SIZES[t.pen]}
        value={t.sizes[t.pen]}
        min={spec.minSize}
        max={spec.maxSize}
        onChange={(v) => t.setSize(t.pen, v)}
      />
      <Favourites />
      <WritingAids engine={engine} />
    </>
  );
}

function HighlighterProps({ engine }: { engine: Engine }) {
  const t = useTools();
  const spec = PENS.highlighter;
  const ruler = useSyncExternalStore(engine.subscribe, () => engine.getState().ruler);
  return (
    <>
      <ColourRow label="Colour" colors={HIGHLIGHT_COLORS} value={t.highlighterColor} onPick={t.setHighlighterColor} />
      <SizeRow
        label="Size"
        presets={PEN_SIZES.highlighter}
        value={t.sizes.highlighter}
        min={spec.minSize}
        max={spec.maxSize}
        step={1}
        onChange={(v) => t.setSize('highlighter', v)}
      />
      <Section label="Writing aids">
        <div className="icon-choice">
          <IconToggle label="Ruler" icon={<RulerIcon />} on={ruler} onChange={() => engine.toggleRuler()} />
        </div>
      </Section>
    </>
  );
}

function EraserProps() {
  const t = useTools();
  return (
    <>
      <Section label="Erases">
        <IconChoice
          label="Eraser type"
          value={t.eraserMode}
          options={[
            { value: 'stroke', label: 'Whole lines', icon: <WholeStrokeIcon /> },
            { value: 'precise', label: 'Only what it touches', icon: <PreciseEraseIcon /> },
          ]}
          onChange={t.setEraserMode}
        />
      </Section>
      <SizeRow
        label="Size"
        presets={ERASER_SIZES}
        value={t.eraserRadius}
        min={ERASER_MIN}
        max={ERASER_MAX}
        step={1}
        onChange={t.setEraserRadius}
      />
    </>
  );
}

/** What a look has, for the sections that show it. */
interface Look {
  color?: string;
  noteColor?: string;
  fill?: string | null;
  fillStyle?: FillStyle;
  dash?: Dash;
  round?: boolean;
  startHead?: Arrowhead;
  endHead?: Arrowhead;
  opacity?: number;
  size?: number;
  pen?: PenKind;
  font?: TextFont;
  fontSize?: number;
  noteFontSize?: number | null;
  weight?: number;
  align?: TextAlign;
  valign?: 'top' | 'middle';
  noteSize?: StickySize;
  marks?: Partial<Record<MarkKey, boolean>>;
}

/** Which sections to show. */
interface Parts {
  color?: string;
  noteColor?: boolean;
  fill?: boolean;
  dash?: boolean;
  edges?: boolean;
  heads?: boolean;
  shapeWidth?: boolean;
  ink?: boolean;
  font?: boolean;
  textSize?: 'text' | 'note' | 'table';
  weight?: boolean;
  align?: boolean;
  valign?: boolean;
  noteSize?: boolean;
  opacity?: boolean;
  /** Bold, italic, underline and strikethrough over the whole text. */
  marks?: boolean;
}

const HEADS: Arrowhead[] = ['none', 'arrow', 'triangle', 'dot', 'bar'];
const ALIGNS: [AlignHow, string][] = [
  ['left', 'Align left'],
  ['centerX', 'Centre across'],
  ['right', 'Align right'],
  ['top', 'Align top'],
  ['centerY', 'Centre down'],
  ['bottom', 'Align bottom'],
];
const HEAD_NAMES: Record<Arrowhead, string> = {
  none: 'No end',
  arrow: 'Arrow',
  triangle: 'Triangle',
  dot: 'Dot',
  bar: 'Bar',
};
const OPACITIES = [100, 80, 60, 40, 20];
const TABLE_SIZES = [
  { value: '12', label: 'S' },
  { value: '15', label: 'M' },
  { value: '20', label: 'L' },
  { value: '26', label: 'XL' },
];
const NOTE_TEXT = [
  { value: 'auto', label: 'Fit' },
  ...STICKY_TEXT_SIZES.map((v, i) => ({ value: String(v), label: ['S', 'M', 'L'][i] })),
];
const NOTE_SIZES: { value: StickySize; label: string }[] = [
  { value: 'S', label: 'S' },
  { value: 'M', label: 'M' },
  { value: 'L', label: 'L' },
  { value: 'wide', label: 'Wide' },
];
const letters = <T extends string>(o: { value: T; label: string }, name: string): IconOption<T> => ({
  value: o.value,
  label: `${name} ${o.label}`,
  icon: <FontGlyph family="inherit" weight={650} text={o.label} scale={o.label.length > 2 ? 0.62 : 0.82} />,
});

/**
 * The style sections, in Excalidraw's order: stroke, background, fill, width, stroke
 * style, edges, arrowheads, font, size, align, opacity. Shared by the tools (where a
 * choice sets how new things look) and the selection (where it restyles them).
 */
function StyleSections({ look, parts, apply }: { look: Look; parts: Parts; apply(p: StylePatch): void }) {
  return (
    <>
      {parts.color && (
        <ColourRow
          label={parts.color}
          colors={INK_COLORS}
          value={look.color ?? ''}
          onPick={(color) => apply({ color })}
          mixed
        />
      )}
      {parts.noteColor && (
        <ColourRow
          label="Note colour"
          colors={STICKY_COLORS}
          value={look.noteColor ?? ''}
          onPick={(noteColor) => apply({ noteColor })}
          mixed
        />
      )}
      {parts.fill && (
        <ColourRow
          label="Background"
          colors={FILL_COLORS}
          value={look.fill ?? ''}
          onPick={(fill) => apply({ fill })}
          none={{ checked: look.fill === null, pick: () => apply({ fill: null }) }}
          mixed
        />
      )}
      {parts.fill && look.fill && (
        <Section label="Fill">
          <IconChoice
            label="Fill"
            value={look.fillStyle ?? ''}
            options={[
              { value: 'solid', label: 'Solid', icon: <FillSolidIcon /> },
              { value: 'soft', label: 'See-through', icon: <FillSoftIcon /> },
            ]}
            onChange={(fillStyle) => apply({ fillStyle })}
          />
        </Section>
      )}
      {parts.ink && (
        <Section label="Pen">
          <IconChoice
            label="Pen"
            value={look.pen && look.pen !== 'highlighter' ? look.pen : ''}
            options={WRITING_PENS.map((k) => ({ value: k, label: PENS[k].label, icon: <PenIcon kind={k} /> }))}
            onChange={(pen) => apply({ pen })}
          />
        </Section>
      )}
      {(parts.shapeWidth || parts.ink) && (
        <PresetRow
          label="Stroke width"
          presets={parts.ink && look.pen ? PEN_SIZES[look.pen] : SHAPE_SIZES}
          value={look.size}
          onChange={(size) => apply({ size })}
        />
      )}
      {parts.dash && (
        <Section label="Stroke style">
          <IconChoice
            label="Stroke style"
            value={look.dash ?? ''}
            options={[
              { value: 'solid', label: 'Solid', icon: <DashSolidIcon /> },
              { value: 'dashed', label: 'Dashed', icon: <DashDashedIcon /> },
              { value: 'dotted', label: 'Dotted', icon: <DashDottedIcon /> },
            ]}
            onChange={(dash) => apply({ dash })}
          />
        </Section>
      )}
      {parts.edges && (
        <Section label="Edges">
          <IconChoice
            label="Edges"
            value={look.round === undefined ? '' : look.round ? 'round' : 'sharp'}
            options={[
              { value: 'sharp', label: 'Sharp', icon: <EdgeSharpIcon /> },
              { value: 'round', label: 'Round', icon: <EdgeRoundIcon /> },
            ]}
            onChange={(v) => apply({ round: v === 'round' })}
          />
        </Section>
      )}
      {parts.heads && (
        <Section label="Arrowheads">
          <IconChoice
            label="Start"
            value={look.startHead ?? ''}
            options={HEADS.map((h) => ({
              value: h,
              label: `Start: ${HEAD_NAMES[h]}`,
              icon: <HeadIcon kind={h} end={false} />,
            }))}
            onChange={(startHead) => apply({ startHead })}
          />
          <IconChoice
            label="End"
            value={look.endHead ?? ''}
            options={HEADS.map((h) => ({ value: h, label: `End: ${HEAD_NAMES[h]}`, icon: <HeadIcon kind={h} end /> }))}
            onChange={(endHead) => apply({ endHead })}
          />
        </Section>
      )}
      {parts.font && (
        <Section label="Font">
          <IconChoice
            label="Font"
            value={look.font ?? ''}
            options={FONT_OPTIONS}
            onChange={(font) => apply({ font })}
          />
        </Section>
      )}
      {parts.textSize === 'text' && (
        <Section label="Text size">
          <IconChoice
            label="Text size"
            value={look.fontSize !== undefined ? String(look.fontSize) : ''}
            options={TEXT_SIZE_OPTIONS}
            onChange={(v) => apply({ fontSize: Number(v) })}
          />
        </Section>
      )}
      {parts.textSize === 'table' && (
        <Section label="Text size">
          <IconChoice
            label="Text size"
            value={look.fontSize !== undefined ? String(look.fontSize) : ''}
            options={TABLE_SIZES.map((o) => letters(o, 'Size'))}
            onChange={(v) => apply({ fontSize: Number(v) })}
          />
        </Section>
      )}
      {parts.textSize === 'note' && (
        <Section label="Text size">
          <IconChoice
            label="Text size"
            value={
              look.noteFontSize === undefined ? '' : look.noteFontSize === null ? 'auto' : String(look.noteFontSize)
            }
            options={NOTE_TEXT.map((o) => letters(o, o.value === 'auto' ? 'Shrink to' : 'Size'))}
            onChange={(v) => apply({ fontSize: v === 'auto' ? null : Number(v) })}
          />
        </Section>
      )}
      {parts.marks && (
        <Section label="Text style">
          <div className="icon-choice">
            {MARK_KEYS.map((k) => (
              <IconToggle
                key={k}
                label={MARK_NAMES[k]}
                icon={<MarkIcon mark={k} />}
                on={look.marks?.[k] === true}
                onChange={() => apply({ mark: { key: k, on: look.marks?.[k] !== true } })}
              />
            ))}
          </div>
        </Section>
      )}
      {parts.weight && (
        <Section label="Weight">
          <IconChoice
            label="Weight"
            value={look.weight !== undefined ? String(look.weight) : ''}
            options={WEIGHT_OPTIONS}
            onChange={(v) => apply({ weight: Number(v) })}
          />
        </Section>
      )}
      {parts.align && (
        <Section label="Text align">
          <div className="props__pair">
            <IconChoice
              label="Align across"
              value={look.align ?? ''}
              options={[
                { value: 'left', label: 'Left', icon: <AlignLeftIcon /> },
                { value: 'center', label: 'Centre', icon: <AlignCenterIcon /> },
                { value: 'right', label: 'Right', icon: <AlignRightIcon /> },
              ]}
              onChange={(align) => apply({ align })}
            />
            {parts.valign && (
              <IconChoice
                label="Align down"
                value={look.valign ?? ''}
                options={[
                  { value: 'top', label: 'Top', icon: <VAlignTopIcon /> },
                  { value: 'middle', label: 'Middle', icon: <VAlignMiddleIcon /> },
                ]}
                onChange={(valign) => apply({ valign })}
              />
            )}
          </div>
        </Section>
      )}
      {parts.noteSize && (
        <Section label="Note size">
          <IconChoice
            label="Note size"
            value={look.noteSize ?? ''}
            options={NOTE_SIZES.map((o) => letters(o, 'Note'))}
            onChange={(noteSize) => apply({ noteSize })}
          />
        </Section>
      )}
      {parts.opacity && (
        <Section label="Opacity">
          <IconChoice
            label="Opacity"
            value={look.opacity !== undefined ? String(Math.round(look.opacity * 100)) : ''}
            options={OPACITIES.map((v) => ({
              value: String(v),
              label: `${v}%`,
              icon: <FontGlyph family="inherit" weight={600} text={String(v)} scale={0.66} />,
            }))}
            onChange={(v) => apply({ opacity: Number(v) / 100 })}
          />
        </Section>
      )}
    </>
  );
}

/** A frame: its name, exporting it, and taking it away (with or without what is in it). */
function FrameProps({
  engine,
  frame,
  onExport,
}: {
  engine: Engine;
  frame: { id: string; name: string };
  onExport?: () => void;
}) {
  const [name, setName] = useState(frame.name);
  useEffect(() => setName(frame.name), [frame.name]);
  return (
    <>
      <Section label="Name">
        <input
          className="props__input"
          aria-label="Frame name"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => engine.renameFrame(frame.id, name)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
      </Section>
      <Section label="Actions">
        <div className="icon-choice">
          {onExport && <IconAction label="Export this frame" icon={<ShareIcon />} onPress={onExport} />}
          <IconAction
            label="Duplicate with its contents"
            icon={<DuplicateIcon />}
            onPress={() => engine.duplicateSelection()}
          />
          <IconAction
            label="Remove the frame, keep its contents"
            icon={<UngroupIcon />}
            onPress={() => engine.removeFramesKeepContents()}
          />
          <IconAction label="Lock" icon={<LockIcon />} onPress={() => engine.setSelectionLocked(true)} />
          <IconAction
            label="Delete with its contents"
            icon={<TrashIcon />}
            danger
            onPress={() => engine.deleteSelection()}
          />
        </div>
      </Section>
    </>
  );
}

/** Quick sizes only: for a selection, where each choice is one undo step. */
function PresetRow({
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

function AddProps() {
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
        }}
        parts={{
          color: 'Stroke',
          fill: !line,
          dash: true,
          edges: !line && kind !== 'ellipse',
          heads: line,
          opacity: true,
        }}
        apply={(p) => {
          if (p.color) t.setPenColor(p.color);
          if (p.size) t.setShapeSize(p.size);
          const { color: _c, size: _s, fill, ...rest } = p;
          const patch: Partial<ShapeStyle> = { ...rest };
          if (fill !== undefined) patch.fill = fill ?? undefined;
          if (Object.keys(patch).length) t.setShapeStyle(patch);
        }}
      />
      <SizeSlider label="Stroke width" hideLabel value={t.shapeSize} min={1} max={10} onChange={t.setShapeSize} />
    </>
  );
}

function SelectionProps({
  engine,
  selection,
  onExport,
}: {
  engine: Engine;
  selection: SelectionInfo;
  onExport?: () => void;
}) {
  const { style } = selection;
  if (selection.frame && !selection.locked)
    return <FrameProps engine={engine} frame={selection.frame} onExport={onExport} />;
  if (selection.locked) {
    return (
      <Section label="Actions">
        <div className="icon-choice">
          <IconAction label="Unlock" icon={<UnlockIcon />} onPress={() => engine.setSelectionLocked(false)} />
        </div>
      </Section>
    );
  }
  const has = (k: SceneElement['type']) => style.types.includes(k);
  const closed = style.shapes.some((k) => k !== 'line' && k !== 'arrow');
  const lines = style.shapes.some((k) => k === 'line' || k === 'arrow');
  const roundable = style.shapes.some((k) => k !== 'line' && k !== 'arrow' && k !== 'ellipse') || has('image');
  const onlyShapes = style.types.every((k) => k === 'shape');
  const textual = has('text') || has('sticky') || has('table');
  return (
    <>
      <StyleSections
        look={style}
        parts={{
          color:
            has('stroke') || has('shape') || has('text') || has('table')
              ? onlyShapes
                ? 'Stroke'
                : 'Colour'
              : undefined,
          noteColor: has('sticky'),
          fill: closed,
          shapeWidth: has('shape') && !has('stroke'),
          ink: has('stroke') && !has('shape'),
          dash: has('shape'),
          edges: roundable,
          heads: lines,
          font: textual,
          textSize:
            style.types.length === 1
              ? ({ text: 'text', sticky: 'note', table: 'table' } as Record<string, Parts['textSize']>)[style.types[0]]
              : undefined,
          weight: (has('text') || has('sticky')) && !has('table'),
          marks: textual,
          align: (has('text') || has('sticky')) && !has('table'),
          valign: style.types.length === 1 && has('sticky'),
          noteSize: style.types.length === 1 && has('sticky'),
          opacity: true,
        }}
        apply={(p) => engine.setStyle(p)}
      />
      {(selection.units > 1 || selection.onPages) && (
        <Section label="Align">
          <div className="icon-choice">
            {ALIGNS.map(([how, label]) => (
              <IconAction
                key={how}
                label={label}
                icon={<AlignIcon how={how} />}
                onPress={() => engine.alignSelection(how)}
              />
            ))}
          </div>
        </Section>
      )}
      {selection.units > 2 && (
        <Section label="Spacing">
          <div className="icon-choice">
            <IconAction
              label="Even gaps across"
              icon={<DistributeIcon axis="x" />}
              onPress={() => engine.distributeSelection('x')}
            />
            <IconAction
              label="Even gaps down"
              icon={<DistributeIcon axis="y" />}
              onPress={() => engine.distributeSelection('y')}
            />
            <IconAction label="Tidy into a grid" icon={<TidyIcon />} onPress={() => engine.tidySelection()} />
          </div>
        </Section>
      )}
      <Section label="Layers">
        <div className="icon-choice">
          <IconAction label="To the back" icon={<BackIcon />} onPress={() => engine.sendToBack()} />
          <IconAction label="Back one" icon={<BackwardIcon />} onPress={() => engine.sendBackward()} />
          <IconAction label="Forward one" icon={<ForwardIcon />} onPress={() => engine.bringForward()} />
          <IconAction label="To the front" icon={<FrontIcon />} onPress={() => engine.bringToFront()} />
        </div>
      </Section>
      <Section label="Actions">
        <div className="icon-choice">
          <IconAction label="Duplicate" icon={<DuplicateIcon />} onPress={() => engine.duplicateSelection()} />
          {selection.units > 1 && (
            <IconAction label="Group" icon={<GroupIcon />} onPress={() => engine.groupSelection()} />
          )}
          {selection.grouped && (
            <IconAction label="Ungroup" icon={<UngroupIcon />} onPress={() => engine.ungroupSelection()} />
          )}
          <IconAction label="Flip across" icon={<FlipIcon axis="x" />} onPress={() => engine.flipSelection('x')} />
          <IconAction label="Flip down" icon={<FlipIcon axis="y" />} onPress={() => engine.flipSelection('y')} />
          <IconAction label="Copy style" icon={<StyleIcon />} onPress={() => engine.copyStyle()} />
          <IconAction
            label="Paste style"
            icon={<PasteIcon />}
            disabled={!engine.hasCopiedStyle()}
            onPress={() => engine.pasteStyle()}
          />
          <IconAction label="Lock" icon={<LockIcon />} onPress={() => engine.setSelectionLocked(true)} />
          <IconAction label="Delete" icon={<TrashIcon />} danger onPress={() => engine.deleteSelection()} />
        </div>
      </Section>
    </>
  );
}

/**
 * The properties panel, in the order Excalidraw uses: the settings of the tool in hand,
 * or of what is selected, as small labelled rows of icons. On roomy screens it stays
 * out (and can be folded away); on phones it opens on demand.
 */
export function PropertiesPanel({
  engine,
  selection,
  title,
  roomy,
  onClose,
  onExport,
}: {
  engine: Engine;
  selection: SelectionInfo | null;
  title: string;
  /** Open the export sheet (for a frame). */
  onExport?: () => void;
  /** A roomy screen: the panel is folded rather than closed. */
  roomy: boolean;
  onClose(): void;
}) {
  const t = useTools();
  let body: ReactNode;
  if (selection) body = <SelectionProps engine={engine} selection={selection} onExport={onExport} />;
  else if (t.active === 'pen') body = <PenProps engine={engine} />;
  else if (t.active === 'highlighter') body = <HighlighterProps engine={engine} />;
  else if (t.active === 'eraser') body = <EraserProps />;
  else if (t.active === 'add') body = <AddProps />;
  else if (t.active === 'laser')
    body = <p className="props__note">Points without writing: the trail fades and is never saved.</p>;
  else if (t.active === 'frame')
    body = (
      <p className="props__note">
        Drag out a frame. What lies in it moves with it, is cut at its edge, and can be exported on its own.
      </p>
    );

  return (
    <motion.aside
      className="props glass"
      aria-label={`${title} options`}
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -10, transition: { duration: 0.13 } }}
      transition={SPRING}
    >
      <header className="props__head">
        <span className="props__title">{title}</span>
        <button
          type="button"
          className="icon-button props__close"
          aria-label={roomy ? 'Fold the panel away' : 'Close the panel'}
          data-tip={roomy ? 'Fold away' : 'Close'}
          onClick={onClose}
        >
          {roomy ? <BackChevronIcon /> : <CloseIcon />}
        </button>
      </header>
      {body}
    </motion.aside>
  );
}
