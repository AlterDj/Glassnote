import { Segmented } from '@/components/ui';
import { SPELLING_OPTIONS, type SpellingSetting, useSettings } from '../settings';

/** Spelling and grammar for typed text: off, or which English. */
export function SpellingSettings() {
  const spelling = useSettings((s) => s.spelling);
  return (
    <>
      <p className="sheet__label">Spelling and grammar</p>
      <Segmented<SpellingSetting>
        label="Spelling and grammar"
        value={spelling}
        options={SPELLING_OPTIONS}
        onChange={(value) => useSettings.getState().set({ spelling: value })}
      />
      <p className="sheet__note">
        Underlines misspellings in red and grammar slips in blue in text boxes, notes and tables; tap one for fixes.
        Checked on this device, nothing is sent anywhere. The checker is about 20 MB, fetched once when this is first
        turned on. Words in My words count as right.
      </p>
    </>
  );
}
