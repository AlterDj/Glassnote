/**
 * What a paragraph of typed text is: a list item, a to-do, a quote or a callout. Kept
 * apart from the layout (blocks.ts) so the markup reader (richText.ts) can use it too.
 */

export type BlockKind = 'bullet' | 'number' | 'todo' | 'quote' | 'callout';
export const BLOCK_KINDS: BlockKind[] = ['bullet', 'number', 'todo', 'quote', 'callout'];

export const CALLOUT_ICONS = ['💡', '⚠️', 'ℹ️', '✅', '📌', '❗'] as const;
export type CalloutIcon = (typeof CALLOUT_ICONS)[number];

export type CalloutTone = 'yellow' | 'blue' | 'green' | 'red' | 'grey';
export const CALLOUT_TONES: CalloutTone[] = ['yellow', 'blue', 'green', 'red', 'grey'];

/** What a paragraph is. Absent fields are the defaults: level 0, not done, 💡 on yellow. */
export interface Block {
  kind: BlockKind;
  /** Lists and to-dos: how far in, 0–3. */
  level?: number;
  /** To-dos: ticked. */
  done?: true;
  icon?: CalloutIcon;
  tone?: CalloutTone;
}

export const MAX_LEVEL = 3;
export const isList = (k: BlockKind | undefined) => k === 'bullet' || k === 'number' || k === 'todo';

/** The blocks tidied for a text: one per paragraph at most, no trailing plain ones. Undefined when none. */
export function normalizeBlocks(
  text: string,
  blocks: readonly (Block | null)[] | undefined,
): (Block | null)[] | undefined {
  if (!blocks?.length) return undefined;
  const count = text.split('\n').length;
  const out = blocks.slice(0, count).map((b) => (b ? tidyBlock(b) : null));
  while (out.length && !out[out.length - 1]) out.pop();
  return out.length ? out : undefined;
}

/** A block with only what it needs: no default values, nothing that does not apply to its kind. */
export function tidyBlock(b: Block): Block {
  const out: Block = { kind: b.kind };
  if (isList(b.kind) && b.level) out.level = Math.max(0, Math.min(MAX_LEVEL, Math.round(b.level)));
  if (b.kind === 'todo' && b.done) out.done = true;
  if (b.kind === 'callout') {
    if (b.icon && b.icon !== CALLOUT_ICONS[0]) out.icon = b.icon;
    if (b.tone && b.tone !== 'yellow') out.tone = b.tone;
  }
  return out;
}
