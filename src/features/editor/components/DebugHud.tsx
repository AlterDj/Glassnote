import { useEffect, useState } from 'react';
import type { Engine } from '@/engine/engine';
import { type DebugInfo } from '@/engine/engine';

/** Live readout of what the touchscreen reports; used to tune palm rejection on a real device. */
export function DebugHud({ engine, lower }: { engine: Engine; lower: boolean }) {
  const [info, setInfo] = useState<DebugInfo | null>(null);

  // Every touch sample reports; the readout shows the latest five times a second.
  useEffect(() => {
    let latest: DebugInfo | null = null;
    engine.onDebug((d) => {
      latest = d;
    });
    const timer = setInterval(() => {
      if (latest) setInfo(latest);
      latest = null;
    }, 200);
    return () => {
      engine.onDebug(null);
      clearInterval(timer);
    };
  }, [engine]);

  const text = info
    ? [
        `type     ${info.kind}`,
        `contact  ${info.contact}px`,
        `pressure ${info.pressure}`,
        `mode     ${info.mode}`,
        `touches  ${info.pointers}`,
        `samples  ${info.samplesPerSec}/s`,
        `last     ${info.last}`,
      ].join('\n')
    : 'touch the screen';

  return <div className={lower ? 'dock glass debug-hud debug-hud--second' : 'dock glass debug-hud'}>{text}</div>;
}
