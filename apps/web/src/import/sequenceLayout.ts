import type {
  FragmentKind,
  MermaidSequence,
  ParticipantKind,
  SequenceMessage,
} from '@mavisdraw/compat';
import type { FormattedText } from '@mavisdraw/math';
import type { Bounds, Point } from '@mavisdraw/types';

/**
 * Where everything in a sequence diagram goes: who takes part beside each
 * other, as far apart as what they say to one another needs, and what
 * happens down their lines, one thing under the other.
 */

interface Size {
  width: number;
  height: number;
}

/** What's measured: names, what's said, notes, and what a block is about. */
export type SequenceWords = 'name' | 'message' | 'note' | 'guard' | 'title';

/** One end of a message: on someone's line, or at the side of a bar on it. */
export interface MessageEnd {
  who: string;
  /** Which of the bars, and which side of it. */
  bar?: { index: number; side: 0 | 1 };
}

export interface PlacedMessage {
  message: SequenceMessage;
  /** What's said, its number first if they're numbered; null for nothing. */
  words: FormattedText | null;
  from: MessageEnd;
  to: MessageEnd;
  /** Where it leaves and where it arrives. */
  start: Point;
  end: Point;
  /** To themselves: how far out it goes round. */
  loop?: number;
  /** From the middle of its way to the middle of its words. */
  labelOffset?: [number, number];
}

export interface PlacedFragment {
  kind: FragmentKind;
  box: Bounds;
  /** What it's about, beside its word (`[Every 60 seconds]`), and that of its later parts. */
  guards: { words: FormattedText; box: Bounds }[];
  /** Between its parts. */
  dividers: number[];
}

export interface SequenceLayout {
  /** Each one's line: its box at the top, and as far down as they're there (`gone`: a cross there). */
  lines: Map<string, Bounds & { gone?: boolean }>;
  bars: { who: string; box: Bounds }[];
  messages: PlacedMessage[];
  notes: { words: FormattedText; box: Bounds }[];
  fragments: PlacedFragment[];
  /** Coloured bands behind what's in them. */
  bands: { box: Bounds; color?: string }[];
  /** Who belongs together. */
  groups: { box: Bounds; title: string; color?: string }[];
  title?: { text: string; box: Bounds };
}

/** The box with a name, at the top of a line (as the shape draws it). */
export const HEAD = 40;
/** The shortest a line may be for its box to be that tall. */
const SHORTEST = HEAD * 2 + 10;
const BAR = 10;
/** A bar on a bar is that much further right. */
const BAR_STEP = 5;
/** The cross where a line ends, from its middle out. */
export const CROSS = 8;
/** How far a message to oneself goes out, and down. */
const LOOP = { out: 34, down: 26 };
/** Between words and what they're beside. */
const BESIDE = 5;
const ROOM = {
  /** Between two names. */
  names: 32,
  /** Either side of what's said, before the lines it's between. */
  words: 16,
  /** Between one thing that happens and the next. */
  steps: 18,
  /** Round a note's words, across and down, and between a note and a line. */
  note: 14,
  noteDown: 9,
  /** From the outermost line in a block to its side. */
  side: 24,
  /** From a block in a block to its side. */
  nested: 10,
  group: 14,
};
/** The title in the corner of a block, as the shape draws it. */
const CORNER = { height: 28, width: 130, share: 0.4 };

