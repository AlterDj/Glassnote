import { useState, useSyncExternalStore } from 'react';
import type { Engine } from '@/engine/engine';
import { PENS } from '@/engine/pens';
import { StrokeSample } from '../inkControls';
import { IconChoice, IconToggle } from '@/components/ui/IconButtons';
import { Segmented } from '@/components/ui/Segmented';
import {
  LettersIcon,
  NeatIcon,
  PenIcon,
  PlusIcon,
  PreciseEraseIcon,
  RenameIcon,
  RulerIcon,
  WholeStrokeIcon,
} from '@/components/ui/icons';
import { HIGHLIGHT_COLORS, INK_COLORS } from '@/constants/palettes';
import { LETTER_LANGS, useSettings } from '@/features/settings';
import { ERASER_MAX, ERASER_MIN, useTools, WRITING_PENS } from '../../tools';
import { PEN_SIZES, ERASER_SIZES } from './options';
import { Section, SizeRow, ColourRow } from './rows';

/** Saved pens: tap one to pick it up; Replace puts the pen in hand into a slot. */
export function Favourites() {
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
export function WritingAids({ engine }: { engine: Engine }) {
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

export function PenProps({ engine }: { engine: Engine }) {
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

export function HighlighterProps({ engine }: { engine: Engine }) {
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

export function EraserProps() {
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
