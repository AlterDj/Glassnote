import { motion } from 'motion/react';
import { useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { Engine, SelectionInfo } from '../../engine/engine';
import type { TextFont } from '../../engine/text';
import { PAPER_COLORS, PAPER_PATTERNS, PENS, resolveColor } from '../../engine/pens';
import { isDarkColor, type Paper } from '../../engine/types';
import { Segmented, SizeSlider, SPRING, StrokeSample, Swatches } from '../controls/controls';
import { AddKindIcon, ImageIcon, PagesIcon, LaserIcon, LettersIcon, NeatIcon, PdfIcon, PlusIcon, RulerIcon } from '../icons';
import { LETTER_LANGS, useSettings } from '../state/settings';
import { HIGHLIGHT_COLORS, INK_COLORS, STICKY_COLORS } from '../palette';
import {
  ERASER_MAX,
  ERASER_MIN,
  SHAPE_KINDS,
  TEXT_FONT_OPTIONS,
  TEXT_SIZES,
  TEXT_WEIGHTS,
  useTools,
  WRITING_PENS,
  type AddKind,
} from '../state/tools';
import { SurfaceDark } from '../surface';
import { activePages, flowOf, type LineSpacing, type Orientation, type PageFlow, type PageSetup, type PageSize, type PageTemplate } from '../../engine/pageSetup';
import { FLOW_OPTIONS, ORIENTATION_OPTIONS, PAGE_SIZE_OPTIONS, SPACING_OPTIONS, TEMPLATE_OPTIONS } from '../pages/options';

export type SheetId = 'pen' | 'highlighter' | 'eraser' | 'add' | 'color' | 'paper';

/** A glass panel that grows out of the control that opened it. */
function Sheet({
  anchor,
  label,
  children,
}: {
  anchor: 'tools' | 'top';
  label: string;
  children: ReactNode;
}) {
  return (
    <motion.div
      className={`sheet sheet--${anchor} glass`}
      role="dialog"
      aria-label={label}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.13 } }}
      transition={SPRING}
    >
      {children}
    </motion.div>
  );
}

/** Lays the ruler on the screen or takes it away. */
function RulerToggle({ engine }: { engine: Engine }) {
  const on = useSyncExternalStore(engine.subscribe, () => engine.getState().ruler);
  return (
    <button
      type="button"
      className="add-tile add-tile--row"
      aria-pressed={on}
      onClick={() => engine.toggleRuler()}
    >
      <RulerIcon />
      <span>Ruler</span>
    </button>
  );
}

/** One tap turns neat writing on at the strength last used, or off again. */
function NeatToggle() {
  const { neat, neatLast, set } = useSettings();
  const on = neat !== 'off';
  return (
    <button
      type="button"
      className="add-tile add-tile--row"
      aria-pressed={on}
      onClick={() => set({ neat: on ? 'off' : neatLast })}
    >
      <NeatIcon />
      <span>Neat writing</span>
    </button>
  );
}

/** One tap turns writing-as-letters on or off. */
function LettersToggle() {
  const { letters, set } = useSettings();
  return (
    <button
      type="button"
      className="add-tile add-tile--row"
      aria-pressed={letters}
      onClick={() => set({ letters: !letters })}
    >
      <LettersIcon />
      <span>Write as letters</span>
    </button>
  );
}

function LettersLanguage() {
  const { letters, lettersLang, set } = useSettings();
  if (!letters) return null;
  return (
    <Segmented
      label="Language for letters"
      value={lettersLang}
      options={LETTER_LANGS}
      onChange={(lettersLang) => set({ lettersLang })}
    />
  );
}

