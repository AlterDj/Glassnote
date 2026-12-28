import { motion } from 'motion/react';
import { isDarkColor, type Paper } from '@/engine/types';
import { SPRING } from '@/components/ui/motion';
import {
  BackChevronIcon,
  KeyboardIcon,
  ImportIcon,
  PagesIcon,
  PaperIcon,
  ShareIcon,
  SparkleIcon,
  TutorialIcon,
  HandoffIcon,
  PeopleIcon,
} from '@/components/ui/icons';
import { useSettings } from '@/features/settings';
import { MagnetIcon } from './properties/styleIcons';
import { PAPER_COLORS, PAPER_PATTERNS } from '@/engine/pens';
import { TitleName } from './TitleName';

export type ChromeSheet = 'paper' | 'export' | 'import' | 'pages';

/**
 * The main menu (☰): back to the library, the note's paper, bringing things in and
 * sending them out, the tutorial and what's new. It drops from the top left, or rises from the
 * bottom left on phones.
 */
export function MainMenu({
  up,
  title,
  onRename,
  onBack,
  pages,
  paper,
  onPaper,
  onSheet,
  onTutorial,
  onWhatsNew,
  onShortcuts,
  onHandoff,
  onInvite,
}: {
  up: boolean;
  title: string;
  onRename(title: string): void;
  onBack?: () => void;
  pages: boolean;
  /** The note's paper: its background colour and pattern, chosen right here. */
  paper: Paper;
  onPaper(paper: Paper): void;
  onSheet(sheet: ChromeSheet): void;
  onTutorial(): void;
  onWhatsNew(): void;
  /** Where there may be a keyboard. */
  onShortcuts?: () => void;
  /** Hand this note to another device. */
  onHandoff?: () => void;
  /** Share this board live with someone. */
  onInvite?: () => void;
}) {
  return (
    <motion.div
      className={up ? 'main-menu main-menu--up glass' : 'main-menu glass'}
      role="menu"
      aria-label="Menu"
      initial={{ opacity: 0, y: up ? 6 : -6, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: up ? 4 : -4, transition: { duration: 0.1 } }}
      transition={SPRING}
    >
      {up && onBack && (
        <div className="main-menu__title">
          <TitleName title={title} onRename={onRename} />
        </div>
      )}
      {onBack && <MenuItem icon={<BackChevronIcon />} label="All notes" onClick={onBack} />}
      <div className="main-menu__section">
        <span className="main-menu__label">Background</span>
        <div className="main-menu__swatches" role="radiogroup" aria-label="Background colour">
          {PAPER_COLORS.map((p) => (
            <button
              key={p.color}
              type="button"
              role="radio"
              className="main-menu__paper"
              aria-checked={p.color === paper.color}
              aria-label={p.label}
              data-tip={p.label}
              style={{ background: p.color }}
              onClick={() => onPaper({ ...paper, color: p.color })}
            />
          ))}
        </div>
        <span className="main-menu__label">Pattern</span>
        <div className="main-menu__swatches" role="radiogroup" aria-label="Paper pattern">
          {PAPER_PATTERNS.map((p) => (
            <button
              key={p.pattern}
              type="button"
              role="radio"
              className={`main-menu__paper pattern pattern--${p.pattern}`}
              aria-checked={p.pattern === paper.pattern}
              aria-label={p.label}
              data-tip={p.label}
              data-dark={isDarkColor(paper.color)}
              style={{ backgroundColor: paper.color }}
              onClick={() => onPaper({ ...paper, pattern: p.pattern })}
            />
          ))}
        </div>
      </div>
      {pages && <MenuItem icon={<PaperIcon />} label="Page options" onClick={() => onSheet('paper')} />}
      {pages && <MenuItem icon={<PagesIcon />} label="All pages" onClick={() => onSheet('pages')} />}
      <MenuItem icon={<ImportIcon />} label="Import" onClick={() => onSheet('import')} />
      <MenuItem icon={<ShareIcon />} label="Share or export" onClick={() => onSheet('export')} />
      {onInvite && <MenuItem icon={<PeopleIcon />} label="Invite to work live" onClick={onInvite} />}
      {onHandoff && <MenuItem icon={<HandoffIcon />} label="Hand off this note" onClick={onHandoff} />}
      <span className="main-menu__rule" />
      <SnapItem />
      {onShortcuts && <MenuItem icon={<KeyboardIcon />} label="Keyboard shortcuts" onClick={onShortcuts} />}
      <MenuItem icon={<TutorialIcon />} label="Tutorial" onClick={onTutorial} />
      <MenuItem icon={<SparkleIcon />} label="What’s new" onClick={onWhatsNew} />
    </motion.div>
  );
}

/** Snapping to other things, on or off. */
export function SnapItem() {
  const on = useSettings((s) => s.snap ?? true);
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={on}
      className="main-menu__item"
      onClick={() => useSettings.getState().set({ snap: !on })}
    >
      <MagnetIcon />
      <span>Snap to objects</span>
      <span className="table-pop__check" data-on={on} aria-hidden="true" />
    </button>
  );
}

export function MenuItem({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick(): void }) {
  return (
    <button type="button" role="menuitem" className="main-menu__item" onClick={onClick}>
      {icon}
      <span>{label}</span>
    </button>
  );
}
