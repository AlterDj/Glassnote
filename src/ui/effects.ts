import { useEffect, useState } from 'react';
import { useSettings, type EffectsSetting } from '@/features/settings/settings';

/**
 * Light effects: no glass blur and quick, plain animations, for devices where the blur
 * over a moving page costs too much (a Surface Go, older tablets). Auto decides from the
 * device, from what the system asks for, and from how smoothly the first sheet opened.
 */

const PROBE_KEY = 'glassnote.effectsProbe';

/** Few cores and little memory: a device that struggles with blurred glass. */
export function lowPowerDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const cores = navigator.hardwareConcurrency ?? 8;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return cores <= 4 && (memory === undefined || memory <= 4);
}

function systemPrefersLight(): boolean {
  if (typeof matchMedia !== 'function') return false;
  return (
    matchMedia('(prefers-reduced-transparency: reduce)').matches ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function probedSlow(): boolean {
  try {
    return localStorage.getItem(PROBE_KEY) === 'slow';
  } catch {
    return false;
  }
}

export function effectiveEffects(setting: EffectsSetting): 'full' | 'light' {
  if (setting !== 'auto') return setting;
  return lowPowerDevice() || systemPrefersLight() || probedSlow() ? 'light' : 'full';
}

/**
 * Watch the first sheet that opens: if its frames come slower than every 22 ms on
 * average, glass is too costly here, and Auto switches to light from then on.
 */
function probeFirstSheet(onSlow: () => void): () => void {
  let done = false;
  const observer = new MutationObserver(() => {
    if (done || !document.querySelector('.sheet, .modal__panel')) return;
    done = true;
    observer.disconnect();
    const gaps: number[] = [];
    let last = performance.now();
    const step = (now: number) => {
      gaps.push(now - last);
      last = now;
      if (gaps.length < 24) requestAnimationFrame(step);
      else {
        gaps.sort((a, b) => a - b);
        if (gaps[Math.floor(gaps.length / 2)] > 22) onSlow();
      }
    };
    requestAnimationFrame(step);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => observer.disconnect();
}

/** The effects in use, kept on the page root as data-effects. */
export function useEffectsMode(): 'full' | 'light' {
  const setting = useSettings((s) => s.effects);
  const [probe, setProbe] = useState(0);
  const mode = effectiveEffects(setting);
  useEffect(() => {
    document.documentElement.dataset.effects = mode;
  }, [mode]);
  useEffect(() => {
    if (setting !== 'auto' || mode === 'light') return;
    return probeFirstSheet(() => {
      try {
        localStorage.setItem(PROBE_KEY, 'slow');
      } catch {
        // Without storage the probe simply runs again next time.
      }
      setProbe((n) => n + 1);
    });
  }, [setting, mode, probe]);
  return mode;
}
