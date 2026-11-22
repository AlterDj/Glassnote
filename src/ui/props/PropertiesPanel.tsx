import { motion } from 'motion/react';
import { useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Engine, SelectionInfo } from '../../engine/engine';
import { PENS, resolveColor } from '../../engine/pens';
import { TEXT_FONTS, type TextFont } from '../../engine/text';
import type { PenKind, SceneElement } from '../../engine/types';
import {
  FontGlyph,
  IconAction,
  IconChoice,
  IconToggle,
  Segmented,
  SizeGlyph,
  SizeSlider,
  SPRING,
  StrokeSample,
  Swatches,
  type IconOption,
} from '../controls/controls';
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
  PenIcon,
  PlusIcon,
  PreciseEraseIcon,
  RenameIcon,
  RulerIcon,
  TrashIcon,
  UnlockIcon,
  WholeStrokeIcon,
} from '../icons';
import { HIGHLIGHT_COLORS, INK_COLORS, STICKY_COLORS, type NamedColor } from '../palette';
import { TableSizePicker } from '../sheets/Sheets';
import { LETTER_LANGS, useSettings } from '../state/settings';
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
} from '../state/tools';
import { SurfaceDark } from '../surface';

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

const SHAPE_OPTIONS: IconOption<AddKind>[] = SHAPE_KINDS.map((k) => ({ value: k, label: ADD_LABELS[k], icon: <AddKindIcon kind={k} /> }));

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
        options={presets.map((_, i) => ({ value: String(i), label: SIZE_NAMES[i], icon: <SizeGlyph width={GLYPH_WIDTHS[i]} /> }))}
        onChange={(v) => onChange(presets[Number(v)])}
      />
      <SizeSlider label={label} hideLabel value={value} min={min} max={max} step={step} onChange={onChange} />
    </Section>
  );
}

/** Colour swatches, and (for inks) any colour mixed by hand, with the recent ones. */
function ColourRow({
  label,
  colors,
  value,
  onPick,
  mixed = false,
}: {
  label: string;
  colors: NamedColor[];
  value: string;
  onPick(color: string): void;
  /** Offer any colour as well as the palette. */
  mixed?: boolean;
}) {
  const dark = useContext(SurfaceDark);
  const { recentColors, rememberColor } = useTools();
  const custom = !!value && !colors.some((c) => c.color === value);
  return (
    <Section label={label}>
      <Swatches label={label} colors={colors} value={value} onPick={onPick} />
      {mixed && (
        <div className="swatch-row">
          <label className="swatch swatch--custom" data-checked={custom} data-tip="Any colour">
            <span className="visually-hidden">Choose any colour</span>
            <input
              type="color"
              value={value ? resolveColor(value, dark) : '#000000'}
              onChange={(e) => {
                rememberColor(e.target.value);
                onPick(e.target.value);
              }}
            />
          </label>
          {recentColors.map((c) => (
            <button
              key={c}
              type="button"
              className="swatch"
              aria-label={`Recent colour ${c}`}
              aria-pressed={c === value}
              style={{ background: c }}
              onClick={() => onPick(c)}
            />
          ))}
        </div>
      )}
    </Section>
  );
}

