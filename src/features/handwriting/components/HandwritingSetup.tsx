import { motion } from 'motion/react';
import { useCallback, useState } from 'react';
import {
  addSample,
  emptyHandwriting,
  HANDWRITING_GROUPS,
  MAX_SAMPLES,
  removeSamples,
  sampleToGlyph,
} from '@/lib/storage/handwriting';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { SPRING } from '@/components/ui/motion';
import { useHandwriting } from '../state';
import { useLetterPad } from '../hooks/useLetterPad';
import { HandwritingPreview } from './HandwritingPreview';
import { LetterBox } from './LetterBox';

/**
 * The My handwriting sheet: write each letter once (or twice) in a box with guides, and
 * Write as letters can then draw words with your own letters. It moves on by itself
 * after each letter; letters can be skipped, redone, or left for later.
 */
export function HandwritingSetup({ onClose }: { onClose(): void }) {
  const { table, update } = useHandwriting();
  const current = table ?? emptyHandwriting();
  const [group, setGroup] = useState(0);
  const [index, setIndex] = useState(0);
  const chars = HANDWRITING_GROUPS[group].chars;
  const ch = [...chars][index] ?? [...chars][0];
  const samples = current.glyphs[ch]?.length ?? 0;
  const done = [...chars].filter((c) => current.glyphs[c]?.length).length;
  const pad = useLetterPad();
  const { clear, strokesRef } = pad;

  const next = useCallback(() => {
    clear();
    if (index + 1 < [...chars].length) setIndex(index + 1);
    else if (group + 1 < HANDWRITING_GROUPS.length) {
      setGroup(group + 1);
      setIndex(0);
    }
  }, [chars, group, index, clear]);

  /** Keep what is in the box as a drawing of the character; `stay` writes another. */
  const accept = useCallback(
    (stay: boolean, written = strokesRef.current) => {
      pad.stopWaiting();
      const glyph = written.length ? sampleToGlyph(written, pad.guide) : null;
      if (glyph) update(addSample(current, ch, glyph));
      if (stay) clear();
      else next();
    },
    [ch, current, pad, next, clear, strokesRef, update],
  );

  const back = () => {
    clear();
    if (index > 0) setIndex(index - 1);
    else if (group > 0) {
      setGroup(group - 1);
      setIndex([...HANDWRITING_GROUPS[group - 1].chars].length - 1);
    }
  };

  return (
    <motion.div
      className="hw-setup glass"
      role="dialog"
      aria-label="My handwriting"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.13 } }}
      transition={SPRING}
    >
      <header className="hw-setup__head">
        <div>
          <p className="hw-setup__title">My handwriting</p>
          <p className="sheet__note">Write the letter in the box, the way you usually do. It moves on by itself.</p>
        </div>
        <Button variant="solid" onClick={onClose}>
          Done
        </Button>
      </header>

      <Segmented
        label="Letters"
        value={String(group)}
        options={HANDWRITING_GROUPS.map((g, i) => ({ value: String(i), label: g.label }))}
        onChange={(v) => {
          clear();
          setGroup(Number(v));
          setIndex(0);
        }}
      />

      <div className="hw-setup__body">
        <div className="hw-setup__prompt">
          <span className="hw-setup__char">{ch}</span>
          <span className="sheet__note">
            {index + 1} of {[...chars].length} · {done} written
            {samples ? ` · ${samples} drawing${samples > 1 ? 's' : ''} kept` : ''}
          </span>
        </div>
        <LetterBox
          boxRef={pad.boxRef}
          size={pad.size}
          guide={pad.guide}
          paths={pad.paths}
          handlers={pad.handlers((written) => accept(false, written))}
        />
      </div>

      <div className="hw-setup__actions">
        <Button disabled={index === 0 && group === 0} onClick={back}>
          Back
        </Button>
        <Button
          onClick={() => {
            clear();
            if (samples) update(removeSamples(current, ch));
          }}
        >
          Redo
        </Button>
        <Button disabled={!pad.strokes.length || samples >= MAX_SAMPLES} onClick={() => accept(true)}>
          Write another
        </Button>
        <Button onClick={() => (pad.strokes.length ? accept(false) : next())}>
          {pad.strokes.length ? 'Next' : 'Skip'}
        </Button>
      </div>

      <HandwritingPreview table={table} />
    </motion.div>
  );
}
