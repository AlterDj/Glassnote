import { AnimatePresence, motion } from 'motion/react';
import { useContext, useEffect, useState, type ReactNode } from 'react';
import type { Engine } from '@/engine/engine';
import { MARK_KEYS, type MarkKey } from '@/engine/richText';
import { CALLOUT_ICONS, CALLOUT_TONES, TONE_FILL, type Block, type BlockKind, type CalloutTone } from '@/engine/blocks';
import { MOD } from '@/engine/input/shortcuts';
import { SPRING } from '@/components/ui/motion';
import {
  BulletListIcon,
  CalloutIcon,
  IndentIcon,
  NumberListIcon,
  OutdentIcon,
  QuoteIcon,
  TodoListIcon,
} from '@/components/ui/icons';
import { SurfaceDark } from '@/components/ui/surface';

export const MARK_NAMES: Record<MarkKey, string> = { b: 'Bold', i: 'Italic', u: 'Underline', s: 'Strikethrough' };
export const MARK_KEYS_TEXT: Record<MarkKey, string> = {
  b: `${MOD} B`,
  i: `${MOD} I`,
  u: `${MOD} U`,
  s: `${MOD} Shift X`,
};

export const BLOCK_BUTTONS: { kind: BlockKind; name: string; keys: string; icon: ReactNode }[] = [
  { kind: 'bullet', name: 'Bulleted list', keys: '- space', icon: <BulletListIcon /> },
  { kind: 'number', name: 'Numbered list', keys: '1. space', icon: <NumberListIcon /> },
  { kind: 'todo', name: 'To-do list', keys: '[] space', icon: <TodoListIcon /> },
  { kind: 'quote', name: 'Quote', keys: '> space', icon: <QuoteIcon /> },
  { kind: 'callout', name: 'Callout', keys: '', icon: <CalloutIcon /> },
];

export const TONE_NAMES: Record<CalloutTone, string> = {
  yellow: 'Yellow',
  blue: 'Blue',
  green: 'Green',
  red: 'Red',
  grey: 'Grey',
};

/** B, I, U or S drawn the way it makes text look. */
export function MarkIcon({ mark }: { mark: MarkKey }) {
  const style: React.CSSProperties = {
    fontWeight: mark === 'b' ? 800 : 600,
    fontStyle: mark === 'i' ? 'italic' : 'normal',
    textDecoration: mark === 'u' ? 'underline' : mark === 's' ? 'line-through' : 'none',
    fontFamily: mark === 'i' ? 'Georgia, serif' : 'inherit',
  };
  return (
    <span className="mark-icon" aria-hidden="true" style={style}>
      {mark.toUpperCase()}
    </span>
  );
}

interface FormatState {
  marks: Record<MarkKey, boolean>;
  block: Block | null;
}

