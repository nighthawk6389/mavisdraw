import type { TextRun } from '@mavisdraw/types';
import type { FormattedText } from '@mavisdraw/math';
import { readWords } from './flowLabel';

/** An attribute of a class or something it does, as it's shown in its box. */
export interface ClassMember extends FormattedText {
  isMethod: boolean;
}

const WORD = /[\p{L}\p{N}_$?]/u;

/** Types with a type of their own, which Mermaid has between tildes: `List~int~` is `List<int>`. */
export function generic(words: string): string {
  let depth = 0;
  const read = words.replace(/~/g, (sign, at: number) => {
    const [before, after] = [words[at - 1] ?? '', words[at + 1] ?? ''];
    if (depth > 0 && !WORD.test(after)) {
      depth--;
      return '>';
    }
    // (One at the start is who can see it: `~size`)
    if (!/[^\s~]/.test(after) || !WORD.test(before)) return sign;
    depth++;
    return '<';
  });
  return depth === 0 ? read : words;
}

/** Where the bracket that's opened at `from` is closed, or -1. */
function closedAt(words: string, from: number): number {
  let depth = 0;
  for (let at = from; at < words.length; at++) {
    if (words[at] === '(') depth++;
    if (words[at] === ')' && --depth === 0) return at;
  }
  return -1;
}

/** A line of a class: `+List~int~ sizes`, `+draw(int x)* bool`. Static is underlined, abstract in italics. */
export function memberOf(written: string): ClassMember {
  let said = readWords(written.replace(/;\s*$/, '')).text;
  const opens = said.indexOf('(');
  const closes = opens < 0 ? -1 : closedAt(said, opens);
  const isMethod = closes > 0;
  let sign: string | undefined;
  if (isMethod) {
    const [, first, returns, last] = /^\s*([$*])?\s*(.*?)\s*([$*])?$/.exec(said.slice(closes + 1))!;
    sign = first ?? last;
    const type = returns.replace(/^:\s*/, '');
    said = `${said.slice(0, closes + 1)}${type ? ` : ${type}` : ''}`;
  } else {
    sign = /\S([$*])$/.exec(said)?.[1];
    if (sign) said = said.slice(0, -1).trim();
  }
  const text = generic(said);
  const format: Omit<TextRun, 'text'> | null =
    sign === '$' ? { underline: true } : sign === '*' ? { italic: true } : null;
  return { text, isMethod, ...(format ? { runs: [{ text, ...format }] } : {}) };
}
