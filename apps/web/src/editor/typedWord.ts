/**
 * Typing onto the one selected shape writes its label (Lucidchart, draw.io,
 * Miro), but a tool's letter still picks that tool at once (draw a box,
 * press R, draw another). Which one a letter meant shows from what comes
 * next: a click means the tool was wanted (the caller forgets the word on
 * any pointer press); a letter that isn't a tool's, or a tool letter right
 * on the heels of the last, means it was the start of a word. A tool letter
 * after a pause picks that tool instead (R, then E: an ellipse after all)
 * and the word keeps growing, so a slow typist's "api" is still "api". Space
 * is kept the same way ("a cache"): it pans while it's held, but a letter
 * after it says it was between two words.
 */

/** A tool letter this soon after the last letter is part of a word, not a new tool. */
export const TYPING_BURST_MS = 400;

/** The letters typed onto a shape since the last click, each of which picked a tool. */
export interface TypedWord {
  id: string;
  keys: string;
  at: number;
}

export type TypedKey =
  /** Write `text` into shape `id`'s label (the tools the word picked go back). */
  | { action: 'label'; id: string; text: string }
  /** Pick the letter's tool; `word` is what's been typed so far, in case more follows. */
  | { action: 'tool'; word: TypedWord }
  /** Nothing to do with a label: nothing typeable is selected. */
  | { action: 'pass' };

/**
 * What a character typed now means. `word`: the letters typed onto a shape
 * since the last click (null if none); `toolKey`: whether this one is a
 * tool's letter; `selected`: the one selected shape that can be typed into.
 */
export function readTypedKey(
  word: TypedWord | null,
  key: string,
  toolKey: boolean,
  selected: string | null,
  now: number,
): TypedKey {
  // A word on a shape that's no longer the selection is over
  const pending = word && word.id === selected ? word : null;
  if (pending) {
    if (!toolKey || pending.keys.endsWith(' ') || now - pending.at < TYPING_BURST_MS) {
      return { action: 'label', id: pending.id, text: pending.keys + key };
    }
    return { action: 'tool', word: { id: pending.id, keys: pending.keys + key, at: now } };
  }
  if (!selected) return { action: 'pass' };
  if (!toolKey) return { action: 'label', id: selected, text: key };
  return { action: 'tool', word: { id: selected, keys: key, at: now } };
}