function PenSheet({ engine }: { engine: Engine }) {
  const { pen, laser, sizes, penColor, favourites, setPen, setLaser, setSize, saveFavourite, useFavourite } =
    useTools();
  const spec = PENS[pen];
  const saved = favourites.some(Boolean);
  return (
    <Sheet anchor="tools" label="Pen options">
      <div className="pen-grid" role="radiogroup" aria-label="Pen">
        {WRITING_PENS.map((kind) => (
          <button
            key={kind}
            type="button"
            role="radio"
            className="pen-tile"
            aria-checked={!laser && kind === pen}
            onClick={() => setPen(kind)}
          >
            <StrokeSample pen={kind} color={penColor} size={sizes[kind]} />
            <span className="pen-tile__name">{PENS[kind].label}</span>
          </button>
        ))}
      </div>
      <div className="favourites" role="group" aria-label="Favourite pens">
        {favourites.map((f, i) => (
          <button
            key={i}
            type="button"
            className="favourite"
            aria-label={
              f
                ? `Favourite ${i + 1}: ${PENS[f.pen].label}. Hold to replace it with the pen in hand.`
                : `Save the pen in hand as favourite ${i + 1}`
            }
            onClick={() => (f ? useFavourite(i) : saveFavourite(i))}
            // A long press on a touchscreen arrives as a context-menu request.
            onContextMenu={(e) => {
              e.preventDefault();
              saveFavourite(i);
            }}
          >
            {f ? (
              <StrokeSample pen={f.pen} color={f.color} size={f.size} width={84} height={30} />
            ) : (
              <PlusIcon />
            )}
          </button>
        ))}
      </div>
      <p className="sheet__note">
        {saved
          ? 'Favourites: tap to pick one up, hold to replace it with the pen in hand.'
          : 'Tap a slot to save the pen in hand as a favourite.'}
      </p>
      <div className="add-grid add-grid--pairs">
        <button
          type="button"
          className="add-tile add-tile--row"
          aria-pressed={laser}
          onClick={() => setLaser(!laser)}
        >
          <LaserIcon />
          <span>Laser pointer</span>
        </button>
        <RulerToggle engine={engine} />
        <NeatToggle />
        <LettersToggle />
      </div>
      <LettersLanguage />
      {laser ? (
        <p className="sheet__note">Points without writing: the trail fades and is never saved.</p>
      ) : (
        <SizeSlider
          label="Size"
          value={sizes[pen]}
          min={spec.minSize}
          max={spec.maxSize}
          onChange={(v) => setSize(pen, v)}
        />
      )}
    </Sheet>
  );
}

function HighlighterSheet({ engine }: { engine: Engine }) {
  const { sizes, highlighterColor, setSize, setHighlighterColor } = useTools();
  const spec = PENS.highlighter;
  return (
    <Sheet anchor="tools" label="Highlighter options">
      <div className="sample-well">
        <StrokeSample
          pen="highlighter"
          color={highlighterColor}
          size={sizes.highlighter}
          width={280}
          height={52}
        />
      </div>
      <Swatches
        label="Highlighter colour"
        colors={HIGHLIGHT_COLORS}
        value={highlighterColor}
        onPick={setHighlighterColor}
      />
      <SizeSlider
        label="Size"
        value={sizes.highlighter}
        min={spec.minSize}
        max={spec.maxSize}
        step={1}
        onChange={(v) => setSize('highlighter', v)}
      />
      <RulerToggle engine={engine} />
    </Sheet>
  );
}

function EraserSheet() {
  const { eraserMode, eraserRadius, setEraserMode, setEraserRadius } = useTools();
  return (
    <Sheet anchor="tools" label="Eraser options">
      <Segmented
        label="Eraser type"
        value={eraserMode}
        onChange={setEraserMode}
        options={[
          { value: 'stroke', label: 'Whole stroke' },
          { value: 'precise', label: 'Precise' },
        ]}
      />
      <p className="sheet__note">
        {eraserMode === 'stroke'
          ? 'Touching a line removes all of it.'
          : 'Removes only what you rub over.'}
      </p>
      <SizeSlider
        label="Size"
        value={eraserRadius}
        min={ERASER_MIN}
        max={ERASER_MAX}
        step={1}
        onChange={setEraserRadius}
      />
    </Sheet>
  );
}

const ADD_LABELS: Record<AddKind, string> = {
  sticky: 'Sticky note',
  text: 'Text',
  table: 'Table',
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  triangle: 'Triangle',
  line: 'Line',
  arrow: 'Arrow',
};

