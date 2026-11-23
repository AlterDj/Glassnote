import { useLayoutEffect } from 'react';
import type { Engine } from '@/engine/engine';
import { PAGE_PANEL_WIDTH, PROPS_WIDTH } from '@/hooks/layout';

interface PageInsetsOptions {
  onPages: boolean;
  roomy: boolean;
  compact: boolean;
  propsPinned: boolean;
  showPagePanel: boolean;
  pagePanelOpen: boolean;
  leftHanded: boolean;
}

/**
 * Pages settle clear of the controls: tell the engine how much of the screen they cover.
 * On roomy screens the side panels keep their room whether or not they are showing at
 * this moment, so the page never jumps when a panel comes or goes.
 */
export function usePageInsets(engine: Engine, o: PageInsetsOptions) {
  const { onPages, roomy, compact, propsPinned, showPagePanel, pagePanelOpen, leftHanded } = o;
  useLayoutEffect(() => {
    const measure = () => {
      const host = engine.host.getBoundingClientRect();
      const bar = document.querySelector('.pages-bar')?.getBoundingClientRect();
      const tools = document.querySelector('.toolbar')?.getBoundingClientRect();
      const bottom = document.querySelector('.bottom-bar')?.getBoundingClientRect();
      const top = bar ? bar.bottom - host.top + 8 : tools ? tools.bottom - host.top + 12 : 76;
      const gap = 16;
      const propsRoom = roomy && propsPinned ? gap + PROPS_WIDTH + 12 : 0;
      const pagesRoom = showPagePanel && pagePanelOpen ? gap + PAGE_PANEL_WIDTH + 12 : 0;
      engine.setViewInsets(
        top,
        bottom ? host.bottom - bottom.top + 10 : 24,
        leftHanded ? pagesRoom : propsRoom,
        leftHanded ? propsRoom : pagesRoom,
      );
    };
    measure();
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [engine, onPages, roomy, compact, propsPinned, showPagePanel, pagePanelOpen, leftHanded]);
}
