import { AccountSettings } from './AccountSettings';
import { EffectsSettings } from './EffectsSettings';
import { GestureSettings } from './GestureSettings';
import { NewNoteSettings } from './NewNoteSettings';
import { SpellingSettings } from './SpellingSettings';
import { StylusSettings } from './StylusSettings';
import { WritingSettings } from './WritingSettings';

/** The Settings sheet: everything the person can set, kept on this device. */
export function SettingsPanel({ onHandwriting, onTutorial }: { onHandwriting(): void; onTutorial(): void }) {
  return (
    <>
      <AccountSettings />
      <NewNoteSettings />
      <WritingSettings onHandwriting={onHandwriting} />
      <SpellingSettings />
      <GestureSettings onTutorial={onTutorial} />
      <EffectsSettings />
      <StylusSettings />
    </>
  );
}
