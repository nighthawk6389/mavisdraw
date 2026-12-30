/**
 * Reader for Mermaid's sequence diagrams (`sequenceDiagram`): who takes
 * part, and what passes between them, in the order it's written. Where it
 * all goes is worked out where words can be measured
 * (apps/web/src/import/sequenceLayout.ts).
 */

import type { Arrowhead } from '@mavisdraw/types';
import type { FormattedText } from '@mavisdraw/math';
import { readWords } from './flowLabel';
import { colourOf } from './flowStyle';
import { MermaidParseError, titleAbove, unfence } from './parse';

/** What a participant is, when it says (`actor A`, `participant A@{ "type": "database" }`). */
export type ParticipantKind =
  | 'participant'
  | 'actor'
  | 'boundary'
  | 'control'
  | 'entity'
  | 'database'
  | 'collections'
  | 'queue';

/** The icon each kind of participant has beside its name. */
export const KIND_ICONS: Partial<Record<ParticipantKind, string>> = {
  actor: 'user',
  database: 'database',
  boundary: 'app-window',
  control: 'cog',
  entity: 'file-text',
  collections: 'boxes',
  queue: 'list-ordered',
};

export interface SequenceParticipant {
  id: string;
  name: FormattedText;
  kind: ParticipantKind;
  /** The group it's in (`box`), by its place among them. */
  box?: number;
}

/** Blocks of a sequence, by the word each starts with. */
export type FragmentKind = 'loop' | 'alt' | 'opt' | 'par' | 'critical' | 'break';

export interface SequenceMessage {
  type: 'message';
  from: string;
  to: string;
  words: FormattedText;
  dotted: boolean;
  /** How its two ends are drawn. */
  heads: [Arrowhead, Arrowhead];
  /** Its number (`autonumber`). */
  number?: number;
}

export interface SequenceNote {
  type: 'note';
  side: 'left' | 'right' | 'over';
  /** Who it's beside; the first and last it's over. */
  of: string[];
  words: FormattedText;
}

/** What happens, one thing under the other. */
export type SequenceStep =
  | SequenceMessage
  | SequenceNote
  /** Someone starts (or stops) being busy: a bar on their line. */
  | { type: 'activate' | 'deactivate'; who: string }
  /** Someone is only there from the next message on, or up to it. */
  | { type: 'create' | 'destroy'; who: string }
  | { type: 'open'; kind: FragmentKind; words: FormattedText }
  /** A coloured band behind what's in it (`rect`). */
  | { type: 'open'; kind: 'rect'; color?: string }
  /** The next part of a block (`else`, `and`, `option`). */
  | { type: 'next'; words: FormattedText }
  | { type: 'close' };

export interface MermaidSequence {
  title?: string;
  participants: Map<string, SequenceParticipant>;
  boxes: { title: string; color?: string }[];
  steps: SequenceStep[];
}

const HEADER = /^sequenceDiagram\b\s*;?/i;

/** Quick check used to decide whether pasted text is one of these. */
export function isMermaidSequence(text: string): boolean {
  const first = unfence(text)
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith('%%'));
  return !!first && HEADER.test(first);
}

/** The signs of a message, longest first, and how its two ends are drawn. */
const SIGNS: Array<[string, Arrowhead, Arrowhead]> = [
  ['<<-->>', 'triangle', 'triangle'],
  ['<<->>', 'triangle', 'triangle'],
  ['-->>', 'none', 'triangle'],
  ['->>', 'none', 'triangle'],
  ['-->', 'none', 'none'],
  ['->', 'none', 'none'],
];
/** …and those that could also be in a name (`max-x`), looked for if there's none of the others. */
const LESSER: Array<[string, Arrowhead, Arrowhead]> = [
  ['--x', 'none', 'bar'],
  ['-x', 'none', 'bar'],
  // (Nobody waits for an answer: an open head)
  ['--)', 'none', 'arrow'],
  ['-)', 'none', 'arrow'],
];

/** `A->>+B: words`, or null when it isn't a message. */
function readMessage(line: string): {
  from: string;
  to: string;
  sign: (typeof SIGNS)[number];
  busy: string;
  text: string;
} | null {
  // (What's said may have arrows in it)
  const colon = line.indexOf(':');
  const who = colon < 0 ? line : line.slice(0, colon);
  for (const signs of [SIGNS, LESSER]) {
    let first: { at: number; sign: (typeof SIGNS)[number] } | null = null;
    for (const sign of signs) {
      const at = who.indexOf(sign[0], 1);
      if (at > 0 && (!first || at < first.at)) first = { at, sign };
    }
    if (!first) continue;
    const { at, sign } = first;
    // `()`: from or to the line itself rather than a bar on it
    const from = who
      .slice(0, at)
      .replace(/\(\)\s*$/, '')
      .trim();
    const [, busy, to] = /^\s*(?:\(\))?\s*([+-]?)\s*(?:\(\))?\s*(.*?)\s*$/.exec(
      who.slice(at + sign[0].length),
    )!;
    if (!from || !to) return null;
    return { from, to, sign, busy, text: colon < 0 ? '' : line.slice(colon + 1) };
  }
  return null;
}

