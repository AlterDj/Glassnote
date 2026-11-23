import { motion } from 'motion/react';
import { useRef } from 'react';
import { type NoteMeta } from '@/lib/storage/db';
import { formatWhen } from '../arrange';
import { SPRING } from '@/components/ui/motion';
import { MoreIcon, PinIcon } from '@/components/ui/icons';

export function Chip({
  label,
  selected,
  onPress,
  onHold,
}: {
  label: string;
  selected: boolean;
  onPress(): void;
  onHold?(): void;
}) {
  return (
    <button
      type="button"
      className="chip"
      aria-pressed={selected}
      onClick={onPress}
      onContextMenu={(e) => {
        if (!onHold) return;
        e.preventDefault();
        onHold();
      }}
    >
      <span className="chip__label">{label}</span>
    </button>
  );
}

export function Card({
  note,
  thumb,
  changedOn,
  onOpen,
  onMenu,
}: {
  note: NoteMeta;
  thumb: string | undefined;
  /** Changed on another device (phone, tablet…) and not yet looked at. */
  changedOn?: string;
  onOpen(rect: DOMRect): void;
  onMenu(): void;
}) {
  const paperRef = useRef<HTMLSpanElement>(null);
  return (
    <motion.li
      className="card"
      layout
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.16 } }}
      transition={SPRING}
    >
      <motion.button
        type="button"
        className="card__open"
        whileTap={{ scale: 0.97 }}
        transition={SPRING}
        onClick={() => onOpen(paperRef.current!.getBoundingClientRect())}
        // A long press on a touchscreen arrives as a context-menu request.
        onContextMenu={(e) => {
          e.preventDefault();
          onMenu();
        }}
      >
        <span ref={paperRef} className="card__paper" style={{ background: note.paper.color }}>
          {thumb && <img src={thumb} alt="" draggable={false} />}
          {note.pinned && (
            <span className="card__pin" aria-label="Pinned">
              <PinIcon />
            </span>
          )}
        </span>
        <span className="card__title">{note.title}</span>
        {changedOn ? (
          <span className="card__when card__when--changed">
            <span className="card__dot" aria-hidden />
            Changed on your {changedOn}
          </span>
        ) : (
          <span className="card__when">{formatWhen(note.updatedAt)}</span>
        )}
      </motion.button>
      <button type="button" className="card__more" aria-label={`Options for ${note.title}`} onClick={onMenu}>
        <MoreIcon />
      </button>
    </motion.li>
  );
}
