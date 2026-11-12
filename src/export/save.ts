/** Handing a finished file to the person: the system share sheet, or a plain save. */

export type Handed = 'shared' | 'saved' | 'cancelled';

interface HostDownloads {
  save(request: { filename: string; data: Blob }): Promise<unknown>;
}

interface HostWindow {
  claude?: { use?: (name: string) => Promise<HostDownloads | null> };
}

/**
 * Some pages that embed the app do not let it download directly and offer their own
 * save dialog instead. Asked for once, early, because the answer can take a moment.
 */
let hostDownloads: Promise<HostDownloads | null> | null = null;

function host(): Promise<HostDownloads | null> {
  hostDownloads ??= (async () => {
    try {
      return (await (window as HostWindow).claude?.use?.('downloads')) ?? null;
    } catch {
      return null;
    }
  })();
  return hostDownloads;
}

if (typeof window !== 'undefined') void host();

/** Can this device share files to other apps? */
export function canShareFiles(): boolean {
  try {
    const probe = new File([''], 'probe.png', { type: 'image/png' });
    return !!navigator.canShare?.({ files: [probe] });
  } catch {
    return false;
  }
}

/** Save a file to the device. */
export async function saveFile(name: string, blob: Blob): Promise<Handed> {
  // Wait briefly for an embedding page to answer; on the open web there is none.
  const embedded = await Promise.race([
    host(),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
  ]);
  if (embedded) {
    try {
      await embedded.save({ filename: name, data: blob });
      return 'saved';
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'declined') return 'cancelled';
      if (code === 'rate_limited' || code === 'too_large' || code === 'rejected_extension') {
        throw err;
      }
      // Saving through the host is unavailable here; fall back to a direct download.
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'saved';
}

/** Open the system share sheet with the file; falls back to saving where sharing is not allowed. */
export async function shareFile(name: string, blob: Blob): Promise<Handed> {
  const file = new File([blob], name, { type: blob.type });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    }
  } catch (err) {
    if ((err as DOMException | null)?.name === 'AbortError') return 'cancelled';
    // Sharing is blocked in this window (an embedded page, for instance): save instead.
  }
  return saveFile(name, blob);
}
