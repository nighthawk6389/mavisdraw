import type { Arrowhead } from '@mavisdraw/types';
import { textRuns, webLink, type FormattedText } from '@mavisdraw/math';
import { generic, memberOf, type ClassMember } from './classMember';
import { readWords } from './flowLabel';
import { Looks } from './looks';
import {
  MermaidParseError,
  normalizeDirection,
  titleAbove,
  unfence,
  type MermaidEdge,
  type MermaidGraph,
  type MermaidNode,
  type MermaidNote,
} from './parse';

/**
 * Reader for Mermaid's class diagrams (`classDiagram`). What comes out is a
 * graph like a flowchart's: classes are nodes with what's in them, and
 * namespaces are its subgraphs.
 */

/** What a class has under its name, as a class is drawn: each a part of its box. */
export interface ClassParts {
  /** What kind it is (`<<interface>>`), over its name. */
  stereotypes: string[];
  attributes?: FormattedText;
  methods?: FormattedText;
}

const HEADER = /^classDiagram(?:-v2)?\b\s*;?/i;

/** Quick check used to decide whether pasted text is one of these. */
export function isMermaidClass(text: string): boolean {
  const first = unfence(text)
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith('%%'));
  return !!first && HEADER.test(first);
}

/** A class by its name (in backticks when it's more than a word), and its type (`List~int~`). */
const NAME = '(`[^`]+`|[\\p{L}\\p{N}_]+(?:[-.][\\p{L}\\p{N}_]+)*)(~[^"{}]*?~(?![~\\p{L}\\p{N}_]))?';
const LOOK = String.raw`(?:\s*:::\s*([\w,-]+))?`;
/** How many there are of the one at this end: `"0..*"`. */
const MANY = String.raw`(?:"([^"]*)")?`;
const RELATION = new RegExp(
  String.raw`^${NAME}${LOOK}\s*${MANY}\s*(<\||\|>|\(\)|[<>*]|(?<=[\s"])o)?(--|\.\.)` +
    String.raw`(\|>|<\||\(\)|[<>*]|o(?=[\s"]))?\s*${MANY}\s*${NAME}${LOOK}\s*(?::(?!::)\s*(.*))?$`,
  'u',
);
const DECLARED = new RegExp(
  String.raw`^class\s+${NAME}\s*(?:\[\s*(.*?)\s*\])?${LOOK}\s*((?:<<[^>]*>>\s*)*)(\{)?$`,
  'u',
);
const KIND = new RegExp(String.raw`^<<\s*(.+?)\s*>>\s*${NAME}$`, 'u');
const MEMBER = new RegExp(String.raw`^${NAME}\s*:(?!::)\s*(.+)$`, 'u');
const ALONE = new RegExp(String.raw`^${NAME}${LOOK}$`, 'u');
const NAMESPACE = /^namespace\s+([^\s{["]+)\s*(?:\[\s*"?(.*?)"?\s*\])?\s*(\{)?$/;
const NOTE = new RegExp(String.raw`^note\s+(?:for\s+${NAME}\s*)?"([^]*)"$`, 'u');
const OPENS = new RegExp(String.raw`^(?:link|click)\s+${NAME}\s+(?:href\s+)?"([^"]*)"`, 'u');
const PASSED_OVER = /^(?:(?:callback|link|click|title|hide)\s+[^\s:]|acc(?:Title|Descr)\b)/i;

const HEADS: Partial<Record<string, Arrowhead>> = {
  '<|': 'triangle-outline',
  '|>': 'triangle-outline',
  '*': 'diamond',
  o: 'diamond-outline',
  '<': 'arrow',
  '>': 'arrow',
  '()': 'circle',
};

const plain = (name: string) => name.replace(/^`(.*)`$/, '$1');

/** A relation's words, with how many there are of each: `1 buys *`, `1 to 0..*`. */
function counted(from: string, words: string, to: string): string {
  if (words) return [from, words, to].filter(Boolean).join(' ');
  if (from) return to ? `${from} to ${to}` : `from ${from}`;
  return to && `to ${to}`;
}

/** The first `}` in a line that closes something opened before it, or -1. */
function closing(said: string): number {
  const line = said.replace(/"[^"]*"/g, (quoted) => '_'.repeat(quoted.length));
  let depth = 0;
  for (let at = 0; at < line.length; at++) {
    if (line[at] === '{') depth++;
    if (line[at] === '}' && depth-- === 0) return at;
  }
  return -1;
}

export function parseMermaidClass(text: string): MermaidGraph {
  const graph: MermaidGraph = {
    direction: 'TB',
    nodes: new Map(),
    edges: [],
    subgraphs: new Map(),
  };
  const looks = new Looks();
  const members = new Map<string, ClassMember[]>();
  const kinds = new Map<string, string[]>();
  const notes: { of: string; note: MermaidNote }[] = [];
  const links = new Map<string, string>();
  /** Interfaces only named at the end of a line with a circle (`Bar ()-- Foo`). */
  const circles = new Set<string>();
  /** The namespaces we're in, and the class we're in the body of. */
  const stack: ({ namespace: string } | { body: string })[] = [];
  let sawHeader = false;
  let floating = 0;

  const add = <T>(to: Map<string, T[]>, id: string, ...what: T[]) =>
    to.set(id, [...(to.get(id) ?? []), ...what]);
  const namespaceNow = () => {
    const now = stack.at(-1);
    return now && 'namespace' in now ? now.namespace : null;
  };
  const node = (name: string, type?: string, onlyCircle = false): MermaidNode => {
    const id = plain(name);
    let found = graph.nodes.get(id);
    if (!found) {
      found = { id, label: id, shape: 'rect', subgraph: null };
      graph.nodes.set(id, found);
      if (onlyCircle) circles.add(id);
    }
    if (!onlyCircle) circles.delete(id);
    if (type && found.label === id) found.label = generic(`${id}${type}`);
    return found;
  };

  const statement = (line: string, lineNo: number): void => {
    const styling = /^(classDef|cssClass|style)\s+(.*)$/.exec(line);
    if (styling) {
      looks.read(styling[1], styling[2]);
      return;
    }
    const direction = /^direction\s+(TB|TD|BT|LR|RL)$/i.exec(line);
    if (direction) {
      const within = graph.subgraphs.get(namespaceNow() ?? '') ?? graph;
      within.direction = normalizeDirection(direction[1]);
      return;
    }
    const opens = OPENS.exec(line);
    if (opens) {
      const url = webLink(opens[3]);
      if (url) links.set(plain(opens[1]), url);
      return;
    }
    const note = NOTE.exec(line);
    if (note) {
      const words = readWords(note[3]);
      if (note[1]) notes.push({ of: plain(note[1]), note: { words, side: 'right' } });
      else {
        const id = `note ${++floating}`;
        const { text: label, runs } = words;
        const said = { label, ...(runs ? { runs } : {}) };
        const within = namespaceNow();
        graph.nodes.set(id, { id, ...said, shape: 'rect', subgraph: within, isNote: true });
      }
      return;
    }
    const namespace = NAMESPACE.exec(line);
    if (namespace) {
      const [, path, title, brace] = namespace;
      let within = namespaceNow();
      // (`Shop.Orders` is Orders in Shop)
      for (const name of path.split('.').filter(Boolean)) {
        const id = `${within ? `${within}.` : 'namespace '}${name}`;
        if (!graph.subgraphs.has(id)) {
          graph.subgraphs.set(id, { id, title: name, parent: within, direction: null });
        }
        within = id;
      }
      if (title && within) {
        const { text: said, runs } = readWords(title);
        Object.assign(graph.subgraphs.get(within)!, { title: said }, runs ? { runs } : {});
      }
      if (brace && within) stack.push({ namespace: within });
      return;
    }
    const declared = DECLARED.exec(line);
    if (declared) {
      const [, name, type, label, classes, stereotypes, brace] = declared;
      const found = node(name, type);
      const { id } = found;
      found.subgraph = namespaceNow() ?? found.subgraph;
      if (label) {
        const { text: said, runs } = readWords(label.replace(/^"([^]*)"$/, '$1'));
        Object.assign(found, { label: said }, runs ? { runs } : {});
      }
      if (classes) looks.give(id, classes.split(','));
      add(kinds, id, ...Array.from(stereotypes.matchAll(/<<\s*(.*?)\s*>>/g), ([, kind]) => kind));
      if (brace) stack.push({ body: id });
      return;
    }
    const kind = KIND.exec(line);
    if (kind) {
      add(kinds, node(kind[2], kind[3]).id, kind[1]);
      return;
    }
    const relation = RELATION.exec(line);
    if (relation) {
      const [, from, fromType, fromLook, before, start, by, end, after, to, toType, toLook, words] =
        relation;
      const { text: said, runs } = readWords(words ?? '');
      const label = counted(before?.trim() ?? '', said, after?.trim() ?? '');
      const tips: MermaidEdge['tips'] = [HEADS[start] ?? 'none', HEADS[end] ?? 'none'];
      const a = node(from, fromType, start === '()').id;
      const b = node(to, toType, end === '()').id;
      if (fromLook) looks.give(a, fromLook.split(','));
      if (toLook) looks.give(b, toLook.split(','));
      graph.edges.push({
        from: a,
        to: b,
        label: label || null,
        ...(runs && label === said ? { runs } : {}),
        style: by === '--' ? 'solid' : 'dotted',
        arrowStart: tips[0] !== 'none',
        arrowEnd: tips[1] !== 'none',
        tips,
      });
      return;
    }
    if (PASSED_OVER.test(line)) return;
    const member = MEMBER.exec(line);
    if (member) {
      add(members, node(member[1], member[2]).id, memberOf(member[3]));
      return;
    }
    const alone = ALONE.exec(line);
    if (!alone) throw new MermaidParseError(`Can't read "${line}"`, lineNo);
    const { id } = node(alone[1], alone[2]);
    if (alone[3]) looks.give(id, alone[3].split(','));
  };

  /** A line, which can open or close something and go on after it. */
  const read = (line: string, lineNo: number): void => {
    if (!line) return;
    const now = stack.at(-1);
    const end = closing(line);
    if (now && 'body' in now) {
      const said = (end < 0 ? line : line.slice(0, end)).trim();
      const kind = /^<<\s*(.*?)\s*>>$/.exec(said);
      if (kind) add(kinds, now.body, kind[1]);
      else if (said) add(members, now.body, memberOf(said));
    } else {
      const inside = /^((?:class|namespace)\s[^{]*\{)\s*(\S[^]*)$/.exec(line);
      if (inside) {
        statement(inside[1], lineNo);
        read(inside[2], lineNo);
        return;
      }
      const said = (end < 0 ? line : line.slice(0, end)).replace(/;\s*$/, '').trim();
      if (said) statement(said, lineNo);
    }
    if (end < 0) return;
    if (!stack.pop()) throw new MermaidParseError('"}" with nothing to close', lineNo);
    read(line.slice(end + 1).trim(), lineNo);
  };

  const lines = unfence(text).split('\n');
  /** A note over several lines, or a description for screen readers, until its end. */
  let open: { words: string; until: string } | null = null;
  lines.forEach((raw, index) => {
    const lineNo = index + 1;
    let line = raw.replace(/%%.*$/, '').trim();
    if (open) {
      open.words += `\n${line}`;
      if (!line.includes(open.until)) return;
      if (open.until === '"') read(open.words, lineNo);
      open = null;
      return;
    }
    if (!line) return;
    if (!sawHeader) {
      if (!HEADER.test(line)) throw new MermaidParseError('Expected "classDiagram"', lineNo);
      sawHeader = true;
      line = line.replace(HEADER, '').trim();
    }
    if (/^note\s[^"]*"[^"]*$/.test(line)) open = { words: line, until: '"' };
    else if (/^accDescr\s*\{[^}]*$/.test(line)) open = { words: '', until: '}' };
    else read(line, lineNo);
  });
  if (!sawHeader) throw new MermaidParseError('Empty diagram', 1);
  const unclosed = stack.at(-1);
  if (unclosed) {
    const name = 'body' in unclosed ? unclosed.body : unclosed.namespace.replace(/^namespace /, '');
    throw new MermaidParseError(`"${name}" isn't closed with "}"`, lines.length);
  }
  if (open) throw new MermaidParseError('A note isn’t closed with a quote', lines.length);

  for (const { of, note } of notes) {
    const on = node(of);
    on.notes = [...(on.notes ?? []), note];
  }
  for (const found of graph.nodes.values()) {
    const { id } = found;
    if (circles.has(id)) found.shape = 'text';
    else if (!found.isNote) {
      const own = members.get(id) ?? [];
      const attributes = own.filter((member) => !member.isMethod);
      const methods = own.filter((member) => member.isMethod);
      found.parts = {
        stereotypes: kinds.get(id) ?? [],
        ...(attributes.length > 0 ? { attributes: eachOnALine(attributes) } : {}),
        ...(methods.length > 0 ? { methods: eachOnALine(methods) } : {}),
      };
    }
    Object.assign(found, looks.of(id, !found.isNote));
    const link = links.get(id);
    if (link) found.link = link;
  }
  const title = titleAbove(text);
  return { ...graph, ...(title ? { title } : {}) };
}

function eachOnALine(said: FormattedText[]): FormattedText {
  const text = said.map((words) => words.text).join('\n');
  if (!said.some((words) => words.runs)) return { text };
  return { text, runs: said.flatMap((words, i) => [...(i > 0 ? [{ text: '\n' }] : []), ...textRuns(words)]) }; // prettier-ignore
}
