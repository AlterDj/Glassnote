/**
 * Handing notes to another device: the one-time code, the key and meeting place it
 * gives, and sealing what is sent with that key.
 *
 * The code is 80 random bits shown as 16 letters and digits (plus one to catch typos).
 * Both the encryption key and the id the two devices meet under are derived from it,
 * so the code is all that has to pass between them, by QR or by typing, and the
 * service that introduces the devices never learns the key.
 */

/** Letters and digits that cannot be mistaken for one another (no I, L, O or 1). */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ023456789';
const SECRET_BYTES = 10;
/** What a QR code starts with, so a stray QR code is recognised as not ours. */
export const QR_PREFIX = 'GLASSNOTE-HANDOFF:';

export function newSecret(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(SECRET_BYTES));
}

function toBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function fromBase32(text: string): Uint8Array {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of text) {
    value = (value << 5) | ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}

/** A check letter: changing any one letter, or swapping two neighbours, changes it. */
function checkOf(chars: string): string {
  let sum = 0;
  for (let i = 0; i < chars.length; i++) sum += (i + 1) * ALPHABET.indexOf(chars[i]);
  return ALPHABET[sum % 31];
}

/** The code to show and type: XXXX-XXXX-XXXX-XXXX-C. */
export function codeOf(secret: Uint8Array): string {
  const chars = toBase32(secret);
  return `${chars.match(/.{4}/g)!.join('-')}-${checkOf(chars)}`;
}

/** Where a handoff link carries its code: after the #, which never leaves the browser. */
export const RECEIVE_HASH = '#receive=';
/** A link that asks the device opening it to pick notes and send them to the one showing it. */
export const SEND_HASH = '#send=';
/** QR text for sending, where a link cannot be made. */
const SEND_PREFIX = 'GLASSNOTE-SEND:';
/** A link that joins a live board. */
export const JOIN_HASH = '#join=';
const JOIN_PREFIX = 'GLASSNOTE-JOIN:';

/**
 * Which way notes go for the device that opens a link: `receive` (the other device is
 * sending) or `send` (the other device is waiting to receive).
 */
export type LinkKind = 'receive' | 'send' | 'join';

/** A scanned or opened handoff link: which way notes go for this device, and the code. */
export interface OpenedLink {
  kind: LinkKind;
  code: string;
}

/**
 * This app's own address, when it is an ordinary web page a phone camera can open;
 * null inside a preview frame or anywhere else a link back would lead nowhere.
 */
export function appAddress(): string | null {
  try {
    if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return null;
    if (typeof window !== 'undefined' && window.top !== window) return null;
    return location.origin + location.pathname;
  } catch {
    return null;
  }
}

/**
 * What a QR code carries: a link to this app with the code after the #, so any camera
 * opens Glassnote and it starts at once. Where there is no such link, the code marked as ours.
 */
export const qrTextOf = (secret: Uint8Array, address: string | null = appAddress(), kind: LinkKind = 'receive') =>
  address
    ? address + (kind === 'send' ? SEND_HASH : kind === 'join' ? JOIN_HASH : RECEIVE_HASH) + codeOf(secret)
    : (kind === 'send' ? SEND_PREFIX : kind === 'join' ? JOIN_PREFIX : QR_PREFIX) + codeOf(secret);

/**
 * The code inside a handoff link or marked QR text, and which way it asks notes to go
 * (null for a bare code). Anything else comes back as it is.
 */
export function handoffLink(text: string): { kind: LinkKind | null; code: string } {
  const t = text.trim();
  for (const [hash, kind] of [
    [RECEIVE_HASH, 'receive'],
    [SEND_HASH, 'send'],
    [JOIN_HASH, 'join'],
  ] as const) {
    const at = t.indexOf(hash);
    if (at >= 0) {
      let code = t.slice(at + hash.length);
      try {
        code = decodeURIComponent(code);
      } catch {
        // Not encoded: taken as it is.
      }
      return { kind, code: code.trim() };
    }
  }
  const upper = t.toUpperCase();
  if (upper.startsWith(QR_PREFIX)) return { kind: 'receive', code: t.slice(QR_PREFIX.length).trim() };
  if (upper.startsWith(SEND_PREFIX)) return { kind: 'send', code: t.slice(SEND_PREFIX.length).trim() };
  if (upper.startsWith(JOIN_PREFIX)) return { kind: 'join', code: t.slice(JOIN_PREFIX.length).trim() };
  return { kind: null, code: t };
}

/** The code inside a handoff link or marked QR text; anything else is returned as it is. */
export const receiveCodeFrom = (text: string): string => handoffLink(text).code;

/**
 * A code as it is being typed: tidied (capitals, O as zero, a dash every four) and
 * whether it is whole and correct yet. A pasted link or marked text is kept as it is.
 */
export function formatCode(input: string): { text: string; complete: boolean; valid: boolean } {
  if (/[#:/]/.test(input)) {
    const valid = secretFromCode(input) !== null;
    return { text: input.trim(), complete: valid, valid };
  }
  const chars = [...input.toUpperCase().replace(/O/g, '0')]
    .filter((c) => ALPHABET.includes(c))
    .slice(0, 17)
    .join('');
  const groups = chars.slice(0, 16).match(/.{1,4}/g) ?? [];
  let text = groups.join('-');
  if (chars.length === 17) text += `-${chars[16]}`;
  // A dash appears as soon as a group of four is done, so typing flows on.
  else if (chars.length > 0 && chars.length % 4 === 0 && input.endsWith('-')) text += '-';
  const complete = chars.length === 17;
  return { text, complete, valid: complete && secretFromCode(chars) !== null };
}

/**
 * The secret behind a code, typed, scanned or inside a handoff link. Spaces, dashes and case do not matter,
 * and an O read as a zero is forgiven. Null when it is not a whole, correct code.
 */
export function secretFromCode(input: string): Uint8Array | null {
  let text = receiveCodeFrom(input).toUpperCase();
  text = text.replace(/O/g, '0').replace(/[\s-]/g, '');
  if (text.length !== 17 || [...text].some((c) => !ALPHABET.includes(c))) return null;
  const chars = text.slice(0, 16);
  if (checkOf(chars) !== text[16]) return null;
  return fromBase32(chars);
}

const enc = new TextEncoder();

/** The id the two devices meet under: from the secret, revealing nothing of the key. */
export async function meetingIdOf(secret: Uint8Array): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new Uint8Array([...enc.encode('glassnote meeting'), ...secret])),
  );
  return 'glassnote-' + [...digest.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The key what is sent is sealed with, from the secret. */
export async function keyOf(secret: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', secret as BufferSource, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('glassnote handoff v1'), info: enc.encode('notes') },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function through(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Compressed, then encrypted: a fresh 12-byte nonce, then the sealed bytes. */
export async function seal(key: CryptoKey, bytes: Uint8Array): Promise<Uint8Array> {
  const small = await through(bytes, new CompressionStream('gzip'));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, small as BufferSource));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return out;
}

/** Opened and decompressed. Throws when the key is not the one it was sealed with. */
export async function open(key: CryptoKey, sealed: Uint8Array): Promise<Uint8Array> {
  const iv = sealed.slice(0, 12);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, sealed.slice(12) as BufferSource),
  );
  return through(plain, new DecompressionStream('gzip'));
}
