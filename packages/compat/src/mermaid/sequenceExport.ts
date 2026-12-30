import type {
  FrameElement,
  LinearElement,
  MavisElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import { hexColour } from '../html';
import { KIND_ICONS, type FragmentKind, type ParticipantKind } from './sequence';

/**
 * A diagram of lifelines as Mermaid's own kind for those
 * (`sequenceDiagram`): what's on it says who takes part, and how far down
 * it is says when it happens.
 */

/** The box at the top of a lifeline. */
const HEAD = 40;
/** Things by hand are about at the same height. */
const NEAR = 12;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
const middle = ({ x, width }: Box) => x + width / 2;
const foot = ({ y, height }: Box) => y + height;
const far = ({ x, width }: Box) => x + width;
const holds = (a: Box, b: Box) =>
  a.x <= b.x && a.y <= b.y && far(a) >= far(b) && foot(a) >= foot(b);

const isRectangle = (el: MavisElement): el is RectangleElement => el.type === 'rectangle';
const isLine = (el: MavisElement): el is LinearElement => el.type === 'arrow' || el.type === 'line';
const isFilled = (el: MavisElement) =>
  !!hexColour(el.backgroundColor) &&
  el.fillStyle !== 'none' &&
  el.backgroundColor !== 'transparent';

/** Words on one line of the file: what Mermaid would read as more than words, by number. */
const written = (text: string) =>
  text
    .trim()
    .replace(/[#;]/g, (sign) => (sign === '#' ? '#35;' : '#59;'))
    .replace(/</g, '#lt;')
    .replace(/%%/g, '#37;#37;')
    .replace(/[^\S\n]*\n[^\S\n]*/g, '<br>');

/** What a word in this language can't be, if it's a name. */
const RESERVED =
  /^(?:participant|actor|create|destroy|(?:de)?activate|note|box|rect|loop|alt|opt|par|par_over|critical|break|else|and|option|end|autonumber|title|links?|properties|details|over|left|right|as|sequencediagram|accTitle|accDescr)$/i;

const rgb = (color: string) => {
  const hex = hexColour(color)!;
  return `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;
};

interface Person {
  el: RectangleElement;
  id: string;
  name: string;
  kind: ParticipantKind;
}

interface Message {
  y: number;
  /** Where it's written, for bars that start or end with it. */
  from: Person;
  to: Person;
  el: LinearElement;
  words: string;
}

const BLOCKS = new Set<string>(['loop', 'alt', 'opt', 'par', 'critical', 'break']);
const PART: Partial<Record<string, string>> = { alt: 'else', par: 'and', critical: 'option' };

/**
 * The diagram as a `sequenceDiagram`, when what's joined on it are
 * lifelines. Null for any other.
 */
export function exportSequence(elements: MavisElement[]): string | null {
  const labels = new Map<string, TextElement>();
  const texts: TextElement[] = [];
  for (const el of elements) {
    if (el.type !== 'text') continue;
    const text = el as TextElement;
    if (text.containerId) labels.set(text.containerId, text);
    else if (text.text.trim()) texts.push(text);
  }
  const saidOn = (el: MavisElement) => labels.get(el.id)?.text.trim() ?? '';

  const lifelines = elements
    .filter(isRectangle)
    .filter((el) => el.stencil === 'lifeline')
    .sort((a, b) => middle(a) - middle(b));
  if (lifelines.length === 0 || elements.some((el) => el.type === 'portal')) return null;
  const people = named(lifelines, saidOn);
  const byId = new Map(people.map((person) => [person.el.id, person]));

  const others = elements
    .filter(isRectangle)
    .filter((el) => el.stencil !== 'lifeline' && !(el.stencil === 'titled-box'));
  // A narrow box on someone's line: they're busy
  const bars: { el: Box; who: Person }[] = [];
  for (const el of others) {
    if (saidOn(el) || el.width > 28) continue;
    const who = people.find(
      ({ el: line }) =>
        Math.abs(middle(line) - middle(el)) < 24 && el.y < foot(line) && foot(el) > line.y,
    );
    if (!who) continue;
    bars.push({ el, who });
    byId.set(el.id, who);
  }

  /** Whose line an end is on: what it's held to, or the line it's drawn up to. */
  const personAt = (held: string | undefined, x: number, y: number): Person | undefined =>
    held
      ? byId.get(held)
      : people.find(({ el }) => Math.abs(middle(el) - x) < NEAR && y > el.y && y < foot(el));
  const messages: Message[] = [];
  for (const el of elements) {
    if (!isLine(el) || el.points.length < 2) continue;
    const [[ax, ay], [bx, by]] = [el.points[0], el.points.at(-1)!];
    const from = personAt(el.startBinding?.elementId, el.x + ax, el.y + ay);
    const to = personAt(el.endBinding?.elementId, el.x + bx, el.y + by);
    // Something else is joined here: it's no sequence
    if (el.startBinding && el.endBinding && !from && !to) return null;
    if (!from || !to || (from === to && el.points.length < 3)) continue;
    messages.push({ y: el.y + Math.min(ay, by), from, to, el, words: saidOn(el) });
  }
  if (messages.length === 0) return null;
  messages.sort((a, b) => a.y - b.y || a.el.x - b.el.x);

  /** What happens, by how far down it is; at the same height, in the order of `rank`. */
  const events: { y: number; rank: number; write: () => void }[] = [];
  const lines: string[] = [];
  /** The blocks that are open. */
  const open: { el: Box; kind: string }[] = [];
  const say = (line: string) => lines.push(`${'  '.repeat(open.length + 1)}${line}`);

  const numbers = numbering(messages);
  const heads = messages.map(({ el }) => [el.startArrowhead, el.endArrowhead] as const);
  // (By hand, all of them have the open head new arrows have: that says nothing then)
  const nobodyWaits = heads.flat().includes('triangle');
  for (const { el, from, to, words, y } of messages) {
    const [start, end] = [el.startArrowhead ?? 'none', el.endArrowhead ?? 'none'];
    const back = start !== 'none' && end === 'none';
    const head = back ? start : end;
    const line = el.strokeStyle === 'solid' ? '-' : '--';
    let sign = `${line}>>`;
    if (start !== 'none' && end !== 'none') sign = `<<${line}>>`;
    else if (head === 'none') sign = `${line}>`;
    else if (head === 'bar') sign = `${line}x`;
    else if (head === 'arrow' && nobodyWaits) sign = `${line})`;
    const [a, b] = back ? [to, from] : [from, to];
    const says = numbers ? words.replace(NUMBER, '') : words;
    events.push({ y, rank: 3, write: () => say(`${a.id}${sign}${b.id}: ${written(says)}`) });
  }

  /** The height of the message someone is busy from, or up to. */
  const withMessage = (who: Person, y: number) =>
    messages
      .flatMap((m) => {
        const last = m.el.y + Math.max(...m.el.points.map(([, py]) => py));
        return m.from === who || m.to === who ? [m.y, last] : [];
      })
      .filter((at) => Math.abs(at - y) <= NEAR)
      .sort((p, q) => Math.abs(p - y) - Math.abs(q - y))[0] ?? y;
  const lowest = Math.max(...lifelines.map(foot));
  // (Those started first are ended last)
  for (const { el, who } of bars.sort((a, b) => a.el.x - b.el.x)) {
    events.push({ y: withMessage(who, el.y), rank: 5, write: () => say(`activate ${who.id}`) });
    if (foot(el) > lowest - NEAR) continue;
    const y = withMessage(who, foot(el));
    events.push({ y, rank: 4, write: () => say(`deactivate ${who.id}`) });
  }

  // Someone made half way, or done before the end
  const top = Math.min(...lifelines.map((el) => el.y));
  const later = new Set<Person>();
  for (const person of people) {
    const own = messages.filter(({ from, to }) => from === person || to === person);
    const [first, last] = [own[0], own.at(-1)];
    const { el, id } = person;
    if (first && first.to === person && first.from !== person && el.y > top + HEAD / 2) {
      if (first.y >= el.y && first.y <= el.y + HEAD) {
        later.add(person);
        const write = () => say(`create ${declared(person)}`);
        events.push({ y: first.y, rank: 2, write });
      }
    }
    if (last && foot(el) < lowest - HEAD / 2) {
      const at = last.el.y + Math.max(...last.el.points.map(([, py]) => py));
      if (Math.abs(at - foot(el)) > NEAR) continue;
      events.push({ y: last.y, rank: 1, write: () => say(`destroy ${id}`) });
    }
  }

  // What's round some of it: blocks, bands of colour, and who belongs together
  const groups: { el: Box; title: string; color: string | null }[] = [];
  const guards = new Set<TextElement>();
  const start = (el: Box, kind: string, first: string) => {
    const write = () => {
      say(first);
      open.push({ el, kind });
    };
    events.push({ y: el.y, rank: 0, write });
    events.push({
      y: foot(el),
      rank: 0,
      write: () => {
        // (Those in it end with it)
        while (open.some((block) => block.el === el)) {
          open.pop();
          say('end');
        }
      },
    });
  };
  const blocks = elements
    .filter(isRectangle)
    .filter((el) => el.stencil === 'titled-box')
    .sort((a, b) => a.y - b.y || b.height - a.height);
  /** Whether it's in that block, and in none that's in it. */
  const inside = (el: Box, at: Box) =>
    blocks
      .filter((block) => holds(block, at))
      .sort((a, b) => a.height - b.height || b.y - a.y)[0] === el;
  for (const el of blocks) {
    const word = saidOn(el);
    const kind = BLOCKS.has(word.toLowerCase()) ? (word.toLowerCase() as FragmentKind) : 'opt';
    const dividers = elements
      .filter(isLine)
      .filter((line) => {
        const [w, h] = line.points.at(-1)!;
        const box = { x: line.x + Math.min(0, w), y: line.y, width: Math.abs(w), height: 0 };
        const across = Math.abs(h) < 4 && box.width > el.width * 0.8;
        const round = { x: el.x - 4, y: el.y, width: el.width + 8, height: el.height };
        return !line.startBinding && !line.endBinding && across && holds(round, box);
      })
      .map((line) => line.y)
      .sort((a, b) => a - b);
    const parts = [el.y, ...(PART[kind] ? dividers : [])];
    const abouts = parts.map((y, i) => {
      const until = parts[i + 1] ?? foot(el);
      const about = texts.find(
        (text) =>
          text.y >= y - 4 &&
          text.y < Math.min(until, y + HEAD) &&
          inside(el, text) &&
          !guards.has(text),
      );
      if (about) guards.add(about);
      return written((about?.text ?? '').trim().replace(/^\[([\s\S]*)\]$/, '$1'));
    });
    // (A block of a kind of its own: what it is goes first)
    if (kind !== word.toLowerCase())
      abouts[0] = [written(word), abouts[0]].filter(Boolean).join(': ');
    start(el, kind, `${kind} ${abouts[0]}`.trim());
    parts.slice(1).forEach((y, i) => {
      const write = () => {
        while (open.length > 0 && open.at(-1)!.el !== el) {
          open.pop();
          say('end');
        }
        const own = open.pop();
        say(`${PART[kind]} ${abouts[i + 1]}`.trim());
        if (own) open.push(own);
      };
      events.push({ y, rank: 0, write });
    });
  }
  const barBoxes = new Set(bars.map(({ el }) => el));
  for (const el of others) {
    if (barBoxes.has(el) || saidOn(el)) continue;
    if (people.some((person) => holds(el, person.el))) {
      const title = texts.find((text) => holds(el, text) && text.y < el.y + HEAD);
      groups.push({
        el,
        title: title?.text ?? '',
        color: isFilled(el) ? rgb(el.backgroundColor) : null,
      });
    } else if (isFilled(el) && messages.some(({ y }) => y > el.y && y < foot(el))) {
      start(el, 'rect', `rect ${rgb(el.backgroundColor)}`);
    }
  }
  for (const el of elements) {
    if (el.type !== 'frame' || !people.some((person) => holds(el, person.el))) continue;
    groups.push({ el, title: (el as FrameElement).name, color: null });
  }

  // Notes: beside someone's line, or over some of them
  for (const el of others) {
    const words = saidOn(el);
    if (!words || foot(el) < top || el.y > lowest) continue;
    const over = people.filter(({ el: line }) => middle(line) > el.x && middle(line) < far(el));
    let where = '';
    if (over.length > 0) {
      where = `over ${[...new Set([over[0].id, over.at(-1)!.id])].join(',')}`;
    } else {
      const apart = ({ el: line }: Person) =>
        Math.min(...[el.x, far(el)].map((x) => Math.abs(middle(line) - x)));
      const [nearest] = [...people].sort((a, b) => apart(a) - apart(b));
      where = `${middle(nearest.el) < el.x ? 'right' : 'left'} of ${nearest.id}`;
    }
    const write = () => say(`Note ${where}: ${written(words)}`);
    events.push({ y: middle({ ...el, x: el.y, width: el.height }), rank: 3, write });
  }

  const title = texts
    .filter((text) => foot(text) <= top && !groups.some(({ el }) => holds(el, text)))
    .sort((a, b) => b.fontSize - a.fontSize)[0];
  if (title) say(`title ${written(title.text)}`);
  if (numbers) {
    const usual = numbers.first === 1 && numbers.by === 1;
    say(usual ? 'autonumber' : `autonumber ${numbers.first} ${numbers.by}`);
  }
  let round: (typeof groups)[number] | undefined;
  for (const person of people) {
    const group = groups.find(({ el }) => holds(el, person.el));
    if (group !== round) {
      if (round) say('end');
      // (Without a colour, its first word could be read as one)
      if (group) say(`box ${group.color ?? 'transparent'} ${written(group.title)}`.trim());
      round = group;
    }
    if (!later.has(person)) say(`${group ? '  ' : ''}${declared(person)}`);
  }
  if (round) say('end');
  for (const { id, kind } of people) {
    if (kind !== 'participant' && kind !== 'actor') say(`%% ${id} is a ${kind}`);
  }
  events.sort((a, b) => a.y - b.y || a.rank - b.rank);
  for (const { write } of events) write();
  while (open.pop()) say('end');
  return ['sequenceDiagram', ...lines, ''].join('\n');
}

const declared = ({ id, name, kind }: Person) =>
  `${kind === 'actor' ? 'actor' : 'participant'} ${id}${name === id ? '' : ` as ${written(name)}`}`;

/** Everyone, with an id made of their name. */
function named(lifelines: RectangleElement[], saidOn: (el: MavisElement) => string): Person[] {
  const used = new Set<string>();
  return lifelines.map((el, i) => {
    const name = saidOn(el) || `Lifeline ${i + 1}`;
    const base = name
      .replace(/[^\p{L}\p{N}]+/gu, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    let id = !base || RESERVED.test(base) ? `${base}_` : base;
    for (let n = 2; used.has(id); n++) id = `${base}_${n}`;
    used.add(id);
    const kind = (Object.entries(KIND_ICONS) as [ParticipantKind, string][]).find(
      ([, icon]) => icon === el.icon,
    )?.[0];
    return { el, id, name, kind: kind ?? 'participant' };
  });
}

const NUMBER = /^(\d+(?:\.\d+)?)(?:\. |$)/;

/** What the messages are numbered by, when all of them are. */
function numbering(messages: Message[]): { first: number; by: number } | null {
  const numbers = messages.map(({ words }) => parseFloat(NUMBER.exec(words)?.[1] ?? ''));
  if (numbers.length < 2 || numbers.some(Number.isNaN)) return null;
  const by = Math.round((numbers[1] - numbers[0]) * 1000) / 1000;
  const even = numbers.every((n, i) => Math.abs(n - numbers[0] - i * by) < 0.0005);
  return by > 0 && even ? { first: numbers[0], by } : null;
}
