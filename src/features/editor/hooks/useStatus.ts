import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * A line of status along the bottom of the editor: a moment's message, or progress. Its
 * functions never change, so effects can hold on to them.
 */
export function useStatus() {
  const [status, setStatus] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const actions = useMemo(
    () => ({
      /** Say something for a moment. */
      say(text: string, ms = 3500) {
        clearTimeout(timer.current);
        setStatus(text);
        timer.current = setTimeout(() => setStatus(''), ms);
      },
      /** Keep what is showing: the pending clear-away is called off. */
      stop() {
        clearTimeout(timer.current);
      },
      /** Change what is shown, leaving any pending clear-away as it is. */
      show(text: string) {
        setStatus(text);
      },
    }),
    [],
  );
  return { status, ...actions };
}

export type Status = ReturnType<typeof useStatus>;
