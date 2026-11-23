import { useEffect, useState } from 'react';
import { startShowingToReceive, type Showing, type Status } from '../link';
import { moving } from './HandoffStatus';
import { ShowCode } from './ShowCode';

/** This device shows a code; the other scans it, picks notes and sends them here. */
export function ShowToReceive({ status, onStatus }: { status: Status | null; onStatus(s: Status): void }) {
  const [showing, setShowing] = useState<Showing | null>(null);
  useEffect(() => {
    const s = startShowingToReceive(onStatus);
    setShowing(s);
    return () => s.cancel();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (moving(status) || status?.stage === 'done') return null;
  return <ShowCode showing={showing} note="Scan this with your phone’s camera, then pick the notes to send here." />;
}
