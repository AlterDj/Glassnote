import { useEffect, useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';
import { startReceiving, startSending, type Status } from '../../handoff/link';
import { secretFromCode } from '../../handoff/seal';
import type { NoteMeta } from '../../store/db';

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

/**
 * Handing notes to another device: pick them (unless already chosen), then a QR code
 * and the same code in letters, valid for two minutes, until the other device has them.
 */
export function HandoffPanel({ noteIds, notes, onClose }: { noteIds: string[] | null; notes?: NoteMeta[]; onClose(): void }) {
  const [chosen, setChosen] = useState<string[] | null>(noteIds);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(notes?.slice(0, 3).map((n) => n.id)));
  const [status, setStatus] = useState<Status | null>(null);
  const [session, setSession] = useState<{ code: string; qrText: string; cancel(): void } | null>(null);

  useEffect(() => {
    if (!chosen) return;
    const s = startSending(chosen, setStatus);
    setSession(s);
    return () => s.cancel();
  }, [chosen]);

  const qrSvg = useMemo(() => {
    if (!session) return '';
    const qr = qrcode(0, 'M');
    qr.addData(session.qrText);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }, [session]);

  if (!chosen) {
    const list = notes ?? [];
    return (
      <div className="handoff">
        <p className="sheet__note">Pick the notes to take with you. Open Glassnote on the other device and choose “Receive from another device”.</p>
        <ul className="handoff__pick">
          {list.map((n) => (
            <li key={n.id}>
              <label>
                <input
                  type="checkbox"
                  checked={picked.has(n.id)}
                  onChange={(e) => {
                    const next = new Set(picked);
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
          <button type="button" className="solid-button" disabled={picked.size === 0} onClick={() => setChosen([...picked])}>
            Hand off {picked.size === 1 ? '1 note' : `${picked.size} notes`}
          </button>
        </div>
      </div>
    );
  }

  const done = status?.stage === 'done';
  const failed = status?.stage === 'error';
  return (
    <div className="handoff">
      {!done && !failed && (
        <>
          <p className="sheet__note">Scan this with your other device’s camera, or open Glassnote there, tap Receive and point it here.</p>
          <div className="handoff__qr" aria-label="QR code to scan" dangerouslySetInnerHTML={{ __html: qrSvg }} />
          {session && (
            <p className="handoff__code" aria-label={`Or type this code: ${session.code}`}>
              {session.code}
            </p>
          )}
        </>
      )}
      <p className={failed ? 'handoff__status handoff__status--error' : 'handoff__status'} role="status">
        {statusLine(status)}
      </p>
      <Progress status={status} />
      <div className="handoff__foot">
        <span />
        <button type="button" className={done || failed ? 'solid-button' : 'soft-button'} onClick={onClose}>
          {done || failed ? 'Done' : 'Cancel'}
        </button>
      </div>
    </div>
  );
}

/** The browser's own QR reader, where there is one. */
interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
const BarcodeDetectorCtor = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;

/**
 * Receiving notes from another device: the camera looks for the other device's QR code,
 * or the code can be typed. The notes land in the library.
 */
export function ReceivePanel({
  onReceived,
  onClose,
  initialCode,
}: {
  onReceived(): void;
  onClose(): void;
  /** A code from a handoff link that was opened: received at once, without the camera. */
  initialCode?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [typed, setTyped] = useState(initialCode ?? '');
  const [camera, setCamera] = useState<'starting' | 'on' | 'off'>('starting');
  const [status, setStatus] = useState<Status | null>(null);
  const session = useRef<{ cancel(): void } | null>(null);
  const started = status !== null;

  const receive = (code: string) => {
    if (session.current) return;
    session.current = startReceiving(code, (s) => {
      setStatus(s);
      if (s.stage === 'done') onReceived();
      if (s.stage === 'error') session.current = null;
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
    if (initialCode) receive(initialCode);
  }, [initialCode]); // eslint-disable-line react-hooks/exhaustive-deps

  // The camera, until a code is found (or one is typed).
  useEffect(() => {
    if (started || initialCode) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    const canvas = document.createElement('canvas');
    const detector = BarcodeDetectorCtor ? new BarcodeDetectorCtor({ formats: ['qr_code'] }) : null;
    const look = async () => {
      const v = video.current;
      if (stopped || !v || v.readyState < 2) {
        raf = requestAnimationFrame(() => void look());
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
        receive(text);
        return;
      }
      if (!stopped) raf = window.setTimeout(() => void look(), 180) as unknown as number;
    };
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
    if (!navigator.mediaDevices) setCamera('off');
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      clearTimeout(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [started]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = status?.stage === 'done';
  const failed = status?.stage === 'error';
  return (
    <div className="handoff">
      {!started || failed ? (
        <>
          <p className="sheet__note">On the device that has the notes, choose “Hand off”, then point this camera at the code it shows.</p>
          {camera !== 'off' && !initialCode && <video ref={video} className="handoff__video" muted playsInline aria-label="Camera, looking for the code" />}
          {camera === 'off' && <p className="sheet__note">The camera isn't available here: type the code instead.</p>}
          <form
            className="handoff__type"
            onSubmit={(e) => {
              e.preventDefault();
              session.current = null;
              receive(typed);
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
            <button type="submit" className="solid-button" disabled={typed.replace(/[\s-]/g, '').length < 17}>
              Receive
            </button>
          </form>
        </>
      ) : null}
      <p className={failed ? 'handoff__status handoff__status--error' : 'handoff__status'} role="status">
        {statusLine(status)}
      </p>
      <Progress status={status} />
      <div className="handoff__foot">
        <span />
        <button type="button" className={done ? 'solid-button' : 'soft-button'} onClick={onClose}>
          {done ? 'Done' : 'Cancel'}
        </button>
      </div>
    </div>
  );
}
