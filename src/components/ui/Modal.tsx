import { motion } from 'motion/react';
import { useEffect, type ReactNode } from 'react';
import { CloseIcon } from '@/ui/icons';
import { SPRING } from './motion';

interface ModalProps {
  title: string;
  /** A line under the title, such as the note it is about. */
  subtitle?: string;
  onClose(): void;
  children: ReactNode;
}

/**
 * A centred glass panel over a dimmed screen, with a title and a close button. Escape or
 * a tap on the dimmed screen closes it.
 */
export function Modal({ title, subtitle, onClose, children }: ModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal">
      <motion.div
        className="modal__scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
      />
      <motion.div
        className="modal__panel glass"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, y: 40, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 24, transition: { duration: 0.15 } }}
        transition={SPRING}
      >
        <div className="modal__head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        {children}
      </motion.div>
    </div>
  );
}
