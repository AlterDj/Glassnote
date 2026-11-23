import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { secretFromCode } from '../seal';

/** The browser's own QR reader, where there is one. */
interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
const BarcodeDetectorCtor = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => Detector })
  .BarcodeDetector;

/** Whether the camera is coming on, showing, or not available here. */
export type CameraState = 'starting' | 'on' | 'off';

/**
 * The back camera, looking for a Glassnote code while `active`: the browser's own QR
 * reader where there is one, jsQR otherwise. `onCode` gets the first code found; the
 * camera stops when it is no longer active or the screen goes.
 */
export function useQrScanner(active: boolean, onCode: (text: string) => void) {
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<CameraState>('starting');

  useEffect(() => {
    if (!active) return;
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
          text =
            jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? null;
        }
      } catch {
        text = null;
      }
      if (text && secretFromCode(text)) {
        onCode(text);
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
    // Started once per activation, with the handler of that moment.
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  return { video, camera };
}
