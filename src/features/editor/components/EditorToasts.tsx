import { BackChevronIcon, CloseIcon } from '@/components/ui/icons';
import type { LiveState } from '@/features/live';
import type { useChangeMarks } from '../hooks/useChangeMarks';

type ChangeMarks = ReturnType<typeof useChangeMarks>;

export interface EditorToastsProps {
  live: LiveState;
  /** This note is the live board. */
  onBoard: boolean;
  viewOnly: boolean;
  temporary?: boolean;
  /** The board ended, or this person was taken off it. */
  boardOver: boolean;
  onBack?: () => void;
  onPeople(): void;
  marks: Pick<ChangeMarks, 'changes' | 'changeAt' | 'stepChange' | 'clearChanges'>;
  /** Writing lies outside the pages. */
  outside: boolean;
  onBringOntoPage(): void;
  onLeaveOutside(): void;
  status: string;
  unsaved: boolean;
}

/** The notices along the bottom: live board, changes from elsewhere, writing off the pages, status. */
export function EditorToasts({
  live,
  onBoard,
  viewOnly,
  temporary,
  boardOver,
  onBack,
  onPeople,
  marks: { changes, changeAt, stepChange, clearChanges },
  outside,
  onBringOntoPage,
  onLeaveOutside,
  status,
  unsaved,
}: EditorToastsProps) {
  return (
    <div className="toasts">
      {onBoard && live.stage === 'live' && (
        <div className="glass notice notice--action notice--live" role="status">
          <span className="live-dot" aria-hidden />
          <span>
            Live · {live.people.length === 1 ? 'just you' : `${live.people.length} people`}
            {viewOnly && <span className="notice__count"> · View only</span>}
            {temporary && <span className="notice__count"> · not kept here</span>}
          </span>
          <button type="button" className="solid-button notice__button" onClick={onPeople}>
            People
          </button>
        </div>
      )}
      {boardOver && (
        <div className="glass notice notice--action" role="status">
          <span>
            {live.message} {live.keep === 'copy' ? 'Your copy is saved.' : ''}
          </span>
          {temporary && onBack && (
            <button type="button" className="solid-button notice__button" onClick={onBack}>
              Back to notes
            </button>
          )}
        </div>
      )}
      {changes && (
        <div className="glass notice notice--action notice--changes" role="status">
          <span className="notice__dot" aria-hidden />
          <span>
            {changes.count === 1 ? '1 change' : `${changes.count} changes`} from your {changes.from}
            {changeAt >= 0 && changes.count > 1 && (
              <span className="notice__count">
                {' '}
                · {changeAt + 1} of {changes.count}
              </span>
            )}
          </span>
          <button
            type="button"
            className="icon-button notice__close"
            aria-label="Previous change"
            onClick={() => stepChange(-1)}
          >
            <BackChevronIcon />
          </button>
          <button
            type="button"
            className="icon-button notice__close notice__next"
            aria-label="Next change"
            onClick={() => stepChange(1)}
          >
            <BackChevronIcon />
          </button>
          <button
            type="button"
            className="icon-button notice__close"
            aria-label="Clear the marks"
            onClick={clearChanges}
          >
            <CloseIcon />
          </button>
        </div>
      )}
      {outside && (
        <div className="glass notice notice--action" role="status">
          <span>Some writing is outside the pages</span>
          <button type="button" className="solid-button notice__button" onClick={onBringOntoPage}>
            Bring onto a page
          </button>
          <button type="button" className="icon-button notice__close" aria-label="Leave it" onClick={onLeaveOutside}>
            <CloseIcon />
          </button>
        </div>
      )}

      {status && (
        <div className="glass notice notice--status" role="status">
          {status}
        </div>
      )}

      {unsaved && !temporary && (
        <div className="glass notice" role="status">
          Not saving: this browser is blocking storage
        </div>
      )}
    </div>
  );
}
