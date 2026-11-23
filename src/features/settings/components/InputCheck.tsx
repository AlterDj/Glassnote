import { useSyncExternalStore } from 'react';
import { lastInput } from '@/engine/input/pen';

/** What touched the screen last, so a pen that is not recognised can be spotted. */
export function InputCheck() {
  const last = useSyncExternalStore(lastInput.subscribe, lastInput.get);
  if (!last) return <>Last input: none yet. Touch the screen with a finger or the pen to check it.</>;
  const what = last.pen ? 'pen' : last.type === 'touch' ? 'finger' : last.type;
  const detail = last.pen
    ? ` (reported as ${last.type}, pressure ${last.pressure}, tilt ${last.tilt}°)`
    : ` (reported as ${last.type})`;
  return (
    <>
      Last input: {what}
      {detail}.
    </>
  );
}
