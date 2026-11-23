import {
  BARREL_ACTIONS,
  EFFECTS,
  type EffectsSetting,
  LETTER_LANGS,
  LETTER_STYLES,
  type LetterLangSetting,
  NEAT_LEVELS,
  type NeatSetting,
  PALM_LEVELS,
  type PalmLevel,
  PenTest,
  useSettings,
} from '@/features/settings';
import { LIFT_MAX } from '@/engine/input/pen';
import { PAGE_SIZE_OPTIONS } from '@/constants/pageOptions';
import { type PageSize } from '@/engine/pageSetup';
import { useSyncExternalStore } from 'react';
import { CloseIcon, LettersIcon, TutorialIcon } from '@/components/ui/icons';
import { SizeSlider } from '@/features/editor';
import { Segmented } from '@/components/ui/Segmented';
import type { BarrelAction } from '@/engine/engine';
import type { LetterStyle } from '@/engine/letters/typeset';
import { useHandwriting } from '@/features/handwriting';
import { lastInput } from '@/engine/input/pen';
import { Row, SwitchRow } from '@/components/ui/Row';

/** What touched the screen last, so a pen that is not recognised can be spotted. */
export function InputCheck() {
  const last = useSyncExternalStore(lastInput.subscribe, lastInput.get);
  if (!last) return <>Last input: none yet. Touch the screen with a finger or the pen to check it.</>;
  const what = last.pen ? 'pen' : last.type === 'touch' ? 'finger' : last.type;
  const detail = last.pen
    ? ` (reported as ${last.type}, pressure ${last.pressure}, tilt ${last.tilt}°)`
    : ` (reported as ${last.type})`;
  return (
    <>
      Last input: {what}
      {detail}.
    </>
  );
}