const PICK_MAX = 8;

/** Choose a new table's size by tapping a cell of a small grid: rows down, columns across. */
function TableSizePicker({ rows, cols, onPick }: { rows: number; cols: number; onPick(rows: number, cols: number): void }) {
  return (
    <div className="table-pick">
      <div className="table-pick__grid" role="grid" aria-label="Table size">
        {Array.from({ length: PICK_MAX }, (_, r) => (
          <div key={r} role="row" className="table-pick__row">
            {Array.from({ length: PICK_MAX }, (_, c) => (
              <button
                key={c}
                type="button"
                role="gridcell"
                className="table-pick__cell"
                data-on={r < rows && c < cols}
                aria-label={`${r + 1} rows by ${c + 1} columns`}
                aria-selected={r + 1 === rows && c + 1 === cols}
                onClick={() => onPick(r + 1, c + 1)}
              />
            ))}
          </div>
        ))}
      </div>
      <span className="table-pick__size" aria-live="polite">
        {rows} × {cols}
      </span>
    </div>
  );
}

/** Everything that is placed rather than drawn: notes, text, pictures and shapes. */
function AddSheet({ onPickImage, onPickPdf }: { onPickImage(): void; onPickPdf(): void }) {
  const t = useTools();
  const isShape = t.addKind !== 'sticky' && t.addKind !== 'text' && t.addKind !== 'table';

  return (
    <Sheet anchor="tools" label="Add to the page">
      <div className="add-grid add-grid--pairs">
        {(['sticky', 'text', 'table'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            className="add-tile add-tile--row"
            aria-pressed={t.addKind === kind}
            onClick={() => t.setAddKind(kind)}
          >
            <AddKindIcon kind={kind} />
            <span>{ADD_LABELS[kind]}</span>
          </button>
        ))}
        <button type="button" className="add-tile add-tile--row" onClick={onPickImage}>
          <ImageIcon />
          <span>Picture</span>
        </button>
        <button type="button" className="add-tile add-tile--row" onClick={onPickPdf}>
          <PdfIcon />
          <span>PDF pages</span>
        </button>
      </div>

      <div className="shape-row" role="group" aria-label="Shapes">
        {SHAPE_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            className="shape-button"
            aria-label={ADD_LABELS[kind]}
            aria-pressed={t.addKind === kind}
            onClick={() => t.setAddKind(kind)}
          >
            <AddKindIcon kind={kind} />
          </button>
        ))}
      </div>

      {t.addKind === 'sticky' && (
        <>
          <Swatches
            label="Note colour"
            colors={STICKY_COLORS}
            value={t.stickyColor}
            onPick={t.setStickyColor}
          />
          <Segmented
            label="Note font"
            value={t.stickyFont}
            options={TEXT_FONT_OPTIONS}
            onChange={t.setStickyFont}
          />
          <p className="sheet__note">Tap the page to stick a note there.</p>
        </>
      )}
      {t.addKind === 'text' && (
        <>
          <Segmented label="Font" value={t.textFont} options={TEXT_FONT_OPTIONS} onChange={t.setTextFont} />
          <Segmented
            label="Text size"
            value={String(t.textSize)}
            options={TEXT_SIZES}
            onChange={(v) => t.setTextSize(Number(v))}
          />
          <Segmented
            label="Weight"
            value={String(t.textWeight)}
            options={TEXT_WEIGHTS}
            onChange={(v) => t.setTextWeight(Number(v))}
          />
          <p className="sheet__note">Tap the page to start typing there.</p>
        </>
      )}
      {t.addKind === 'table' && (
        <>
          <TableSizePicker rows={t.tableRows ?? 3} cols={t.tableCols ?? 3} onPick={t.setTableSize} />
          <p className="sheet__note">Tap the page to put a table there and type in it.</p>
        </>
      )}
      {isShape && (
        <>
          <SizeSlider
            label="Line"
            value={t.shapeSize}
            min={1}
            max={10}
            onChange={t.setShapeSize}
          />
          <p className="sheet__note">Drag on the page to draw the {ADD_LABELS[t.addKind].toLowerCase()}.</p>
        </>
      )}
    </Sheet>
  );
}

