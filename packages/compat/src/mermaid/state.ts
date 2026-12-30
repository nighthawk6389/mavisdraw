import { webLink, type FormattedText } from '@mavisdraw/math';
import { readWords } from './flowLabel';
import { Looks } from './looks';
import {
  MermaidParseError,
  normalizeDirection,
  titleAbove,
  unfence,
  type MermaidGraph,
  type MermaidNode,
  type MermaidNote,
} from './parse';

/**
 * Reader for Mermaid's state diagrams (`stateDiagram-v2`). What comes out is
 * a graph like a flowchart's: states are its nodes, those with states in
 * them its subgraphs, and where it starts and ends are signs.
 */

const HEADER = /^stateDiagram(?:-v2)?\b\s*;?/i;

/** Quick check used to decide whether pasted text is one of these. */
export function isMermaidState(text: string): boolean {
  const first = unfence(text)
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith('%%'));
  return !!first && HEADER.test(first);
}

/** A state by its id, or where it starts and ends (`[*]`), with its class (`:::busy`). */
const STATE = String.raw`(\[(?:\*|H\*?)\]|"[^"]+"|[^\s:{}"]+?)(?:\s*:::\s*([\w,-]+))?`;
const TRANSITION = new RegExp(String.raw`^${STATE}\s*-->\s*${STATE}\s*(?::(?!::)\s*(.*))?$`);
const SAID = new RegExp(String.raw`^${STATE}\s*:(?!::)\s*(.*)$`);
const ALONE = new RegExp(String.raw`^${STATE}$`);
/** `state "Waiting for it" as waiting <<choice>>`, `state Busy {`. */
const DECLARED =
  /^state\s+(?:"([^"]*)"\s+as\s+([^\s:{<[]+)|"([^"]*)"|([^\s:{<[]+)(?:\s+as\s+"([^"]*)")?)\s*(?::::\s*([\w,-]+))?\s*(?:(?:<<|\[\[)\s*(\w+)\s*(?:>>|\]\]))?\s*(\{)?\s*(?::\s*(.*))?$/i;
const NOTE = /^note\s+(left|right)\s+of\s+([^\s:]+)\s*(?::\s*(.*))?$/i;
const FLOATING = /^note\s+"([^"]*)"\s+as\s+(\S+)$/i;
const PASSED_OVER = /^(?:hide\s+empty\s+description|scale\s|accTitle|accDescr)/i;

/** What a state of a kind with a sign of its own is drawn as. */
const SIGNS: Partial<Record<string, MermaidNode['shape']>> = {
  choice: 'choice',
  fork: 'bar',
  join: 'bar',
};

const plain = (name: string) => name.replace(/^"(.*)"$/, '$1');

export function parseMermaidState(text: string): MermaidGraph {
  const graph: MermaidGraph = {
    direction: 'TB',
    nodes: new Map(),
    edges: [],
    subgraphs: new Map(),
  };
  const looks = new Looks();
  /** The states we're in, each in the part of it (`--`) we've come to. */
  const stack: { id: string; part: number }[] = [{ id: '', part: 0 }];
  /** What's said of each state, in as many lines as it's said in. */
  const said = new Map<string, FormattedText[]>();
  const notes: { of: string; note: MermaidNote }[] = [];
  const links = new Map<string, string>();
  let sawHeader = false;
  /** A note (or a description for screen readers) over several lines, until its end. */
  let open: { until: RegExp; lines: string[]; done: (words: string) => void } | null = null;

  const node = (id: string, shape: MermaidNode['shape'] = 'round'): MermaidNode => {
    let found = graph.nodes.get(id);
    const { id: within } = stack.at(-1)!;
    if (!found) {
      found = { id, label: id, shape, subgraph: within || null };
      graph.nodes.set(id, found);
    }
    // (First mentioned outside, by what leads to it)
    if (found.subgraph === null && within && within !== id) found.subgraph = within;
    return found;
  };
  /** The id of what a transition is from or to. Each part has a start and an end of its own. */
  const endOf = (written: string, classes: string | undefined, to: boolean): string => {
    const { id: within, part } = stack.at(-1)!;
    let id = plain(written);
    if (written === '[*]') {
      id = `${within}[${to ? 'end' : 'start'}${part || ''}]`;
      Object.assign(node(id, to ? 'stop' : 'start'), { label: '' });
    } else if (/^\[H\*?\]$/.test(written)) {
      id = `${within}${written}`;
      Object.assign(node(id, 'circle'), { label: written.slice(1, -1) });
    } else node(id);
    if (classes) looks.give(id, classes.split(','));
    return id;
  };
  const say = (id: string, words: string) => {
    if (words.trim()) said.set(id, [...(said.get(id) ?? []), readWords(words)]);
  };
  const enter = (id: string) => {
    const parent = stack.at(-1)!.id || null;
    if (!graph.subgraphs.has(id)) {
      graph.subgraphs.set(id, { id, title: id, parent, direction: null });
    }
    stack.push({ id, part: 0 });
  };

  const statement = (line: string, lineNo: number): void => {
    const transition = TRANSITION.exec(line);
    if (transition) {
      const [, from, fromClasses, to, toClasses, words] = transition;
      const { text: label, runs } = readWords(words ?? '');
      graph.edges.push({
        from: endOf(from, fromClasses, false),
        to: endOf(to, toClasses, true),
        label: label || null,
        ...(runs ? { runs } : {}),
        style: 'solid',
        arrowStart: false,
        arrowEnd: true,
      });
      return;
    }
    const direction = /^direction\s+(TB|TD|BT|LR|RL)$/i.exec(line);
    if (direction) {
      const within = graph.subgraphs.get(stack.at(-1)!.id) ?? graph;
      within.direction = normalizeDirection(direction[1]);
      return;
    }
    if (/^--+$/.test(line)) {
      stack.at(-1)!.part++;
      return;
    }
    const floating = FLOATING.exec(line);
    if (floating) {
      const { text: label, runs } = readWords(floating[1]);
      Object.assign(node(floating[2], 'rect'), { label, ...(runs ? { runs } : {}), isNote: true });
      return;
    }
    const note = NOTE.exec(line);
    if (note) {
      const side = note[1].toLowerCase() as MermaidNote['side'];
      const add = (words: string) =>
        notes.push({ of: note[2], note: { words: readWords(words), side } });
      if (note[3] === undefined) open = { until: /^end\s*note$/i, lines: [], done: add };
      else add(note[3]);
      return;
    }
    const styling = /^(classDef|class|style)\s+(.*)$/.exec(line);
    if (styling) {
      looks.read(styling[1], styling[2]);
      return;
    }
    const click = /^click\s+(\S+)\s+(?:href\s+)?"([^"]*)"/i.exec(line);
    if (click) {
      const url = webLink(click[2]);
      if (url) links.set(click[1], url);
      return;
    }
    if (/^accDescr\s*\{[^}]*$/i.test(line)) {
      open = { until: /\}/, lines: [], done: () => {} };
      return;
    }
    if (PASSED_OVER.test(line)) return;
    const declared = DECLARED.exec(line);
    if (declared) {
      const [, name, as, alone, plainId, title, classes, kind, opens, words] = declared;
      const id = as ?? plainId ?? alone;
      const sign = SIGNS[kind?.toLowerCase() ?? ''];
      const state = node(id, sign);
      if (sign) Object.assign(state, { shape: sign, label: '' });
      say(id, name ?? title ?? '');
      say(id, words ?? '');
      if (classes) looks.give(id, classes.split(','));
      if (opens) enter(id);
      return;
    }
    const described = SAID.exec(line);
    if (described) {
      say(endOf(described[1], described[2], false), described[3]);
      return;
    }
    const alone = ALONE.exec(line);
    if (!alone) throw new MermaidParseError(`Can't read "${line}"`, lineNo);
    endOf(alone[1], alone[2], false);
  };

  const lines = unfence(text).split('\n');
  lines.forEach((raw, index) => {
    const lineNo = index + 1;
    let line = raw.replace(/%%.*$/, '').trim();
    if (open) {
      if (open.until.test(line)) {
        open.done(open.lines.join('\n'));
        open = null;
      } else open.lines.push(line);
      return;
    }
    if (!line) return;
    if (!sawHeader) {
      if (!HEADER.test(line)) throw new MermaidParseError('Expected "stateDiagram-v2"', lineNo);
      sawHeader = true;
      line = line.replace(HEADER, '').trim();
    }
    line = line.replace(/;$/, '').trim();
    // What's in a state may be on the line it's opened on, or closed on
    const inside = /^(state\s[^{]*\{)\s*(\S.*)$/i.exec(line);
    if (inside) {
      statement(inside[1], lineNo);
      line = inside[2];
    }
    let closes = 0;
    const count = (sign: string) => line.split(sign).length - 1;
    while (line.endsWith('}') && count('}') > count('{')) {
      line = line.slice(0, -1).trim();
      closes++;
    }
    if (line) statement(line, lineNo);
    for (; closes > 0; closes--) {
      if (stack.length === 1) throw new MermaidParseError('"}" with nothing to close', lineNo);
      stack.pop();
    }
  });
  if (!sawHeader) throw new MermaidParseError('Empty diagram', 1);
  if (open) throw new MermaidParseError('A note isn’t closed with "end note"', lines.length);
  if (stack.length > 1) {
    throw new MermaidParseError(`"${stack.at(-1)!.id}" isn't closed with "}"`, lines.length);
  }

  // Those with states in them aren't nodes
  for (const id of graph.subgraphs.keys()) graph.nodes.delete(id);
  for (const [id, words] of said) {
    const all = joined(words);
    const within = graph.subgraphs.get(id);
    const state = graph.nodes.get(id);
    if (within) Object.assign(within, { title: all.text, ...(all.runs ? { runs: all.runs } : {}) });
    else if (state) Object.assign(state, { label: all.text }, all.runs ? { runs: all.runs } : {});
  }
  for (const { of, note } of notes) {
    const on = graph.subgraphs.get(of) ?? graph.nodes.get(of);
    if (on) on.notes = [...(on.notes ?? []), note];
  }
  for (const state of graph.nodes.values()) {
    Object.assign(state, looks.of(state.id));
    const link = links.get(state.id);
    if (link) state.link = link;
  }
  for (const within of graph.subgraphs.values()) Object.assign(within, looks.of(within.id, false));
  const title = titleAbove(text);
  return { ...graph, ...(title ? { title } : {}) };
}

/** What's said of a state in several goes, a line each. */
function joined(words: FormattedText[]): FormattedText {
  const text = words.map((w) => w.text).join('\n');
  if (!words.some((w) => w.runs)) return { text };
  const runs = words.flatMap((w, i) => [
    ...(i > 0 ? [{ text: '\n' }] : []),
    ...(w.runs ?? [{ text: w.text }]),
  ]);
  return { text, runs };
}
