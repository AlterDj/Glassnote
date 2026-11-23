import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { type Showing } from '../link';

/** A code to scan, and the same code in letters, while it is still waiting for the other device. */
export function ShowCode({
  showing,
  note,
}: {
  showing: Pick<Showing, 'code' | 'qrText'> | null | undefined;
  note: string;
}) {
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
        <div className="handoff__code-row">
          <p className="handoff__code" aria-label={`Or type this code: ${showing.code}`}>
            {showing.code}
          </p>
          <CopyButton text={showing.code} />
        </div>
      )}
    </>
  );
}

/** Copies a code, for pasting on another computer or sending in a message. */
export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  if (!navigator.clipboard) return null;
  return (
    <button
      type="button"
      className="soft-button handoff__copy"
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => undefined,
        )
      }
    >
      {copied ? 'Copied' : label}
    </button>
  );
}
