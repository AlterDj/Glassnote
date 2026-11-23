import { BARREL_ACTIONS, PALM_LEVELS, type PalmLevel, useSettings } from '../settings';
import { PenTest } from './PenTest';
import { LIFT_MAX } from '@/engine/input/pen';
import { CloseIcon } from '@/components/ui/icons';
import { SizeSlider } from '@/components/ui/SizeSlider';
import { Segmented } from '@/components/ui/Segmented';
import type { BarrelAction } from '@/engine/engine';
import { Row, SwitchRow } from '@/components/ui/Row';
import { InputCheck } from './InputCheck';

/** The active pen: pen mode, how hard it must press, its side button, and palm rejection. */
export function StylusSettings() {
  const s = useSettings();
  return (
    <>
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
