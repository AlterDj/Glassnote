import { useState } from 'react';
import { Segmented } from '@/components/ui/Segmented';
import type { Status } from '../link';
import { CodeField } from './CodeField';
import { Foot, moving, StatusLine } from './HandoffStatus';
import { ScanToReceive } from './ScanToReceive';
import { ShowToReceive } from './ShowToReceive';

/** A laptop or tablet shows a code by default; a phone scans one. */
function showsByDefault(): boolean {
  try {
    return matchMedia('(pointer: fine)').matches || Math.min(innerWidth, innerHeight) >= 700;
  } catch {
    return false;
  }
}

type ReceiveMode = 'show' | 'scan';

/**
 * Receiving notes from another device, either way round: show a code here for the other
 * device to scan and send to, or scan (or type) the code the other device is showing.
 * The notes land in the library.
 */
export function ReceivePanel({
  onReceived,
  onClose,
  onSendTo,
  onJoin,
  initialCode,
}: {
  onReceived(): void;
  onClose(): void;
  /** The scanned code belongs to a device waiting to receive: pick notes to send it instead. */
  onSendTo?(code: string): void;
  /** The code is for a live board: join it. */
  onJoin?(code: string): void;
  /** A code from a handoff link that was opened: received at once, without the camera. */
  initialCode?: string;
}) {
  const [mode, setMode] = useState<ReceiveMode>(() => (initialCode || !showsByDefault() ? 'scan' : 'show'));
  const [status, setStatus] = useState<Status | null>(null);
  /** A typed code, used in place of the camera or the code shown here; `n` lets the same code be tried again. */
  const [typed, setTyped] = useState<{ code: string; n: number } | null>(null);
  const code = typed?.code ?? initialCode;
  const report = (s: Status) => {
    setStatus(s);
    if (s.stage === 'done') onReceived();
  };
  return (
    <div className="handoff">
      {!moving(status) && !code && (
        <Segmented<ReceiveMode>
          label="How to connect"
          value={mode}
          onChange={(m) => {
            setStatus(null);
            setMode(m);
          }}
          options={[
            { value: 'show', label: 'Show a code' },
            { value: 'scan', label: 'Scan a code' },
          ]}
        />
      )}
      {code ? (
        <ScanToReceive
          key={`code-${typed?.n ?? 0}`}
          status={status}
          onStatus={report}
          initialCode={code}
          onSendTo={onSendTo}
          onJoin={onJoin}
        />
      ) : mode === 'show' ? (
        <ShowToReceive key="show" status={status} onStatus={report} />
      ) : (
        <ScanToReceive key="scan" status={status} onStatus={report} onSendTo={onSendTo} onJoin={onJoin} />
      )}
      <StatusLine status={status} />
      {!moving(status) && status?.stage !== 'done' && (
        <CodeField
          label="Or type the code shown on the other device"
          onCode={(c) => {
            setStatus(null);
            setTyped((t) => ({ code: c, n: (t?.n ?? 0) + 1 }));
          }}
        />
      )}
      <Foot status={status} onClose={onClose} />
    </div>
  );
}
