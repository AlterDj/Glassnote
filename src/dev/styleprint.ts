/**
 * Proof that a stylesheet change alters nothing: every element's computed style (and its
 * ::before/::after) is recorded for a screen, before and after the change, and compared.
 * Run from the console on the dev server, on the same screen both times:
 *   const sp = await import('/src/dev/styleprint.ts');
 *   await sp.take('library', 'before');   // … change the CSS, reload, same screen …
 *   await sp.take('library', 'after');
 *   await sp.diff('library');             // 'identical', or what differs
 * Prints are kept in their own IndexedDB database, 'styleprint'. Never imported by the app.
 */

type Style = Record<string, string>;
type Print = Record<string, Style>;

/** Where an element sits: its tag, first classes and position, from the body down. */
function path(el: Element): string {
  const parts: string[] = [];
  for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) {
    const i = e.parentElement ? [...e.parentElement.children].indexOf(e) : 0;
    const cls =
      typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.') : '';
    parts.unshift(`${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}:${i}`);
  }
  return parts.join('>');
}

function styleOf(el: Element, pseudo?: string): Style {
  const cs = getComputedStyle(el, pseudo);
  const out: Style = {};
  for (let k = 0; k < cs.length; k++) out[cs[k]] = cs.getPropertyValue(cs[k]);
  return out;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('styleprint', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('prints');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function put(key: string, value: Print): Promise<void> {
  const d = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = d.transaction('prints', 'readwrite');
    tx.objectStore('prints').put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  d.close();
}

async function get(key: string): Promise<Print | undefined> {
  const d = await open();
  const v = await new Promise<Print | undefined>((resolve, reject) => {
    const q = d.transaction('prints').objectStore('prints').get(key);
    q.onsuccess = () => resolve(q.result as Print | undefined);
    q.onerror = () => reject(q.error);
  });
  d.close();
  return v;
}

/** Record the screen as it is now; returns how many elements were recorded. */
export async function take(name: string, phase: 'before' | 'after'): Promise<number> {
  const out: Print = {};
  for (const el of document.querySelectorAll('body *')) {
    const p = path(el);
    out[p] = styleOf(el);
    for (const ps of ['::before', '::after']) {
      const s = styleOf(el, ps);
      if (s.content && s.content !== 'none' && s.content !== 'normal') out[p + ps] = s;
    }
  }
  await put(`${name}|${phase}`, out);
  return Object.keys(out).length;
}

/**
 * Properties the browser resolves from the layout (sizes, offsets, grid tracks): these
 * follow the window's size, not the stylesheet's order, so they are left out by default.
 */
const LAYOUT =
  /^(width|height|min-width|min-height|max-width|max-height|block-size|inline-size|min-block-size|min-inline-size|max-block-size|max-inline-size|top|left|right|bottom|inset.*|transform-origin|perspective-origin|grid-template-(columns|rows)|d|r|rx|ry|cx|cy|x|y)$/;

/** 'identical', or the elements and properties that differ between before and after. */
export async function diff(name: string, { layout = false } = {}): Promise<string> {
  const a = await get(`${name}|before`);
  const b = await get(`${name}|after`);
  if (!a || !b) return `missing ${a ? 'after' : 'before'}`;
  const out: string[] = [];
  for (const p of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!a[p] || !b[p]) {
      out.push(`${a[p] ? 'gone' : 'new'}: ${p}`);
      continue;
    }
    const props = Object.keys(a[p]).filter((k) => a[p][k] !== b[p][k] && (layout || !LAYOUT.test(k)));
    if (props.length)
      out.push(
        `${p}: ${props
          .slice(0, 6)
          .map((k) => `${k} ${a[p][k]} -> ${b[p][k]}`)
          .join('; ')}`,
      );
  }
  if (!out.length) return 'identical';
  return out.slice(0, 25).join('\n') + (out.length > 25 ? `\n… ${out.length} in all` : '');
}
