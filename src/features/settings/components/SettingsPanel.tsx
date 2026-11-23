import { EffectsSettings } from './EffectsSettings';
import { GestureSettings } from './GestureSettings';
import { NewNoteSettings } from './NewNoteSettings';
import { StylusSettings } from './StylusSettings';
import { WritingSettings } from './WritingSettings';

/** The Settings sheet: everything the person can set, kept on this device. */
export function SettingsPanel({ onHandwriting, onTutorial }: { onHandwriting(): void; onTutorial(): void }) {
  return (
    <>
      <NewNoteSettings />
      <WritingSettings onHandwriting={onHandwriting} />
      <GestureSettings onTutorial={onTutorial} />
      <EffectsSettings />
      <StylusSettings />
    </>
  );
}
