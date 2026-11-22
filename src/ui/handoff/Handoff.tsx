import { useEffect, useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';
import { startReceiving, startSending, startSendingTo, startShowingToReceive, type Showing, type Status } from '../../handoff/link';
import { handoffLink, secretFromCode } from '../../handoff/seal';
import type { NoteMeta } from '../../store/db';
import { Segmented } from '../controls/controls';

/** What a status says, in a line. */
function statusLine(s: Status | null): string {
  if (!s) return '';
  switch (s.stage) {
    case 'preparing':
      return 'Getting the notes ready…';
    case 'waiting':
      return 'Waiting for your other device…';
    case 'connecting':
      return 'Reaching the other device…';
    case 'sending':
      return 'Handing over…';
    case 'receiving':
      return 'Receiving…';
    case 'saving':
      return 'Saving the notes…';
    default:
      return s.message ?? '';
  }
}

function Progress({ status }: { status: Status | null }) {
  if (!status || (status.stage !== 'sending' && status.stage !== 'receiving')) return null;
  return (
    <div className="handoff__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((status.progress ?? 0) * 100)}>
      <span style={{ width: `${Math.round((status.progress ?? 0) * 100)}%` }} />
    </div>
  );
}

function StatusLine({ status }: { status: Status | null }) {
  return (
    <>
      <p className={status?.stage === 'error' ? 'handoff__status handoff__status--error' : 'handoff__status'} role="status">
        {statusLine(status)}
      </p>
      <Progress status={status} />
    </>
  );
}

function Foot({ status, onClose }: { status: Status | null; onClose(): void }) {
  const over = status?.stage === 'done' || status?.stage === 'error';
  return (
    <div className="handoff__foot">
      <span />
      <button type="button" className={over ? 'solid-button' : 'soft-button'} onClick={onClose}>
        {over ? 'Done' : 'Cancel'}
      </button>
    </div>
  );
}

/** A code to scan, and the same code in letters, while it is still waiting for the other device. */
function ShowCode({ showing, note }: { showing: Showing | null; note: string }) {
  const svg = useMemo(() => {
    if (!showing) return '';
    const qr = qrcode(0, 'M');
    qr.addData(showing.qrText);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }, [showing]);
  return (
    <>
      <p className="sheet__note">{note}</p>
      <div className="handoff__qr" aria-label="QR code to scan" dangerouslySetInnerHTML={{ __html: svg }} />
      {showing && (
        <p className="handoff__code" aria-label={`Or type this code: ${showing.code}`}>
          {showing.code}
        </p>
      )}
    </>
  );
}

const moving = (s: Status | null) => !!s && s.stage !== 'waiting' && s.stage !== 'preparing';

/**
 * Handing notes to another device: pick them (unless already chosen). Then either show a
 * code for the other device to scan, or, with `to` (the other device showed its code and
 * this one scanned it), send them straight there.
 */
export function HandoffPanel({ noteIds, notes, to, onClose }: { noteIds: string[] | null; notes?: NoteMeta[]; to?: string; onClose(): void }) {
  const [chosen, setChosen] = useState<string[] | null>(noteIds);
  /** Null until changed: the three most recently changed notes. */
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [showing, setShowing] = useState<Showing | null>(null);

  useEffect(() => {
    if (!chosen) return;
    if (to) {
      const s = startSendingTo(to, chosen, setStatus);
      return () => s.cancel();
    }
    const s = startSending(chosen, setStatus);
    setShowing(s);
    return () => s.cancel();
  }, [chosen, to]);

  if (!chosen) {
    const list = notes ?? [];
    const sel = picked ?? new Set(list.slice(0, 3).map((n) => n.id));
    return (
      <div className="handoff">
        <p className="sheet__note">
          {to
            ? 'Pick the notes to send to your other device.'
            : 'Pick the notes to take with you. Then scan the code with your other device’s camera.'}
        </p>
        <ul className="handoff__pick">
          {list.map((n) => (
            <li key={n.id}>
              <label>
                <input
                  type="checkbox"
                  checked={sel.has(n.id)}
                  onChange={(e) => {
                    const next = new Set(sel);
                    if (e.target.checked) next.add(n.id);
                    else next.delete(n.id);
                    setPicked(next);
                  }}
                />
                <span>{n.title}</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="handoff__foot">
          <button type="button" className="soft-button" onClick={() => setPicked(new Set(list.map((n) => n.id)))}>
            All notes
          </button>
          <span />
          <button type="button" className="solid-button" disabled={sel.size === 0} onClick={() => setChosen([...sel])}>
            {to ? 'Send' : 'Hand off'} {sel.size === 1 ? '1 note' : `${sel.size} notes`}
          </button>
        </div>
      </div>
    );
  }

  const over = status?.stage === 'done' || status?.stage === 'error';
  return (
    <div className="handoff">
      {!to && !over && !moving(status) && (
        <ShowCode showing={showing} note="Scan this with your other device’s camera, or open Glassnote there, tap Receive and scan it." />
      )}
      <StatusLine status={status} />
      <Foot status={status} onClose={onClose} />
    </div>
  );
}

/** The browser's own QR reader, where there is one. */
interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
const BarcodeDetectorCtor = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;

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
  initialCode,
}: {
  onReceived(): void;
  onClose(): void;
  /** The scanned code belongs to a device waiting to receive: pick notes to send it instead. */
  onSendTo?(code: string): void;
  /** A code from a handoff link that was opened: received at once, without the camera. */
  initialCode?: string;
}) {
  const [mode, setMode] = useState<ReceiveMode>(() => (initialCode || !showsByDefault() ? 'scan' : 'show'));
  const [status, setStatus] = useState<Status | null>(null);
  const report = (s: Status) => {
    setStatus(s);
    if (s.stage === 'done') onReceived();
  };
  return (
    <div className="handoff">
      {!moving(status) && !initialCode && (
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
      {mode === 'show' ? (
        <ShowToReceive key="show" status={status} onStatus={report} />
      ) : (
        <ScanToReceive key="scan" status={status} onStatus={report} initialCode={initialCode} onSendTo={onSendTo} />
      )}
      <StatusLine status={status} />
      <Foot status={status} onClose={onClose} />
    </div>
  );
}

/** This device shows a code; the other scans it, picks notes and sends them here. */
function ShowToReceive({ status, onStatus }: { status: Status | null; onStatus(s: Status): void }) {
  const [showing, setShowing] = useState<Showing | null>(null);
  useEffect(() => {
    const s = startShowingToReceive(onStatus);
    setShowing(s);
    return () => s.cancel();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (moving(status) || status?.stage === 'done') return null;
  return <ShowCode showing={showing} note="Scan this with your phone’s camera, then pick the notes to send here." />;
}

/** This device scans (or types) the code the other device is showing. */
function ScanToReceive({
  status,
  onStatus,
  initialCode,
  onSendTo,
}: {
  status: Status | null;
  onStatus(s: Status): void;
  initialCode?: string;
  onSendTo?(code: string): void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [typed, setTyped] = useState(initialCode ?? '');
  const [camera, setCamera] = useState<'starting' | 'on' | 'off'>('starting');
  const session = useRef<{ cancel(): void } | null>(null);
  const started = status !== null && status.stage !== 'error';

  /** A scanned or typed code: receive with it, or, if the other device is receiving, send to it. */
  const use = (text: string) => {
    if (session.current) return;
    const link = handoffLink(text);
    if (link.kind === 'send' && onSendTo) return onSendTo(link.code);
    session.current = startReceiving(text, (s) => {
      if (s.stage === 'error') session.current = null;
      // The code was shown by a device waiting to receive: send to it instead.
      if (s.swap && onSendTo) return onSendTo(link.code);
      onStatus(s);
    });
  };

  useEffect(
    () => () => {
      session.current?.cancel();
      session.current = null;
    },
    [],
  );

  // Opened from a handoff link: start straight away.
  useEffect(() => {
    if (initialCode) use(initialCode);
  }, [initialCode]); // eslint-disable-line react-hooks/exhaustive-deps

  // The camera, until a code is found (or one is typed).
  useEffect(() => {
    if (started || initialCode) return;
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const canvas = document.createElement('canvas');
    const detector = BarcodeDetectorCtor ? new BarcodeDetectorCtor({ formats: ['qr_code'] }) : null;
    const look = async () => {
      const v = video.current;
      if (stopped) return;
      if (!v || v.readyState < 2) {
        timer = window.setTimeout(() => void look(), 120);
        return;
      }
      let text: string | null = null;
      try {
        if (detector) {
          text = (await detector.detect(v))[0]?.rawValue ?? null;
        } else {
          canvas.width = v.videoWidth;
          canvas.height = v.videoHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(v, 0, 0);
          text = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? null;
        }
      } catch {
        text = null;
      }
      if (text && secretFromCode(text)) {
        use(text);
        return;
      }
      if (!stopped) timer = window.setTimeout(() => void look(), 180);
    };
    if (!navigator.mediaDevices) setCamera('off');
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((s) => {
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play();
        }
        setCamera('on');
        void look();
      })
      .catch(() => setCamera('off'));
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [started]); // eslint-disable-line react-hooks/exhaustive-deps

  if (started) return null;
  return (
    <>
      <p className="sheet__note">On the other device, choose “Hand off” (or Receive → Show a code), then point this camera at the code.</p>
      {camera !== 'off' && !initialCode && <video ref={video} className="handoff__video" muted playsInline aria-label="Camera, looking for the code" />}
      {camera === 'off' && <p className="sheet__note">The camera isn't available here: type the code instead.</p>}
      <form
        className="handoff__type"
        onSubmit={(e) => {
          e.preventDefault();
          session.current = null;
          use(typed);
        }}
      >
        <input
          aria-label="Handoff code"
          placeholder="XXXX-XXXX-XXXX-XXXX-X"
          value={typed}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setTyped(e.target.value)}
        />
        <button type="submit" className="solid-button" disabled={handoffLink(typed).code.replace(/[\s-]/g, '').length < 17}>
          Connect
        </button>
      </form>
    </>
  );
}
