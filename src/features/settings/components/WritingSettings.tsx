import {
  LETTER_LANGS,
  LETTER_STYLES,
  type LetterLangSetting,
  NEAT_LEVELS,
  type NeatSetting,
  useSettings,
} from '../settings';
import { LettersIcon } from '@/components/ui/icons';
import { Segmented } from '@/components/ui/Segmented';
import type { LetterStyle } from '@/engine/letters/typeset';
import { useHandwriting } from '@/features/handwriting';
import { Row, SwitchRow } from '@/components/ui/Row';

/** Neat handwriting, Write as letters and its options, and My words. */
export function WritingSettings({ onHandwriting }: { onHandwriting(): void }) {
  const s = useSettings();
  const mineReady = useHandwriting((h) => h.ready);
  return (
    <>
      <p className="sheet__label">Neat handwriting</p>
      <Segmented<NeatSetting>
        label="Neat handwriting"
        value={s.neat}
        options={NEAT_LEVELS}
        onChange={(neat) => s.set({ neat })}
      />
      <p className="sheet__note">
        Tidies your own writing as you go: shaky lines smooth out, and each word settles onto the line at an even size,
        slant and spacing. Nothing is read or sent anywhere. With Write as letters on too, the letters line up the same
        way.
      </p>
      <div className="rows">
        <SwitchRow
          label="Write as letters"
          note="Each word you write is read and redrawn in a neat handwriting font"
          value={s.letters}
          onChange={(letters) => s.set({ letters })}
        />
      </div>
      {s.letters && (
        <>
          <Segmented<LetterLangSetting>
            label="Language for letters"
            value={s.lettersLang}
            options={LETTER_LANGS}
            onChange={(lettersLang) => s.set({ lettersLang })}
          />
          <Segmented<LetterStyle>
            label="Letter style"
            value={s.letterStyle === 'mine' && !mineReady ? 'print' : s.letterStyle}
            options={LETTER_STYLES.filter((o) => o.value !== 'mine' || mineReady)}
            onChange={(letterStyle) => s.set({ letterStyle })}
          />
          <div className="rows">
            <SwitchRow
              label="Match my writing"
              note="Letters lean and stretch like each word as you wrote it"
              value={s.matchStyle}
              onChange={(matchStyle) => s.set({ matchStyle })}
            />
            <Row
              icon={<LettersIcon />}
              label={mineReady ? 'Edit my handwriting' : 'Set up my handwriting'}
              onPress={onHandwriting}
            />
          </div>
          {!mineReady && (
            <p className="sheet__note">
              Write each letter once, and Mine draws words with your own letters. It is offered once the lowercase
              letters are done.
            </p>
          )}
          <p className="sheet__label">My words</p>
          <textarea
            className="field my-words"
            rows={2}
            placeholder="Dhruv, Glassnote, …"
            aria-label="My words: names and words to keep exactly as spelled"
            spellCheck={false}
            value={s.myWords}
            onChange={(e) => s.set({ myWords: e.target.value })}
          />
          <p className="sheet__note">
            Names and words no dictionary knows, separated by commas. When your writing looks like one of them, in
            English or German, it is kept exactly as spelled here. Both reads every word in English and German and keeps
            the reading that fits best.
          </p>
        </>
      )}
      <p className="sheet__note">
        To read your writing, the shape of each word (its pen lines only, nothing else from the note) is sent to
        Google's handwriting service. Needs a connection; offline, your writing simply stays as ink.
      </p>
    </>
  );
}