export function SettingsPanel({ onHandwriting, onTutorial }: { onHandwriting(): void; onTutorial(): void }) {
  const s = useSettings();
  const mineReady = useHandwriting((h) => h.ready);
  return (
    <>
      <p className="sheet__label">New notes</p>
      <Segmented<'ask' | 'canvas' | 'pages'>
        label="New notes start as"
        value={s.newNotes}
        options={[
          { value: 'ask', label: 'Ask each time' },
          { value: 'canvas', label: 'Canvas' },
          { value: 'pages', label: 'Pages' },
        ]}
        onChange={(newNotes) => s.set({ newNotes })}
      />
      {s.newNotes === 'pages' && (
        <Segmented<PageSize>
          label="Page size for new notes"
          value={s.newPageSize}
          options={PAGE_SIZE_OPTIONS}
          onChange={(newPageSize) => s.set({ newPageSize })}
        />
      )}
      <p className="sheet__note">
        A note is an endless canvas or a set of pages for good. Pages suit lessons and study: A4 or A3 sheets with
        school paper, page numbers and a PDF that prints true to size. To change a note's kind, use Copy as pages or
        Copy as canvas in its menu.
      </p>
      <div className="rows">
        <SwitchRow
          label="Left-handed layout"
          note="Side controls move to the right on wide screens"
          value={s.leftHanded}
          onChange={(leftHanded) => s.set({ leftHanded })}
        />
      </div>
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
            placeholder="Marek, Glassnote, …"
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
      <p className="sheet__label">Gestures</p>
      <div className="rows">
        <SwitchRow
          label="Three-finger gestures"
          note="Swipe up to type, left and right to undo and redo, down to hide the controls"
          value={s.threeFinger}
          onChange={(threeFinger) => s.set({ threeFinger })}
        />
        <SwitchRow
          label="Scribble to erase"
          note="Scratch quickly over writing to rub it out"
          value={s.scribble}
          onChange={(scribble) => s.set({ scribble })}
        />
      </div>
      <div className="rows">
        <Row icon={<TutorialIcon />} label="See the tutorial" onPress={onTutorial} />
      </div>
      <dl className="gesture-list">
        <dt>One finger or pen</dt>
        <dd>Write · hold still on something to pick it up · pause at the end of a shape to tidy it</dd>
        <dt>Two fingers</dt>
        <dd>Move and zoom · tap to undo · double-tap to fit the page, again to go back</dd>
        <dt>Three fingers</dt>
        <dd>
          Tap to redo · swipe up for a text box · swipe left / right to undo / redo · swipe down to hide the controls
        </dd>
        <dt>Scribble</dt>
        <dd>A quick scratch over writing erases it</dd>
      </dl>
      <p className="sheet__note">
        Some phones use three-finger swipes themselves (OnePlus takes a screenshot on a swipe down; iPad undoes). Turn
        that off in the device's settings, or switch these off here.
      </p>
      <p className="sheet__label">Visual effects</p>
      <Segmented<EffectsSetting>
        label="Visual effects"
        value={s.effects}
        options={EFFECTS}
        onChange={(effects) => s.set({ effects })}
      />
      <p className="sheet__note">
        Light drops the frosted glass and keeps animations short, for smoother menus on slower tablets. Auto chooses for
        you.
      </p>
      <div className="rows">
        <SwitchRow
          label="Show touch readout"
          note="What the screen reports for each touch: for tuning pens and palm rejection"
          value={s.showReadout}
          onChange={(showReadout) => s.set({ showReadout })}
        />
      </div>
      <p className="sheet__label">Active stylus</p>
      <div className="rows">
        <SwitchRow
          label="Pen mode"
          note={
            s.penSeen
              ? 'Only the pen writes; fingers pan and zoom'
              : 'Turns on by itself the first time you use an active pen (Surface Pen, Apple Pencil, S Pen)'
          }
          value={s.stylusAuto}
          onChange={(stylusAuto) => s.set({ stylusAuto })}
        />
      </div>
      <p className="sheet__note">
        <InputCheck />
      </p>
      <p className="sheet__label">Pen touch</p>
      <SizeSlider
        label="Writes from"
        value={Math.round((s.penLift ?? 0.02) * 100)}
        min={0}
        max={Math.round(LIFT_MAX * 100)}
        step={1}
        onChange={(v) => s.set({ penLift: v / 100 })}
      />
      <p className="sheet__note">
        The pen writes only when it presses at least this hard (in % of full pressure). If ink keeps drawing when you
        lift the pen a little between letters, raise it until the line breaks in the pad below; lower it if light
        strokes go missing.
      </p>
      <PenTest liftAt={s.penLift ?? 0.02} />
      {s.penSeen && (
        <div className="rows">
          <Row
            icon={<CloseIcon />}
            label="Forget my pen"
            onPress={() => s.set({ penSeen: false, fingers: 'auto', penNoticeSeen: false })}
          />
        </div>
      )}
      {s.penSeen && (
        <>
          <p className="sheet__label">Pen side button</p>
          <Segmented<BarrelAction>
            label="Pen side button"
            value={s.barrelAction}
            options={BARREL_ACTIONS}
            onChange={(barrelAction) => s.set({ barrelAction })}
          />
          <p className="sheet__note">
            Hold the button while writing to erase or lasso; with Undo, press it while the pen hovers. The eraser end of
            a Surface Pen always erases. Apple Pencil double-tap and squeeze are not available to web pages.
          </p>
        </>
      )}
      <p className="sheet__label">Palm rejection</p>
      <Segmented<PalmLevel>
        label="Palm rejection"
        value={s.palm}
        options={PALM_LEVELS}
        onChange={(palm) => s.set({ palm })}
      />
      <p className="sheet__note">
        Palm rejection ignores touches with a large contact patch.{' '}
        {s.palm === 'off'
          ? 'Off: every touch counts.'
          : s.palm === 'strict'
            ? 'Strict: use this if your hand still leaves marks. A flat fingertip may be ignored.'
            : 'Normal suits most hands.'}
      </p>
    </>
  );
}
