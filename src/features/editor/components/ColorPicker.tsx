import { useContext, useEffect, useState } from 'react';
import { resolveColor } from '@/engine/pens';
import { shadesOf } from '@/constants/palettes';
import { useTools } from '@/features/editor/tools';
import { SurfaceDark } from '@/components/ui/surface';
import { EyedropperIcon } from '@/features/editor/components/properties/styleIcons';

/** The browser's colour picker from the screen, where there is one (Chrome and Edge on computers). */
interface EyeDropperLike {
  open(): Promise<{ sRGBHex: string }>;
}
const EyeDropperCtor = (globalThis as { EyeDropper?: new () => EyeDropperLike }).EyeDropper;

const HEX = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i;

/** "#abc", "abc" or "#aabbcc" to "#aabbcc"; null if it is not a colour. */
export function normalizeHex(text: string): string | null {
  const m = HEX.exec(text.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return `#${h.toLowerCase()}`;
}

/**
 * More colours, opened from a row of swatches: shades of the colour in use, its hex code
 * to type, a dropper to take one from the screen, and the colours mixed recently.
 */
export function ColorPicker({ value, onPick }: { value: string; onPick(color: string): void }) {
  const dark = useContext(SurfaceDark);
  const { recentColors, rememberColor } = useTools();
  const shown = value ? resolveColor(value, dark) : '#000000';
  const [hex, setHex] = useState(shown.replace('#', ''));
  useEffect(() => setHex(shown.replace('#', '')), [shown]);

  const take = (color: string) => {
    rememberColor(color);
    onPick(color);
  };
  const commit = () => {
    const c = normalizeHex(hex);
    if (c) take(c);
    else setHex(shown.replace('#', ''));
  };

  return (
    <div className="color-picker">
      {shadesOf(shown).length > 0 && (
        <div className="color-picker__shades" role="radiogroup" aria-label="Shades">
          {shadesOf(shown).map((c, i) => (
            <button
              key={c + i}
              type="button"
              role="radio"
              className="color-picker__shade"
              aria-checked={c === shown.toLowerCase()}
              aria-label={`Shade ${c}`}
              data-tip={c}
              style={{ background: c }}
              onClick={() => take(c)}
            />
          ))}
        </div>
      )}
      <div className="color-picker__row">
        <label className="color-picker__hex">
          <span aria-hidden="true">#</span>
          <input
            aria-label="Hex code"
            value={hex}
            maxLength={7}
            spellCheck={false}
            onChange={(e) => setHex(e.target.value.replace('#', ''))}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
            }}
          />
        </label>
        <label className="swatch swatch--custom swatch--small" data-tip="Any colour">
          <span className="visually-hidden">Choose any colour</span>
          <input type="color" value={shown} onChange={(e) => take(e.target.value)} />
        </label>
        {EyeDropperCtor && (
          <button
            type="button"
            className="icon-choice__item"
            aria-label="Take a colour from the screen"
            data-tip="Take a colour from the screen"
            onClick={() => {
              void new EyeDropperCtor()
                .open()
                .then((r) => take(r.sRGBHex))
                .catch(() => undefined);
            }}
          >
            <EyedropperIcon />
          </button>
        )}
      </div>
      {recentColors.length > 0 && (
        <div className="color-picker__recent" role="group" aria-label="Recent colours">
          {recentColors.map((c) => (
            <button
              key={c}
              type="button"
              className="swatch"
              aria-label={`Recent colour ${c}`}
              aria-pressed={c === value}
              data-tip={c}
              style={{ background: c }}
              onClick={() => onPick(c)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