const FRAGMENT = /^(loop|alt|opt|par|par_over|critical|break)\b\s*(.*)$/i;
const NEXT = /^(else|and|option)\b\s*(.*)$/i;
/** The next part of each block. */
const PARTS: Partial<Record<string, string>> = { alt: 'else', par: 'and', critical: 'option' };
/** A line that starts with one of the language's own words, and isn't a message from it. */
const KEYWORD =
  /^(?:participant|actor|create|destroy|activate|deactivate|note|box|rect|loop|alt|opt|par|par_over|critical|break|else|and|option|end|autonumber|title|links?|properties|details|accTitle|accDescr)(?=[\s:;]|$)(?!\s*(?:<<)?--?[>x)])/i;
const PASSED_OVER = /^(links?|properties|details|accTitle|accDescr)\b/i;

/** `wrap:` says to break long lines: they are here. */
const words = (text: string): FormattedText =>
  readWords(text.replace(/^\s*:?\s*(?:no)?wrap\s*:/i, ''));

/** A colour behind things: a see-through one as it looks on white paper. */
function paperColour(css: string): string | undefined {
  const color = colourOf(css.trim().toLowerCase());
  const alpha = parseFloat(/^rgba\((?:[^,]+,){3}\s*([\d.]+%?)/i.exec(css.trim())?.[1] ?? '1');
  if (!color || !(alpha > 0 && alpha < 1)) return color;
  return color.replace(/[0-9a-f]{2}/g, (two) =>
    Math.round(255 - (255 - parseInt(two, 16)) * alpha)
      .toString(16)
      .padStart(2, '0'),
  );
}

/** A box's colour, if it has one, and its title: `rgb(200, 220, 240) Backend`. */
function boxOf(rest: string): { title: string; color?: string } {
  const [, first, after] = /^((?:rgba?|hsla?)\([^)]*\)|\S+)\s*(.*)$/i.exec(rest) ?? [];
  if (!first) return { title: '' };
  if (first.toLowerCase() === 'transparent') return { title: words(after).text };
  const color = paperColour(first);
  return color ? { title: words(after).text, color } : { title: words(rest).text };
}

/** Statements on one line, one after the other: `A->>B: hi; B->>A: yes`. */
function* statements(line: string): Generator<string> {
  let rest = line;
  // (Not at every `;`: some are in what's said)
  const split =
    /;\s*(?=(?:[^\s:;][^:;]*?(?:->|--?x|--?\))[^:;]*:)|(?:participant|actor|note|loop|alt|opt|par|end|activate|deactivate)\b)/i;
  for (let cut = split.exec(rest); cut; cut = split.exec(rest)) {
    yield rest.slice(0, cut.index).trim();
    rest = rest.slice(cut.index + cut[0].length);
  }
  yield rest.replace(/;\s*$/, '').trim();
}

