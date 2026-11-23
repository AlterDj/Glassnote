import { useSettings } from '../settings';
import { TutorialIcon } from '@/components/ui/icons';
import { Row, SwitchRow } from '@/components/ui/Row';

/** The finger gestures, and a way to the tutorial. */
export function GestureSettings({ onTutorial }: { onTutorial(): void }) {
  const s = useSettings();
  return (
    <>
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
    </>
  );
}