/** The styles and paragraph format at the caret, kept up to date as it moves. */
export function useFormatState(engine: Engine, on: boolean): [FormatState, () => void] {
  const read = () => ({ marks: engine.formatState(), block: engine.blockState() });
  const [state, setState] = useState<FormatState>(read);
  useEffect(() => {
    if (!on) return;
    const update = () => setState({ marks: engine.formatState(), block: engine.blockState() });
    update();
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, [engine, on]);
  return [state, () => setState(read())];
}

/** Keep the caret and the keyboard where they are when a button is pressed. */
const keep = (e: React.PointerEvent) => e.preventDefault();

/**
 * While typing in a text box or note: bold, italic, underline and strikethrough for the
 * words selected (or for what comes next), then the paragraph formats: lists, to-dos,
 * quotes and callouts, with indent buttons in a list and a callout's icon and tint in a
 * callout. It sits under the toolbar, above any keyboard, and pressing it never takes the
 * keyboard away. On a narrow screen its row scrolls sideways.
 */
export function FormatBar({ engine }: { engine: Engine }) {
  const [state, refresh] = useFormatState(engine, true);
  const [calloutOpen, setCalloutOpen] = useState(false);
  const dark = useContext(SurfaceDark);
  const kind = state.block?.kind;
  const inList = kind === 'bullet' || kind === 'number' || kind === 'todo';
  const inCallout = kind === 'callout';
  const run = (fn: () => void) => () => {
    fn();
    refresh();
  };
  return (
    <motion.div
      className="format-bar glass"
      role="toolbar"
      aria-label="Text style"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
      transition={SPRING}
    >
      <div className="format-bar__row">
        {MARK_KEYS.map((k) => (
          <button
            key={k}
            type="button"
            className="icon-choice__item"
            aria-label={MARK_NAMES[k]}
            aria-pressed={state.marks[k]}
            data-tip={MARK_NAMES[k]}
            data-key={MARK_KEYS_TEXT[k]}
            onPointerDown={keep}
            onClick={run(() => engine.formatText(k))}
          >
            <MarkIcon mark={k} />
          </button>
        ))}
        <span className="format-bar__rule" aria-hidden="true" />
        {BLOCK_BUTTONS.map((b) => (
          <button
            key={b.kind}
            type="button"
            className="icon-choice__item"
            aria-label={b.name}
            aria-pressed={kind === b.kind}
            data-tip={b.name}
            data-key={b.keys || undefined}
            onPointerDown={keep}
            onClick={run(() => {
              engine.formatBlock(b.kind);
              if (b.kind !== 'callout') setCalloutOpen(false);
            })}
          >
            {b.icon}
          </button>
        ))}
        {inList && (
          <>
            <span className="format-bar__rule" aria-hidden="true" />
            <button
              type="button"
              className="icon-choice__item"
              aria-label="Outdent"
              data-tip="Outdent"
              data-key="Shift Tab"
              disabled={!state.block?.level}
              onPointerDown={keep}
              onClick={run(() => engine.indentBlock(-1))}
            >
              <OutdentIcon />
            </button>
            <button
              type="button"
              className="icon-choice__item"
              aria-label="Indent"
              data-tip="Indent"
              data-key="Tab"
              disabled={(state.block?.level ?? 0) >= 3}
              onPointerDown={keep}
              onClick={run(() => engine.indentBlock(1))}
            >
              <IndentIcon />
            </button>
          </>
        )}
        {inCallout && (
          <>
            <span className="format-bar__rule" aria-hidden="true" />
            <button
              type="button"
              className="icon-choice__item format-bar__callout"
              aria-label="Callout icon and colour"
              aria-expanded={calloutOpen}
              data-tip="Icon and colour"
              onPointerDown={keep}
              onClick={() => setCalloutOpen((open) => !open)}
            >
              <span aria-hidden="true">{state.block?.icon ?? CALLOUT_ICONS[0]}</span>
            </button>
          </>
        )}
      </div>
      <AnimatePresence>
        {inCallout && calloutOpen && (
          <motion.div
            key="callout"
            className="format-pop glass"
            role="group"
            aria-label="Callout icon and colour"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.1 } }}
            transition={SPRING}
          >
            <div className="format-pop__icons" role="radiogroup" aria-label="Icon">
              {CALLOUT_ICONS.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  role="radio"
                  className="icon-choice__item"
                  aria-label={icon}
                  aria-checked={(state.block?.icon ?? CALLOUT_ICONS[0]) === icon}
                  onPointerDown={keep}
                  onClick={run(() => engine.setCallout({ icon }))}
                >
                  <span aria-hidden="true">{icon}</span>
                </button>
              ))}
            </div>
            <div className="swatches format-pop__tones" role="radiogroup" aria-label="Colour">
              {CALLOUT_TONES.map((tone) => (
                <button
                  key={tone}
                  type="button"
                  role="radio"
                  className="swatch"
                  aria-label={TONE_NAMES[tone]}
                  aria-checked={(state.block?.tone ?? 'yellow') === tone}
                  title={TONE_NAMES[tone]}
                  style={{ background: TONE_FILL[tone][dark ? 'dark' : 'light'] }}
                  onPointerDown={keep}
                  onClick={run(() => engine.setCallout({ tone }))}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
