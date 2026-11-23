import { useEffect } from 'react';
import { useHandwriting } from '@/features/handwriting';
import { useSettings } from '@/features/settings';

/** App-wide setup from the person's preferences: their letters, and which hand they write with. */
export function useAppPreferences() {
  const { leftHanded } = useSettings();
  // The person's own letters, for Write as letters, are loaded once at the start.
  useEffect(
    () =>
      void useHandwriting
        .getState()
        .load()
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    document.documentElement.dataset.hand = leftHanded ? 'left' : 'right';
  }, [leftHanded]);
}
