import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { PAPER_COLORS, PAPER_PATTERNS } from '../../engine/pens';
import { isDarkColor, type Paper } from '../../engine/types';
import { Segmented, SPRING } from '../controls/controls';
import { PagesIcon } from '../icons';
import {
  activePages,
  flowOf,
  type LineSpacing,
  type Orientation,
  type PageFlow,
  type PageSetup,
  type PageSize,
  type PageTemplate,
} from '../../engine/pageSetup';
import {
  FLOW_OPTIONS,
  ORIENTATION_OPTIONS,
  PAGE_SIZE_OPTIONS,
  SPACING_OPTIONS,
  TEMPLATE_OPTIONS,
} from '../pages/options';

/** A glass panel that grows out of the control that opened it. */
export function Sheet({
  anchor,
  label,
  children,
}: {
  anchor: 'tools' | 'top' | 'left';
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

const PICK_MAX = 8;

/** Choose a new table's size by tapping a cell of a small grid: rows down, columns across. */
export function TableSizePicker({
  rows,
  cols,
  onPick,
}: {
  rows: number;
  cols: number;
  onPick(rows: number, cols: number): void;
}) {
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

export function PaperSheet({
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
    <Sheet anchor="left" label={setup ? 'Background and pages' : 'Background and paper'}>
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
          <Segmented<PageSize>
            label="Page size"
            value={setup.size}
            options={PAGE_SIZE_OPTIONS}
            onChange={(size) => set({ size })}
          />
          <Segmented<Orientation>
            label="Orientation"
            value={setup.orientation}
            options={ORIENTATION_OPTIONS}
            onChange={(orientation) => set({ orientation })}
          />
          <Segmented<PageFlow>
            label="Turning pages"
            value={flowOf(setup)}
            options={FLOW_OPTIONS}
            onChange={(flow) => set({ flow })}
          />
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
    <button
      type="button"
      role="switch"
      className="row row--switch row--compact"
      aria-checked={value}
      onClick={() => onChange(!value)}
    >
      <span className="row__label">{label}</span>
      <span className="switch" aria-hidden="true" />
    </button>
  );
}
