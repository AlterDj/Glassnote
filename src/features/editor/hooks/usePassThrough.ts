import { useEffect, useRef } from 'react';
import type { Engine } from '@/engine/engine';

/** How near the pen tip a control has to be to step aside, in px. */
const REACH = 26;

/**
 * While the tip is down, any control it passes under fades and lets the stroke through.
 * Done on the elements directly, since this runs for every touch sample. Returns the ref
 * for the element holding the controls.
 */
export function usePassThrough(engine: Engine) {
  const chromeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let targets: { el: HTMLElement; rect: DOMRect }[] = [];
    let calm: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      for (const t of targets) t.el.classList.remove('is-under');
      targets = [];
    };
    const off = engine.onTouch((r) => {
      if (r.kind === 'start') {
        clear();
        clearTimeout(calm);
        chromeRef.current?.classList.add('chrome--writing');
        const controls = chromeRef.current?.querySelectorAll<HTMLElement>('.toolbar, .dock, .props, .props-tab');
        targets = [...(controls ?? [])].map((el) => ({ el, rect: el.getBoundingClientRect() }));
        return;
      }
      if (r.kind === 'end') {
        clear();
        clearTimeout(calm);
        calm = setTimeout(() => chromeRef.current?.classList.remove('chrome--writing'), 700);
        return;
      }
      for (const { el, rect } of targets) {
        const under =
          r.x > rect.left - REACH && r.x < rect.right + REACH && r.y > rect.top - REACH && r.y < rect.bottom + REACH;
        el.classList.toggle('is-under', under);
      }
    });
    return () => {
      off();
      clear();
      clearTimeout(calm);
    };
  }, [engine]);
  return chromeRef;
}
