import { PENS } from '@/engine/pens';
import { type TextFont } from '@/engine/text';
import type { Arrowhead, Dash, FillStyle, PenKind, StickySize, TextAlign } from '@/engine/types';
import { FontGlyph } from '../inkControls';
import { IconChoice, IconToggle } from '@/components/ui';
import { PenIcon } from '@/components/ui/icons';
import { FILL_COLORS, INK_COLORS, STICKY_COLORS } from '@/constants/palettes';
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
  ConnectIcon,
  HeadIcon,
  RouteElbowIcon,
  RouteStraightIcon,
  VAlignMiddleIcon,
  VAlignTopIcon,
} from './styleIcons';
import type { StylePatch } from '@/engine/style';
import { MARK_KEYS, type MarkKey } from '@/engine/richText';
import { BLOCK_BUTTONS, MarkIcon, MARK_NAMES, TONE_NAMES } from './FormatBar';
import {
  CALLOUT_ICONS,
  CALLOUT_TONES,
  TONE_FILL,
  type BlockKind,
  type CalloutIcon,
  type CalloutTone,
} from '@/engine/blocks';
import { WRITING_PENS } from '../../tools';
import {
  PEN_SIZES,
  SHAPE_SIZES,
  FONT_OPTIONS,
  TEXT_SIZE_OPTIONS,
  WEIGHT_OPTIONS,
  HEADS,
  HEAD_NAMES,
  OPACITIES,
  TABLE_SIZES,
  NOTE_TEXT,
  NOTE_SIZES,
  letters,
} from './options';
import { Section, ColourRow, PresetRow } from './rows';

/** What a look has, for the sections that show it. */
export interface Look {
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
  /** The paragraph kind the text shares: null when plain, absent when mixed. */
  block?: BlockKind | null;
  calloutIcon?: CalloutIcon;
  calloutTone?: CalloutTone;
  /** Which way the paper is, for showing callout tints as they will look. */
  dark?: boolean;
  route?: 'straight' | 'elbow';
  /** The line tool: whether its ends attach to what they are drawn on. */
  connect?: boolean;
}

/** Which sections to show. */
export interface Parts {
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
  /** Lists, to-dos, quotes and callouts: every paragraph, or the ones at the caret while typing. */
  blocks?: boolean;
  /** Lines and arrows: straight or right-angled. */
  route?: boolean;
  /** The line tool: Connect, attaching its ends to shapes, notes, text and pictures. */
  connect?: boolean;
}

interface SectionProps {
  look: Look;
  parts: Parts;
  apply(p: StylePatch): void;
}

/** Colour, note colour, background and fill. */
function ColourSections({ look, parts, apply }: SectionProps) {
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
    </>
  );
}

/** The pen, stroke width and style, edges and arrowheads. */
function StrokeSections({ look, parts, apply }: SectionProps) {
  return (
    <>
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
      {parts.route && (
        <Section label="Route">
          <IconChoice
            label="Route"
            value={look.route ?? ''}
            options={[
              { value: 'straight', label: 'Straight', icon: <RouteStraightIcon /> },
              { value: 'elbow', label: 'Elbow', icon: <RouteElbowIcon /> },
            ]}
            onChange={(route) => apply({ route })}
          />
        </Section>
      )}
      {parts.connect && (
        <Section label="Connect">
          <div className="icon-choice">
            <IconToggle
              label="Connect to shapes: ends attach to what they are drawn on, and follow it"
              icon={<ConnectIcon />}
              on={!!look.connect}
              onChange={(connect) => apply({ connect })}
            />
          </div>
        </Section>
      )}
    </>
  );
}

/** Font, text size and style, weight, alignment and note size. */
function TextSections({ look, parts, apply }: SectionProps) {
  return (
    <>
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
      {parts.blocks && (
        <Section label="Paragraph">
          <div className="icon-choice">
            {BLOCK_BUTTONS.map((b) => (
              <IconToggle
                key={b.kind}
                label={b.name}
                icon={b.icon}
                on={look.block === b.kind}
                keepFocus
                onChange={() => apply({ block: look.block === b.kind ? 'plain' : b.kind })}
              />
            ))}
          </div>
        </Section>
      )}
      {parts.blocks && look.block === 'callout' && (
        <Section label="Callout">
          <IconChoice
            label="Callout icon"
            value={look.calloutIcon ?? ''}
            keepFocus
            options={CALLOUT_ICONS.map((icon) => ({
              value: icon,
              label: icon,
              icon: <span className="props__emoji">{icon}</span>,
            }))}
            onChange={(icon) => apply({ callout: { icon } })}
          />
          <div className="swatches props__tones" role="radiogroup" aria-label="Callout colour">
            {CALLOUT_TONES.map((tone) => (
              <button
                key={tone}
                type="button"
                role="radio"
                className="swatch"
                aria-label={TONE_NAMES[tone]}
                aria-checked={look.calloutTone === tone}
                title={TONE_NAMES[tone]}
                style={{ background: TONE_FILL[tone][look.dark ? 'dark' : 'light'] }}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => apply({ callout: { tone } })}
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
    </>
  );
}

/**
 * The style sections, in Excalidraw's order: stroke, background, fill, width, stroke
 * style, edges, arrowheads, font, size, align, opacity. Shared by the tools (where a
 * choice sets how new things look) and the selection (where it restyles them).
 */
export function StyleSections({ look, parts, apply }: SectionProps) {
  return (
    <>
      <ColourSections look={look} parts={parts} apply={apply} />
      <StrokeSections look={look} parts={parts} apply={apply} />
      <TextSections look={look} parts={parts} apply={apply} />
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