function ColorSheet({ engine, selection }: { engine: Engine; selection: SelectionInfo | null }) {
  const t = useTools();
  const dark = useContext(SurfaceDark);

  // With something selected, a colour repaints the selection instead of loading the pen.
  if (t.active === 'lasso' && selection) {
    const colors = selection.allSticky ? STICKY_COLORS : INK_COLORS;
    return (
      <Sheet anchor="tools" label="Colour of the selection">
        <Swatches
          label="Colour of the selection"
          colors={colors}
          value=""
          onPick={(c) => engine.recolorSelection(c)}
        />
        {selection.hasText && (
          <Segmented
            label="Font of the selection"
            value={'' as TextFont}
            options={TEXT_FONT_OPTIONS}
            onChange={(font) => engine.setTextStyle({ font })}
          />
        )}
        {selection.hasTextBoxes && (
          <>
            <Segmented
              label="Text size of the selection"
              value=""
              options={TEXT_SIZES}
              onChange={(v) => engine.setTextStyle({ fontSize: Number(v) })}
            />
            <Segmented
              label="Weight of the selection"
              value=""
              options={TEXT_WEIGHTS}
              onChange={(v) => engine.setTextStyle({ weight: Number(v) })}
            />
          </>
        )}
      </Sheet>
    );
  }

  if (t.active === 'highlighter') {
    return (
      <Sheet anchor="tools" label="Highlighter colour">
        <Swatches
          label="Highlighter colour"
          colors={HIGHLIGHT_COLORS}
          value={t.highlighterColor}
          onPick={t.setHighlighterColor}
        />
      </Sheet>
    );
  }

  if (t.active === 'add' && t.addKind === 'sticky') {
    return (
      <Sheet anchor="tools" label="Note colour">
        <Swatches
          label="Note colour"
          colors={STICKY_COLORS}
          value={t.stickyColor}
          onPick={t.setStickyColor}
        />
      </Sheet>
    );
  }

  const isCustom = !INK_COLORS.some((c) => c.color === t.penColor);
  return (
    <Sheet anchor="tools" label="Ink colour">
      <Swatches label="Ink colour" colors={INK_COLORS} value={t.penColor} onPick={t.setPenColor} />
      <div className="swatch-row">
        <label className="swatch swatch--custom" data-checked={isCustom}>
          <span className="visually-hidden">Choose any colour</span>
          <input
            type="color"
            value={resolveColor(t.penColor, dark)}
            onChange={(e) => t.setPenColor(e.target.value, true)}
          />
        </label>
        {t.recentColors.map((c) => (
          <button
            key={c}
            type="button"
            className="swatch"
            aria-label={`Recent colour ${c}`}
            aria-pressed={c === t.penColor}
            style={{ background: c }}
            onClick={() => t.setPenColor(c)}
          />
        ))}
        {t.recentColors.length === 0 && (
          <span className="sheet__note">Colours you mix appear here.</span>
        )}
      </div>
    </Sheet>
  );
}

