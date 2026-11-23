import { useState } from 'react';
import type { Engine } from '@/engine/engine';
import { CloseIcon } from '@/components/ui/icons';

/**
 * The zoom writing box's controls, along its top edge: how much it magnifies, moving
 * back and on along the line, a new line, and closing it. The box itself belongs to
 * the canvas.
 */
export function ZoomBoxBar({ engine }: { engine: Engine }) {
  const [factor, setFactor] = useState(() => engine.zoomBoxFactor() ?? 3);
  const zoom = (by: number) => {
    const next = Math.max(2, Math.min(4, Math.round((factor + by) * 2) / 2));
    setFactor(next);
    engine.setZoomBoxFactor(next);
  };
  // Pressing a control must not take the pen's place in the box.
  const keep = (e: React.PointerEvent) => e.stopPropagation();
  return (
    <div className="zoom-box-bar glass" role="toolbar" aria-label="Zoom writing box" onPointerDown={keep}>
      <button
        type="button"
        className="icon-button"
        aria-label="Smaller"
        disabled={factor <= 2}
        onClick={() => zoom(-0.5)}
      >
        −
      </button>
      <span className="zoom-box-bar__factor">{factor}×</span>
      <button
        type="button"
        className="icon-button"
        aria-label="Bigger"
        disabled={factor >= 4}
        onClick={() => zoom(0.5)}
      >
        +
      </button>
      <span className="zoom-box-bar__rule" />
      <button
        type="button"
        className="icon-button"
        aria-label="Back along the line"
        onClick={() => engine.zoomBoxMove('back')}
      >
        ←
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="On along the line"
        onClick={() => engine.zoomBoxMove('on')}
      >
        →
      </button>
      <button type="button" className="icon-button" aria-label="Next line" onClick={() => engine.zoomBoxMove('line')}>
        ↵
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Close the zoom writing box"
        onClick={() => engine.setZoomBox(false)}
      >
        <CloseIcon />
      </button>
    </div>
  );
}