export function parseMermaidSequence(text: string): MermaidSequence {
  const sequence: MermaidSequence = { participants: new Map(), boxes: [], steps: [] };
  const { participants, boxes, steps } = sequence;
  /** The blocks that are open, innermost last: the word each started with. */
  const open: string[] = [];
  let box: number | undefined;
  let sawHeader = false;
  let numbers: { next: number; by: number } | null = null;
  /** In a description for screen readers over several lines. */
  let describing = false;

  const seen = (id: string): SequenceParticipant => {
    let who = participants.get(id);
    if (!who) {
      who = { id, name: words(id), kind: 'participant' };
      participants.set(id, who);
    }
    return who;
  };

  const declare = (rest: string, actor: boolean, line: number): SequenceParticipant => {
    const [, id, given, alias] =
      /^([^@]+?|"[^"]+")\s*(?:@\{(.*?)\})?\s*(?:(?<=[\s}])as\s+(.*))?$/i.exec(rest) ?? [];
    if (!id) throw new MermaidParseError(`Can't read "${rest}"`, line);
    // (The first `as` is the word: a name can have others)
    const [, plain, named] = !given && !alias ? [] : (/^(.*?)\s+as\s+(.*)$/i.exec(rest) ?? []);
    const who = seen((given === undefined && plain) || id);
    const kind = /["']?type["']?\s*:\s*["']?(\w+)/i.exec(given ?? '')?.[1].toLowerCase();
    const alternate = /["']?alias["']?\s*:\s*(["'])(.*?)\1/i.exec(given ?? '')?.[2];
    if (actor) who.kind = 'actor';
    else if (kind && KINDS.has(kind)) who.kind = kind as ParticipantKind;
    const name = (given === undefined && named) || alias || alternate;
    if (name) who.name = words(name);
    if (box !== undefined) who.box = box;
    return who;
  };

  const read = (line: string, lineNo: number): void => {
    const [, word = '', rest = ''] = /^(\w+)\b\s*(.*)$/.exec(line) ?? [];
    const keyword = word.toLowerCase();
    // (`loop until a -> b` is no message, but someone may be called Note)
    const message = KEYWORD.test(line) ? null : readMessage(line);
    if (message) {
      const from = seen(message.from).id;
      const to = seen(message.to).id;
      const [sign, ...heads] = message.sign;
      const said: SequenceMessage = {
        type: 'message',
        from,
        to,
        words: words(message.text),
        dotted: sign.includes('--'),
        heads,
      };
      if (numbers) {
        said.number = numbers.next;
        // (`autonumber 1 0.1`: not 1.2000000000000002)
        numbers.next = Math.round((numbers.next + numbers.by) * 1000) / 1000;
      }
      // `+`: whoever it's to is busy from here; `-`: whoever it's from was until here
      steps.push(said);
      if (message.busy === '+') steps.push({ type: 'activate', who: to });
      if (message.busy === '-') steps.push({ type: 'deactivate', who: from });
      return;
    }
    if (keyword === 'participant' || keyword === 'actor') {
      declare(rest, keyword === 'actor', lineNo);
    } else if (keyword === 'create') {
      const [, kind, name] = /^(participant|actor)\s+(.*)$/i.exec(rest) ?? [];
      if (!name) throw new MermaidParseError(`Can't read "${line}"`, lineNo);
      const { id } = declare(name, kind.toLowerCase() === 'actor', lineNo);
      steps.push({ type: 'create', who: id });
    } else if (/^(?:activate|deactivate|destroy)$/.test(keyword) && rest) {
      steps.push({ type: keyword as 'activate' | 'deactivate' | 'destroy', who: seen(rest).id });
    } else if (keyword === 'note') {
      const [, where, of, said] = /^(left of|right of|over)\s+([^:]+?)\s*:(.*)$/i.exec(rest) ?? [];
      if (!where) throw new MermaidParseError(`Can't read "${line}"`, lineNo);
      const who = of.split(',').map((id) => seen(id.trim()).id);
      const side = where.split(' ')[0].toLowerCase() as SequenceNote['side'];
      steps.push({ type: 'note', side, of: side === 'over' ? who : [who[0]], words: words(said) });
    } else if (keyword === 'box') {
      box = boxes.push(boxOf(rest)) - 1;
      open.push('box');
    } else if (keyword === 'rect') {
      open.push('rect');
      const color = paperColour(rest);
      steps.push({ type: 'open', kind: 'rect', ...(color ? { color } : {}) });
    } else if (FRAGMENT.test(line)) {
      const kind = keyword === 'par_over' ? 'par' : (keyword as FragmentKind);
      open.push(kind);
      steps.push({ type: 'open', kind, words: words(rest) });
    } else if (NEXT.test(line)) {
      // (Only bands may be in between)
      const inside = open.filter((kind) => kind !== 'rect').at(-1) ?? '';
      if (PARTS[inside] !== keyword) {
        throw new MermaidParseError(`"${word}" outside of a block it's in`, lineNo);
      }
      steps.push({ type: 'next', words: words(rest) });
    } else if (keyword === 'end' && !rest) {
      const ended = open.pop();
      if (!ended) throw new MermaidParseError('"end" with nothing to end', lineNo);
      if (ended === 'box') box = undefined;
      else steps.push({ type: 'close' });
    } else if (keyword === 'autonumber') {
      const [from, by] = rest.split(/\s+/).map(parseFloat);
      if (rest.toLowerCase() === 'off') numbers = null;
      else numbers = { next: from >= 0 ? from : (numbers?.next ?? 1), by: by > 0 ? by : 1 };
    } else if (keyword === 'title') {
      sequence.title = words(rest.replace(/^:/, '')).text;
    } else if (PASSED_OVER.test(line)) {
      describing = /^accDescr\s*\{[^}]*$/i.test(line);
    } else {
      throw new MermaidParseError(`Can't read "${line}"`, lineNo);
    }
  };

  const lines = unfence(text).split('\n');
  /** Said in a comment (`%% DB is a database`), for versions that don't know kinds. */
  const kinds = new Map<string, ParticipantKind>();
  lines.forEach((raw, index) => {
    const [, who, what] = /^\s*%% (\S+) is an? ([a-z]+)\s*$/.exec(raw) ?? [];
    if (who && KINDS.has(what)) kinds.set(who, what as ParticipantKind);
    let line = raw.replace(/%%.*$/, '').trim();
    if (describing) {
      describing = !line.includes('}');
      return;
    }
    if (!line || line.startsWith('#')) return;
    if (!sawHeader) {
      if (!HEADER.test(line)) throw new MermaidParseError('Expected "sequenceDiagram"', index + 1);
      sawHeader = true;
      line = line.replace(HEADER, '').trim();
    }
    for (const statement of statements(line)) if (statement) read(statement, index + 1);
  });
  if (!sawHeader) throw new MermaidParseError('Empty diagram', 1);
  if (open.length > 0) {
    throw new MermaidParseError(`"${open.at(-1)}" isn't closed with "end"`, lines.length);
  }
  for (const who of participants.values()) {
    if (who.kind === 'participant') who.kind = kinds.get(who.id) ?? who.kind;
  }
  const title = sequence.title ?? titleAbove(text);
  return { ...sequence, ...(title ? { title } : {}) };
}

const KINDS = new Set(['boundary', 'control', 'entity', 'database', 'collections', 'queue']);
