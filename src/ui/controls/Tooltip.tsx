import { useEffect, useState } from 'react';

interface Tip {
  text: string;
  /** A keyboard shortcut to show beside the name. */
  key?: string;
  x: number;
  y: number;
  place: 'below' | 'above' | 'right' | 'left';
}

const GAP = 8;

/** Where a tip goes for a control: away from the screen edge the control sits against. */
function placeFor(el: Element): Tip['place'] {
  const r = el.getBoundingClientRect();
  if (el.closest('.props, .page-panel')) return r.left > innerWidth / 2 ? 'left' : 'right';
  if (r.top > innerHeight * 0.6) return 'above';
  return 'below';
}

function tipFor(el: HTMLElement): Tip {
  const r = el.getBoundingClientRect();
  const place = placeFor(el);
  const x = place === 'right' ? r.right + GAP : place === 'left' ? r.left - GAP : r.left + r.width / 2;
  const y = place === 'below' ? r.bottom + GAP : place === 'above' ? r.top - GAP : r.top + r.height / 2;
  return { text: el.dataset.tip ?? '', key: el.dataset.key, x, y, place };
}

/**
 * Names for icon buttons, shown when a mouse or a hovering pen rests on one (touch has
 * no hover, and its buttons say what they are to screen readers through their labels).
 * One layer for the whole screen: any element with `data-tip` gets a tip.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: HTMLElement | null = null;
    // Once one tip has shown, the next follows quickly while moving along a row.
    let warmUntil = 0;
    const hide = () => {
      clearTimeout(timer);
      current = null;
      setTip(null);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = (e.target as Element | null)?.closest?.<HTMLElement>('[data-tip]') ?? null;
      if (el === current) return;
      clearTimeout(timer);
      current = el;
      if (!el) {
        setTip(null);
        return;
      }
      const wait = performance.now() < warmUntil ? 60 : 500;
      timer = setTimeout(() => {
        if (current !== el || !el.isConnected) return;
        setTip(tipFor(el));
        warmUntil = performance.now() + 900;
      }, wait);
    };
    const out = (e: PointerEvent) => {
      if (!e.relatedTarget) hide();
    };
    const down = () => {
      if (current) warmUntil = performance.now() + 900;
      hide();
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerout', out);
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('blur', hide);
    window.addEventListener('keydown', hide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerout', out);
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('blur', hide);
      window.removeEventListener('keydown', hide);
    };
  }, []);

  if (!tip || !tip.text) return null;
  return (
    <div className={`tooltip tooltip--${tip.place}`} role="tooltip" style={{ left: tip.x, top: tip.y }}>
      <span>{tip.text}</span>
      {tip.key && <kbd>{tip.key}</kbd>}
    </div>
  );
}
