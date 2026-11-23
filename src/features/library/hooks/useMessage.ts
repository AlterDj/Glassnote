import { useEffect, useRef, useState } from 'react';

/** How long a message stays at the bottom of the library. */
const MESSAGE_MS = 4500;

/** A short message along the bottom of the library, gone after a few seconds. */
export function useMessage() {
  const [message, setMessage] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = (text: string) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(''), MESSAGE_MS);
  };
  return { message, say };
}
