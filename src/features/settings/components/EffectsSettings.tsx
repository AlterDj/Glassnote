import { EFFECTS, type EffectsSetting, useSettings } from '../settings';
import { Segmented } from '@/components/ui/Segmented';
import { SwitchRow } from '@/components/ui/Row';

/** Glass and animations, and the touch readout. */
export function EffectsSettings() {
  const s = useSettings();
  return (
    <>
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
    </>
  );
}