/** Saved pens: tap one to pick it up; Replace puts the pen in hand into a slot. */
function Favourites() {
  const { favourites, saveFavourite, useFavourite } = useTools();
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
                useFavourite(i);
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
          <IconToggle label="Replace a favourite with the pen in hand" icon={<RenameIcon />} on={replacing} onChange={setReplacing} />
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
        <IconToggle label="Neat writing" icon={<NeatIcon />} on={neat !== 'off'} onChange={(on) => set({ neat: on ? neatLast : 'off' })} />
        <IconToggle label="Write as letters" icon={<LettersIcon />} on={letters} onChange={(on) => set({ letters: on })} />
        <IconToggle label="Ruler" icon={<RulerIcon />} on={ruler} onChange={() => engine.toggleRuler()} />
      </div>
      {letters && (
        <Segmented label="Language for letters" value={lettersLang} options={LETTER_LANGS} onChange={(lettersLang) => set({ lettersLang })} />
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
      <SizeRow label="Size" presets={ERASER_SIZES} value={t.eraserRadius} min={ERASER_MIN} max={ERASER_MAX} step={1} onChange={t.setEraserRadius} />
    </>
  );
}

function AddProps() {
  const t = useTools();
  if (t.addKind === 'sticky') {
    return (
      <>
        <ColourRow label="Note colour" colors={STICKY_COLORS} value={t.stickyColor} onPick={t.setStickyColor} />
        <Section label="Font">
          <IconChoice label="Font" value={t.stickyFont} options={FONT_OPTIONS} onChange={t.setStickyFont} />
        </Section>
      </>
    );
  }
  if (t.addKind === 'text') {
    return (
      <>
        <ColourRow label="Colour" colors={INK_COLORS} value={t.penColor} onPick={(c) => t.setPenColor(c)} mixed />
        <Section label="Font">
          <IconChoice label="Font" value={t.textFont} options={FONT_OPTIONS} onChange={t.setTextFont} />
        </Section>
        <Section label="Text size">
          <IconChoice label="Text size" value={String(t.textSize)} options={TEXT_SIZE_OPTIONS} onChange={(v) => t.setTextSize(Number(v))} />
        </Section>
        <Section label="Weight">
          <IconChoice label="Weight" value={String(t.textWeight)} options={WEIGHT_OPTIONS} onChange={(v) => t.setTextWeight(Number(v))} />
        </Section>
      </>
    );
  }
  if (t.addKind === 'table') {
    return (
      <Section label="Size">
        <TableSizePicker rows={t.tableRows ?? 3} cols={t.tableCols ?? 3} onPick={t.setTableSize} />
      </Section>
    );
  }
  return (
    <>
      <Section label="Shape">
        <IconChoice label="Shape" value={isShapeKind(t.addKind) ? t.addKind : ''} options={SHAPE_OPTIONS} onChange={t.setAddKind} />
      </Section>
      <ColourRow label="Stroke" colors={INK_COLORS} value={t.penColor} onPick={(c) => t.setPenColor(c)} mixed />
      <SizeRow label="Stroke width" presets={SHAPE_SIZES} value={t.shapeSize} min={1} max={10} onChange={t.setShapeSize} />
    </>
  );
}

function SelectionProps({ engine, selection }: { engine: Engine; selection: SelectionInfo }) {
  const { style } = selection;
  if (selection.locked) {
    return (
      <Section label="Actions">
        <div className="icon-choice">
          <IconAction label="Unlock" icon={<UnlockIcon />} onPress={() => engine.setSelectionLocked(false)} />
        </div>
      </Section>
    );
  }
  const colourable = style.types.some((k) => k !== 'image');
  return (
    <>
      {colourable &&
        (selection.allSticky ? (
          <ColourRow label="Note colour" colors={STICKY_COLORS} value={style.color ?? ''} onPick={(c) => engine.recolorSelection(c)} />
        ) : (
          <ColourRow label="Colour" colors={INK_COLORS} value={style.color ?? ''} onPick={(c) => engine.recolorSelection(c)} mixed />
        ))}
      {selection.hasText && (
        <Section label="Font">
          <IconChoice label="Font" value={style.font ?? ''} options={FONT_OPTIONS} onChange={(font) => engine.setTextStyle({ font })} />
        </Section>
      )}
      {selection.hasTextBoxes && (
        <>
          <Section label="Text size">
            <IconChoice
              label="Text size"
              value={style.fontSize !== undefined ? String(style.fontSize) : ''}
              options={TEXT_SIZE_OPTIONS}
              onChange={(v) => engine.setTextStyle({ fontSize: Number(v) })}
            />
          </Section>
          <Section label="Weight">
            <IconChoice
              label="Weight"
              value={style.weight !== undefined ? String(style.weight) : ''}
              options={WEIGHT_OPTIONS}
              onChange={(v) => engine.setTextStyle({ weight: Number(v) })}
            />
          </Section>
        </>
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
}: {
  engine: Engine;
  selection: SelectionInfo | null;
  title: string;
  /** A roomy screen: the panel is folded rather than closed. */
  roomy: boolean;
  onClose(): void;
}) {
  const t = useTools();
  let body: ReactNode;
  if (selection) body = <SelectionProps engine={engine} selection={selection} />;
  else if (t.active === 'pen') body = <PenProps engine={engine} />;
  else if (t.active === 'highlighter') body = <HighlighterProps engine={engine} />;
  else if (t.active === 'eraser') body = <EraserProps />;
  else if (t.active === 'add') body = <AddProps />;
  else if (t.active === 'laser') body = <p className="props__note">Points without writing: the trail fades and is never saved.</p>;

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