function PaperSheet({
  paper,
  onChange,
  onPages,
}: {
  paper: Paper;
  onChange(paper: Paper): void;
  onPages(): void;
}) {
  // A note is a canvas or pages for good: here only its paper and page options change.
  const setup = activePages(paper);
  const set = (patch: Partial<PageSetup>) => setup && onChange({ ...paper, pages: { ...setup, ...patch } });
  return (
    <Sheet anchor="top" label={setup ? 'Paper and pages' : 'Paper'}>
      <div className="paper-grid" role="radiogroup" aria-label="Paper colour">
        {PAPER_COLORS.map((p) => (
          <button
            key={p.color}
            type="button"
            role="radio"
            className="paper-chip"
            aria-checked={p.color === paper.color}
            onClick={() => onChange({ ...paper, color: p.color })}
          >
            <span className="paper-chip__face" style={{ background: p.color }} />
            <span className="paper-chip__name">{p.label}</span>
          </button>
        ))}
      </div>
      <div className="paper-grid paper-grid--patterns" role="radiogroup" aria-label="Paper pattern">
        {PAPER_PATTERNS.map((p) => (
          <button
            key={p.pattern}
            type="button"
            role="radio"
            className="paper-chip"
            aria-checked={p.pattern === paper.pattern}
            onClick={() => onChange({ ...paper, pattern: p.pattern })}
          >
            <span
              className={`paper-chip__face pattern pattern--${p.pattern}`}
              data-dark={isDarkColor(paper.color)}
              style={{ backgroundColor: paper.color }}
            />
            <span className="paper-chip__name">{p.label}</span>
          </button>
        ))}
      </div>
      {setup && (
        <>
          <p className="sheet__label">Page</p>
          <Segmented<PageSize> label="Page size" value={setup.size} options={PAGE_SIZE_OPTIONS} onChange={(size) => set({ size })} />
          <Segmented<Orientation>
            label="Orientation"
            value={setup.orientation}
            options={ORIENTATION_OPTIONS}
            onChange={(orientation) => set({ orientation })}
          />
          <Segmented<PageFlow> label="Turning pages" value={flowOf(setup)} options={FLOW_OPTIONS} onChange={(flow) => set({ flow })} />
          {paper.pattern === 'ruled' && (
            <Segmented<LineSpacing>
              label="Line spacing"
              value={setup.spacing}
              options={SPACING_OPTIONS}
              onChange={(spacing) => set({ spacing })}
            />
          )}
          <Segmented<PageTemplate>
            label="Layout of each page"
            value={setup.template}
            options={TEMPLATE_OPTIONS}
            onChange={(template) => set({ template })}
          />
          <div className="rows rows--sheet">
            {setup.template === 'plain' && (
              <SheetSwitch label="Margin line" value={setup.margin} onChange={(margin) => set({ margin })} />
            )}
            <SheetSwitch label="Topic and date" value={setup.header} onChange={(header) => set({ header })} />
            {setup.header && (
              <SheetSwitch
                label="Fill in title and date"
                value={setup.autoHeader !== false}
                onChange={(autoHeader) => set({ autoHeader })}
              />
            )}
            {paper.pattern === 'ruled' && (
              <SheetSwitch
                label="Writing sits on the lines"
                value={setup.lines !== false}
                onChange={(lines) => set({ lines })}
              />
            )}
            <SheetSwitch label="Page numbers" value={setup.numbers} onChange={(numbers) => set({ numbers })} />
            <SheetSwitch label="Add pages as I write" value={setup.auto} onChange={(auto) => set({ auto })} />
          </div>
          <button type="button" className="soft-button" onClick={onPages}>
            <PagesIcon />
            All pages
          </button>
        </>
      )}
    </Sheet>
  );
}

function SheetSwitch({ label, value, onChange }: { label: string; value: boolean; onChange(value: boolean): void }) {
  return (
    <button type="button" role="switch" className="row row--switch row--compact" aria-checked={value} onClick={() => onChange(!value)}>
      <span className="row__label">{label}</span>
      <span className="switch" aria-hidden="true" />
    </button>
  );
}

export function SheetFor({
  sheet,
  engine,
  selection,
  paper,
  onPaper,
  onPickImage,
  onPickPdf,
  onPages,
}: {
  sheet: SheetId;
  engine: Engine;
  selection: SelectionInfo | null;
  paper: Paper;
  onPaper(paper: Paper): void;
  onPickImage(): void;
  onPickPdf(): void;
  onPages(): void;
}) {
  switch (sheet) {
    case 'pen':
      return <PenSheet engine={engine} />;
    case 'highlighter':
      return <HighlighterSheet engine={engine} />;
    case 'eraser':
      return <EraserSheet />;
    case 'add':
      return <AddSheet onPickImage={onPickImage} onPickPdf={onPickPdf} />;
    case 'color':
      return <ColorSheet engine={engine} selection={selection} />;
    case 'paper':
      return <PaperSheet paper={paper} onChange={onPaper} onPages={onPages} />;
  }
}