export function layoutSequence(
  sequence: MermaidSequence,
  /** (What's said above a line may be as wide as that is: `across`) */
  measure: (words: FormattedText, as: SequenceWords, across?: number) => Size,
  /** How wide the icon beside a name is, for who has one. */
  iconBeside: (kind: ParticipantKind) => number = () => 0,
): SequenceLayout {
  const who = Array.from(sequence.participants.values());
  const place = new Map(who.map((p, i) => [p.id, i]));
  const widths = who.map(({ name, kind }) =>
    Math.max(110, Math.ceil(measure(name, 'name').width) + 32 + iconBeside(kind)),
  );
  const xs = columns();
  const xOf = (id: string) => xs[place.get(id)!];

  /** How far apart they are: room for their names, and for all that's between two of them. */
  function columns(): number[] {
    const gaps = who.slice(1).map((p, i) => {
      const apart = p.box === who[i].box ? 0 : ROOM.group * 2;
      return (widths[i] + widths[i + 1]) / 2 + ROOM.names + apart;
    });
    const across: { from: number; to: number; need: number }[] = [];
    const between = (from: number, to: number, need: number) => {
      if (from >= 0 && to < who.length) across.push({ from, to, need });
    };
    for (const step of sequence.steps) {
      if (step.type === 'message') {
        const [a, b] = [place.get(step.from)!, place.get(step.to)!];
        const said = numbered(step);
        const width = said ? measure(said, 'message').width : 0;
        if (a === b) between(a, a + 1, BAR + LOOP.out + BESIDE + width + ROOM.words);
        else between(Math.min(a, b), Math.max(a, b), width + BAR + ROOM.words * 2);
      } else if (step.type === 'note') {
        const at = step.of.map((id) => place.get(id)!);
        const [first, last] = [Math.min(...at), Math.max(...at)];
        const width = measure(step.words, 'note').width + ROOM.note * 2;
        if (step.side === 'right') between(last, last + 1, width + ROOM.note * 2);
        else if (step.side === 'left') between(first - 1, first, width + ROOM.note * 2);
        else if (first === last) {
          between(first - 1, first, width / 2 + ROOM.note);
          between(first, first + 1, width / 2 + ROOM.note);
        } else between(first, last, width - ROOM.side * 2);
      }
    }
    // The nearest first: those further apart may have room by then
    across.sort((p, q) => p.to - p.from - (q.to - q.from));
    for (const { from, to, need } of across) {
      let has = 0;
      for (let i = from; i < to; i++) has += gaps[i];
      const lacks = Math.max(0, need - has) / (to - from);
      for (let i = from; i < to; i++) gaps[i] += lacks;
    }
    const at = [0];
    for (const gap of gaps) at.push(at.at(-1)! + Math.ceil(gap));
    return at;
  }

  const layout: SequenceLayout = {
    lines: new Map(),
    bars: [],
    messages: [],
    notes: [],
    fragments: [],
    bands: [],
    groups: [],
  };
  const tops = new Map<string, number>();
  const ends = new Map<string, number>();
  /** The bars on each one's line that haven't ended, the outermost first. */
  const busy = new Map<string, number[]>();
  const barsOf = (id: string) => busy.get(id) ?? [];
  /** The blocks that are open, and how far left and right what's in each goes. */
  const open: Array<{
    top: number;
    left: number;
    right: number;
    fragment?: PlacedFragment;
    color?: string;
  }> = [];
  const reach = (left: number, right: number) => {
    const inner = open.at(-1);
    if (!inner) return;
    inner.left = Math.min(inner.left, left);
    inner.right = Math.max(inner.right, right);
  };
  /** Where the next thing goes. */
  let y = HEAD + 22;
  /** The line of the last message: where someone is busy from, or until. */
  let last: { y: number; message: PlacedMessage } | null = null;
  const coming = new Set<string>();
  const going = new Set<string>();

  const endOn = (id: string, side: 0 | 1): MessageEnd => {
    const index = barsOf(id).at(-1);
    return { who: id, ...(index === undefined ? {} : { bar: { index, side } }) };
  };
  const xAt = ({ who: id, bar }: MessageEnd): number => {
    if (!bar) return xOf(id);
    const { x } = layout.bars[bar.index].box;
    return bar.side === 0 ? x : x + BAR;
  };
  const startBar = (id: string, top: number): number => {
    const x = xOf(id) - BAR / 2 + barsOf(id).length * BAR_STEP;
    const index = layout.bars.push({ who: id, box: { x, y: top, width: BAR, height: 0 } }) - 1;
    busy.set(id, [...barsOf(id), index]);
    return index;
  };
  const endBar = (id: string, foot: number) => {
    const index = barsOf(id).at(-1);
    if (index === undefined) return;
    const { box } = layout.bars[index];
    box.height = Math.max(16, foot - box.y);
    y = Math.max(y, box.y + box.height + ROOM.steps / 2);
    busy.set(id, barsOf(id).slice(0, -1));
  };
  /** Someone who goes with this message is done here. */
  const leave = (id: string, at: number) => {
    if (!going.delete(id)) return;
    while (barsOf(id).length > 0) endBar(id, at);
    ends.set(id, at);
    y = Math.max(y, at + CROSS + ROOM.steps / 2);
  };
  const guard = (words: FormattedText, at: Point) => {
    const shown = bracketed(words);
    return { words: shown, box: { ...at, ...measure(shown, 'guard') } };
  };

  sequence.steps.forEach((step) => {
    if (step.type === 'message') {
      const across = Math.abs(xOf(step.to) - xOf(step.from)) - BAR;
      const said = numbered(step);
      const words = said && measure(said, 'message', across);
      if (step.from === step.to) {
        const down = Math.max(LOOP.down, (words?.height ?? 0) - 8);
        const from = endOn(step.from, 1);
        const start = { x: xAt(from), y: y + 4 };
        const end = { x: start.x, y: start.y + down };
        const labelOffset: [number, number] | undefined = words
          ? [words.width / 2 + BESIDE + 1, 0]
          : undefined;
        const way = { from, to: { ...from }, start, end, loop: LOOP.out };
        layout.messages.push({
          message: step,
          words: said,
          ...way,
          ...(labelOffset && { labelOffset }),
        });
        reach(xOf(step.from), start.x + LOOP.out + BESIDE + (words?.width ?? 0) - ROOM.side + 8);
        last = { y: end.y, message: layout.messages.at(-1)! };
        y = end.y + ROOM.steps;
        leave(step.from, end.y);
        return;
      }
      const right = xOf(step.to) > xOf(step.from);
      const from = endOn(step.from, right ? 1 : 0);
      const to = endOn(step.to, right ? 0 : 1);
      const at = y + (words ? words.height + BESIDE : 6);
      const start = { x: xAt(from), y: at };
      const end = { x: xAt(to), y: at };
      if (coming.delete(step.to)) {
        // Who it makes is there from here on: it's to their box
        tops.set(step.to, at - HEAD / 2);
        const half = widths[place.get(step.to)!] / 2;
        end.x = xOf(step.to) + (right ? -half : half);
      }
      layout.messages.push({
        message: step,
        words: said,
        from,
        to,
        start,
        end,
        ...(words && { labelOffset: [0, -(words.height / 2 + BESIDE)] as [number, number] }),
      });
      reach(Math.min(start.x, end.x), Math.max(start.x, end.x));
      last = { y: at, message: layout.messages.at(-1)! };
      y = at + (tops.get(step.to) === at - HEAD / 2 ? HEAD / 2 : 0) + ROOM.steps;
      leave(step.from, at);
      leave(step.to, at);
    } else if (step.type === 'note') {
      const words = measure(step.words, 'note');
      const at = step.of.map(xOf);
      const [first, final] = [Math.min(...at), Math.max(...at)];
      let width = words.width + ROOM.note * 2;
      let x = first - ROOM.note - width;
      if (step.side === 'right') x = final + ROOM.note;
      if (step.side === 'over') {
        if (first < final) width = Math.max(width, final - first + ROOM.side * 2);
        x = (first + final) / 2 - width / 2;
      }
      const box = { x, y, width, height: words.height + ROOM.noteDown * 2 };
      layout.notes.push({ words: step.words, box });
      reach(x + ROOM.side - ROOM.nested, x + width - ROOM.side + ROOM.nested);
      y += box.height + ROOM.steps;
      last = null;
    } else if (step.type === 'activate') {
      const at = last && last.message.message.to === step.who ? last.y : y - ROOM.steps / 2;
      const index = startBar(step.who, at);
      // What it's busy with came with that message: to its bar, not into it
      const by = last?.message;
      if (by && at === last!.y) {
        const loops = by.message.from === by.message.to;
        by.to = { who: step.who, bar: { index, side: loops || by.start.x > by.end.x ? 1 : 0 } };
        by.end.x = xAt(by.to);
      }
    } else if (step.type === 'deactivate') {
      const own = last && [last.message.message.from, last.message.message.to].includes(step.who);
      endBar(step.who, own ? last!.y : y - ROOM.steps / 2);
    } else if (step.type === 'create') {
      coming.add(step.who);
    } else if (step.type === 'destroy') {
      going.add(step.who);
    } else if (step.type === 'open') {
      const block = { top: y, left: Infinity, right: -Infinity };
      if (step.kind === 'rect') {
        open.push({ ...block, ...(step.color ? { color: step.color } : {}) });
        y += ROOM.nested;
      } else {
        const box = { x: 0, y, width: 0, height: 0 };
        const fragment: PlacedFragment = { kind: step.kind, box, guards: [], dividers: [] };
        // (Beside its word, once it's known how wide that is)
        if (step.words.text) fragment.guards.push(guard(step.words, { x: 0, y: y + BESIDE }));
        open.push({ ...block, fragment });
        const beside = (fragment.guards[0]?.box.height ?? 0) + BESIDE * 2;
        y += Math.max(CORNER.height, beside) + ROOM.nested;
      }
      last = null;
    } else if (step.type === 'next') {
      const { fragment } = open.filter((block) => block.fragment).at(-1)!;
      fragment!.dividers.push(y);
      if (step.words.text) {
        const said = guard(step.words, { x: 0, y: y + BESIDE });
        fragment!.guards.push(said);
        y += said.box.height + BESIDE;
      }
      y += ROOM.nested;
      last = null;
    } else {
      closeBlock();
      last = null;
    }
  });
  while (open.length > 0) closeBlock();

  /** Where words that wide are on nobody's line, from `x` on; where they were when that's nowhere. */
  function clearOfLines(x: number, width: number, far: number): number {
    const beside = BAR + ROOM.nested;
    const spots = [x, ...xs.map((line) => line + beside).filter((at) => at > x)];
    const clear = spots.find(
      (at) => at + width <= far && xs.every((line) => line < at || line > at + width),
    );
    return clear ?? x;
  }

  function closeBlock() {
    const { top, left, right, fragment, color } = open.pop()!;
    // (Nothing in it: under everyone)
    const some = left <= right;
    let x = (some ? left : xs[0]) - ROOM.side;
    let far = (some ? right : (xs.at(-1) ?? 0)) + ROOM.side;
    const box = { x, y: top, width: far - x, height: y - ROOM.nested / 2 - top };
    if (fragment) {
      const [about, ...later] = fragment.guards;
      const fits = (width: number) =>
        (about ? Math.min(CORNER.width, width * CORNER.share) + about.box.width : 0) + 20 <=
          width && later.every((said) => said.box.width + 20 <= width);
      while (!fits(far - x)) far += 10;
      box.width = far - x;
      fragment.box = box;
      const beside = x + Math.min(CORNER.width, box.width * CORNER.share) + 10;
      for (const said of fragment.guards) {
        said.box.x = clearOfLines(said === about ? beside : x + 10, said.box.width, far - 10);
      }
      layout.fragments.push(fragment);
    } else layout.bands.push({ box, ...(color ? { color } : {}) });
    y += ROOM.nested;
    // What it's in goes round it
    x += ROOM.side - ROOM.nested;
    far -= ROOM.side - ROOM.nested;
    reach(x, far);
  }

  const foot = y + 6;
  for (const id of busy.keys()) while (barsOf(id).length > 0) endBar(id, foot - 6);
  who.forEach((p, i) => {
    const top = tops.get(p.id) ?? 0;
    const until = ends.get(p.id);
    layout.lines.set(p.id, {
      x: xs[i] - widths[i] / 2,
      y: top,
      width: widths[i],
      height: Math.max(SHORTEST, (until ?? foot) - top),
      ...(until === undefined ? {} : { gone: true }),
    });
  });
  sequence.boxes.forEach(({ title, color }, index) => {
    const inside = who.flatMap((p, i) => (p.box === index ? [i] : []));
    if (inside.length === 0) return;
    const [a, b] = [inside[0], inside.at(-1)!];
    const above = title ? 34 : ROOM.group;
    const x = xs[a] - widths[a] / 2 - ROOM.group;
    const far = xs[b] + widths[b] / 2 + ROOM.group;
    const box = { x, y: -above, width: far - x, height: foot + above + ROOM.group };
    layout.groups.push({ box, title, ...(color ? { color } : {}) });
  });
  if (sequence.title) {
    const words = { text: sequence.title };
    const size = measure(words, 'title');
    const middle = ((xs[0] ?? 0) + (xs.at(-1) ?? 0)) / 2;
    const above = Math.min(0, ...layout.groups.map(({ box }) => box.y));
    const at = { x: middle - size.width / 2, y: above - size.height - 20 };
    layout.title = { text: sequence.title, box: { ...at, ...size } };
  }
  return layout;
}

/** What a message says, after its number: "3. Save the post"; null for nothing. */
function numbered({ words: { text, runs }, number }: SequenceMessage): FormattedText | null {
  if (number === undefined) return text ? { text, ...(runs ? { runs } : {}) } : null;
  const before = text ? `${number}. ` : `${number}`;
  return { text: before + text, ...(runs ? { runs: [{ text: before }, ...runs] } : {}) };
}

/** `[Every 60 seconds]`, as Mermaid (and UML) has it. */
function bracketed({ text, runs }: FormattedText): FormattedText {
  return {
    text: `[${text}]`,
    ...(runs ? { runs: [{ text: '[' }, ...runs, { text: ']' }] } : {}),
  };
}
