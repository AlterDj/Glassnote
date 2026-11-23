import { useEffect, useRef } from 'react';
import { startReceiving, type Status } from '../link';
import { handoffLink } from '../seal';
import { useQrScanner } from '../hooks/useQrScanner';

interface ScanToReceiveProps {
  status: Status | null;
  onStatus(s: Status): void;
  /** A code typed or opened from a link: used at once, without the camera. */
  initialCode?: string;
  /** The code belongs to a device waiting to receive: pick notes to send it instead. */
  onSendTo?(code: string): void;
  /** The code is for a live board: join it. */
  onJoin?(code: string): void;
}

/** This device scans (or types) the code the other device is showing. */
export function ScanToReceive({ status, onStatus, initialCode, onSendTo, onJoin }: ScanToReceiveProps) {
  const session = useRef<{ cancel(): void } | null>(null);
  const started = status !== null && status.stage !== 'error';

  /** A scanned or typed code: receive with it, or, if the other device is receiving, send to it. */
  const connect = (text: string) => {
    if (session.current) return;
    const link = handoffLink(text);
    if (link.kind === 'send' && onSendTo) return onSendTo(link.code);
    if (link.kind === 'join' && onJoin) return onJoin(link.code);
    session.current = startReceiving(text, (s) => {
      if (s.stage === 'error') session.current = null;
      // The code was shown by a device waiting to receive: send to it instead.
      if (s.swap === 'send' && onSendTo) return onSendTo(link.code);
      // The code is a live board's: join it.
      if (s.swap === 'live' && onJoin) return onJoin(link.code);
      onStatus(s);
    });
  };

  // The camera, until a code is found (or one is typed).
  const { video, camera } = useQrScanner(!(started || initialCode), connect);

  useEffect(
    () => () => {
      session.current?.cancel();
      session.current = null;
    },
    [],
  );

  // Opened from a handoff link: start straight away.
  useEffect(() => {
    if (initialCode) connect(initialCode);
  }, [initialCode]); // eslint-disable-line react-hooks/exhaustive-deps

  // A typed code shows only its progress; the field to retype it sits below.
  if (started || initialCode) return null;
  return (
    <>
      <p className="sheet__note">
        On the other device, choose “Hand off” (or Receive → Show a code), then point this camera at the code.
      </p>
      {camera !== 'off' && !initialCode && (
        <video ref={video} className="handoff__video" muted playsInline aria-label="Camera, looking for the code" />
      )}
      {camera === 'off' && <p className="sheet__note">The camera isn't available here: type the code below.</p>}
    </>
  );
}
