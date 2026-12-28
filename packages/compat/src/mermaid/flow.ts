/**
 * Reader for Mermaid flowcharts (`graph` / `flowchart`): whatever Mermaid
 * reads in one, this does. Shapes by their brackets or by name (`A@{ shape:
 * cyl }`), links with their ends, labels and ids, chains (`a --> b --> c`),
 * `&` fan-out, nested `subgraph … end` blocks, `click` links and colours
 * (`classDef`, `class`, `style`, `linkStyle`).
 */

import type { Arrowhead } from '@mavisdraw/types';
import { stencilById } from '@mavisdraw/export/library';
import { webLink } from '@mavisdraw/math';
import { parse as parseYaml } from 'yaml';
import { readFlowLabel, type FlowLabel } from './flowLabel';
import { iconNamed, isSign, shapeNamed, type NamedShape } from './flowShapes';
import { readStyle, type MermaidStyle } from './flowStyle';
import { readRows } from './joins';
import {
  MermaidParseError,
  normalizeDirection,
  slug,
  unfence,
  type MermaidDirection,
  type MermaidEdge,
  type MermaidGraph,
  type MermaidShape,
} from './parse';

const HEADER =
  /(?:graph|flowchart(?:-elk)?)(?:[ \t]+(TB|TD|BT|LR|RL|[<>^v]))?[ \t]*(?=[;\n]|%%|$)/iy;
const ARROWS: Record<string, MermaidDirection> = { '>': 'LR', '<': 'RL', '^': 'BT', v: 'TB' };
/** Nothing between two statements: lines, `;` and comments. */
const BETWEEN = /(?:[\s;]|%%[^\n]*)+/y;
const SPACE = /[^\S\n]*/y;
/** A comment after a statement (Mermaid only takes it on a line of its own). */
const ENDS = /[^\S\n]*(?=[;\n]|%%|$)/y;

/**
 * A node's name: letters and digits of any language, and most signs, as far
 * as they don't start a link (`a-->b`, `a.->b`, `a==>b`) or a class.
 */
const ID =
  /(?:[\p{L}\p{M}\p{N}_*#$!?'+\\/]|%(?!%)|\.(?![-.])|:(?=[\p{L}\p{N}_])|-(?=[\p{L}\p{N}_*#])|=(?=[\p{L}\p{N}_]))+/uy;
/** `icon-user`: the icon a node of an exported map has. */
export const ICON_CLASS = 'icon-';
/** Classes that say what a node of one is, rather than how it looks. */
const isKind = (name: string) =>
  /^(?:queue|table|ellipse|triangle)$/.test(name) || !!stencilById(name);
const CLASS_LAST = /:::[\p{L}\p{N}_,-]+\s*$/u;
const CLASSES = /:::((?:[\p{L}\p{N}_,]|-(?![-.>=]))+)/uy;

/** A whole link; what's before its line, and after it, is how it ends. */
const LINK = /([<xo])?(--+(?=[-xo>])|==+(?=[=xo>])|-?\.+-)([-=>xo])?/y;
const HIDDEN = /~~~+/y;
/** A link with its label in it (`-- text -->`), as far as the label. */
const OPEN_LINK = /([<xo])?(--|==|-\.)/y;
/** …and what's after the label, for each. */
const CLOSE_LINK: Record<string, RegExp> = {
  '--': /(--+)([-xo>])/g,
  '==': /(==+)([=xo>])/g,
  '-.': /(?<!\.)(\.+-)([xo>])?/g,
};
/** The next line goes on with a link, rather than with a node called `x` or `o`. */
const GOES_ON = /(?:\s|%%[^\n]*)*(?=<?(?:--|==|-\.)|~~~|\|)/y;
const LINK_ID = /([^\s@"|&;]+)@(?=[<xo]?(?:--|==|-\.)|~~~)/y;

// Opening → closing delimiters, longest first so `([` wins over `(`
const BRACKETS: Array<[open: string, close: string, shape: MermaidShape]> = [
  ['(((', ')))', 'circle'],
  ['([', '])', 'stadium'],
  ['[[', ']]', 'subroutine'],
  ['[(', ')]', 'cylinder'],
  ['((', '))', 'circle'],
  ['(-', '-)', 'ellipse'],
  ['{{', '}}', 'hexagon'],
  ['[/', '/]', 'parallelogram'],
  ['[/', '\\]', 'trapezoid'],
  ['[\\', '\\]', 'parallelogram'],
  ['[\\', '/]', 'trapezoid'],
  ['[', ']', 'rect'],
  ['(', ')', 'round'],
  ['{', '}', 'diamond'],
  ['>', ']', 'asymmetric'],
];

interface NodeRef extends Partial<NamedShape> {
  id: string;
  label?: FlowLabel;
  classes?: string[];
}

type Link = Pick<MermaidEdge, 'style' | 'arrowStart' | 'arrowEnd' | 'tips' | 'layoutOnly'> & {
  id?: string;
  label?: FlowLabel;
};

const TIPS: Record<string, Arrowhead> = { '>': 'arrow', '<': 'arrow', o: 'dot', x: 'bar' };

/** A link's line and ends, from the signs it's written with. */
function drawn(line: string, start: string | undefined, end: string | undefined): Link {
  const tips = [TIPS[start ?? ''] ?? 'none', TIPS[end ?? ''] ?? 'none'] as const;
  return {
    style: line.includes('=') ? 'thick' : line.includes('.') ? 'dotted' : 'solid',
    arrowStart: tips[0] !== 'none',
    arrowEnd: tips[1] !== 'none',
    ...(tips.some((tip) => tip === 'dot' || tip === 'bar') ? { tips: [...tips] } : {}),
  };
}

/** The text, read from one place on. */
class Reader {
  at = 0;
  constructor(readonly text: string) {}

  /** What's here, if it's this; reads on after it. */
  take(what: RegExp): RegExpExecArray | null {
    what.lastIndex = this.at;
    const found = what.exec(this.text);
    if (found) this.at += found[0].length;
    return found;
  }

  takeWord(word: string): boolean {
    if (!this.text.startsWith(word, this.at)) return false;
    this.at += word.length;
    return true;
  }

  get done(): boolean {
    return this.at >= this.text.length;
  }

  /** The rest of the line, or up to a `;` that's in no quotes. */
  rest(): string {
    return this.take(/(?:"[^"\n]*"|[^;\n"]|")*/y)![0].trim();
  }

  /** What's left of the line, to say what couldn't be read. */
  get here(): string {
    const end = this.text.indexOf('\n', this.at);
    const line = this.text.slice(this.at, end < 0 ? undefined : end).trim();
    return line.length > 80 ? `${line.slice(0, 79)}…` : line;
  }

  fail(message: string, at = this.at): never {
    throw new MermaidParseError(message, this.text.slice(0, at).split('\n').length);
  }
}

/** The text without its fence and settings (`%%{init: …}%%`), with as many lines as before. */
function withoutSettings(written: string): string {
  const text = unfence(written.replace(/\r\n?/g, '\n'));
  let out = '';
  let at = 0;
  for (;;) {
    const start = text.indexOf('%%{', at);
    const end = start < 0 ? -1 : text.indexOf('}%%', start);
    if (end < 0) return out + text.slice(at);
    out += text.slice(at, start) + text.slice(start, end).replace(/[^\n]/g, '');
    at = end + 3;
  }
}

/** Quick check used to decide whether pasted text should be imported as Mermaid. */
export function isMermaidFlowchart(text: string): boolean {
  const reader = new Reader(withoutSettings(text));
  reader.take(BETWEEN);
  return !!reader.take(HEADER);
}

/** Where a label ends: the first of these closings after it, past any quotes it starts with. */
function closing(reader: Reader, open: string): [end: number, close: string, MermaidShape] | null {
  const { text, at } = reader;
  const quote = /\s*"/y;
  quote.lastIndex = at;
  let from = at;
  if (quote.test(text)) {
    const end = text.indexOf('"', quote.lastIndex);
    if (end < 0) return null;
    from = end + 1;
  }
  // Slanted boxes open alike and close either way: whichever comes first
  const ways = BRACKETS.filter(([opens]) => opens === open);
  const last = ways[0][1].at(-1)!;
  for (let end = text.indexOf(last, from); end >= 0; end = text.indexOf(last, end + 1)) {
    for (const [, close, shape] of ways) {
      const start = end + 1 - close.length;
      if (start >= from && text.startsWith(close, start)) return [start, close, shape];
    }
  }
  return null;
}

/** `@{ shape: cyl, label: "Orders" }`: what it says, by name. */
function readData(reader: Reader): Record<string, string> {
  const start = reader.at;
  const inside = reader.take(/(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^"'{}])*(?=\})/y);
  if (!inside) reader.fail(`Can't read "@{${reader.here}"`, start);
  reader.at += 1;
  const written = inside[0];
  try {
    const data: unknown = parseYaml(written.includes('\n') ? written : `{${written}}`);
    if (!data || typeof data !== 'object') return {};
    return Object.fromEntries(
      Object.entries(data).flatMap(([name, value]) =>
        ['string', 'number', 'boolean'].includes(typeof value) ? [[name, String(value)]] : [],
      ),
    );
  } catch {
    return reader.fail(`Can't read "@{${written.trim()}}"`, start);
  }
}

function readNode(reader: Reader): NodeRef | null {
  const id = reader.take(ID)?.[0];
  if (!id) return null;
  const ref: NodeRef = { id };
  const { text } = reader;
  if (reader.takeWord('@{')) {
    const data = readData(reader);
    if (data.shape) Object.assign(ref, shapeNamed(data.shape));
    if (data.label !== undefined) ref.label = readFlowLabel(data.label.replace(/\n+$/, ''));
    const icon = data.icon && iconNamed(data.icon);
    if (icon) ref.icon = icon;
  } else {
    const start = reader.at;
    let open = BRACKETS.find(([opens]) => text.startsWith(opens, start))?.[0];
    if (open) {
      reader.at = start + open.length;
      let found = closing(reader, open);
      // `[/path/to]`: words that start with one, in a plain box
      const plain = text.indexOf(']', reader.at);
      if ((open === '[/' || open === '[\\') && plain >= 0 && !(found && found[0] < plain)) {
        open = '[';
        reader.at = start + 1;
        found = closing(reader, open);
      }
      if (!found) reader.fail(`Can't read "${id}${text.slice(start, start + 40).split('\n')[0]}"`);
      const [end, close, shape] = found;
      let label = text.slice(reader.at, end);
      // (`[|borders:lt|text]`: which sides of the box are drawn)
      if (open === '[') label = label.replace(/^\|[\w-]+:[\w-]+\|/, '');
      ref.label = readFlowLabel(label);
      ref.shape = shape;
      reader.at = end + close.length;
    }
  }
  const classes = reader.take(CLASSES);
  if (classes) ref.classes = classes[1].split(',').filter(Boolean);
  return ref;
}

function readNodes(reader: Reader): NodeRef[] | null {
  const first = readNode(reader);
  if (!first) return null;
  const refs = [first];
  for (;;) {
    const before = reader.at;
    if (!reader.take(/\s*&\s*/y)) return refs;
    const next = readNode(reader);
    if (!next) {
      reader.at = before;
      return refs;
    }
    refs.push(next);
  }
}

/** A link and its label, if there's one here (or on the next line). */
function readLink(reader: Reader): Link | null {
  const before = reader.at;
  reader.take(SPACE);
  if (reader.text[reader.at] === '\n' || reader.text.startsWith('%%', reader.at)) {
    if (!reader.take(GOES_ON)) {
      reader.at = before;
      return null;
    }
  }
  const id = reader.take(LINK_ID)?.[1];
  let link: Link | null = null;
  if (reader.take(HIDDEN)) {
    link = { style: 'solid', arrowStart: false, arrowEnd: false, layoutOnly: true };
  }
  const whole = !link && reader.take(LINK);
  if (whole) link = drawn(whole[2], whole[1], whole[3]);
  if (link) {
    if (reader.take(/\s*\|/y)) {
      const label = reader.take(/\s*"[^"]*"\s*(?=\|)|[^|]*(?=\|)/y);
      if (!label) reader.fail(`Can't read "|${reader.here}"`);
      reader.at += 1;
      link.label = readFlowLabel(label[0]);
    }
    return id ? { ...link, id } : link;
  }

  const opened = reader.take(OPEN_LINK);
  if (!opened) {
    reader.at = before;
    return null;
  }
  const from = reader.at;
  const quoted = reader.take(/\s*"[^"]*"/y);
  const close = CLOSE_LINK[opened[2]];
  close.lastIndex = reader.at;
  const closed = close.exec(reader.text);
  const line = closed && reader.text.slice(from, closed.index);
  if (!closed || !line?.trim() || (!quoted && line.includes('\n'))) {
    reader.at = before;
    return null;
  }
  reader.at = closed.index + closed[0].length;
  return {
    ...drawn(opened[2] + closed[1], opened[1], closed[2]),
    label: readFlowLabel(line),
    ...(id ? { id } : {}),
  };
}

/** The rows an edge's label says it joins, when what's at its ends are tables that have them. */
function joinedRows(graph: MermaidGraph, { from, to, label }: MermaidEdge): Partial<MermaidEdge> {
  if (!label?.includes('→')) return {};
  const has = (id: string, name: string | null) => {
    const node = graph.nodes.get(id);
    if (!name) return true;
    if (node?.className !== 'table') return false;
    return node.label.split(/[|\n]/).some((cell) => cell.trim() === name);
  };
  return readRows(label).find(({ rows }) => has(from, rows[0]) && has(to, rows[1])) ?? {};
}

/** Subgraphs with those they're in before them. */
function parentsFirst({ subgraphs }: MermaidGraph): MermaidGraph['subgraphs'] {
  const sorted: MermaidGraph['subgraphs'] = new Map();
  const put = (id: string) => {
    const subgraph = subgraphs.get(id)!;
    if (sorted.has(id)) return;
    if (subgraph.parent) put(subgraph.parent);
    sorted.set(id, subgraph);
  };
  for (const id of subgraphs.keys()) put(id);
  return sorted;
}

export function parseMermaidFlowchart(text: string): MermaidGraph {
  const reader: Reader = new Reader(withoutSettings(text));
  const graph: MermaidGraph = {
    direction: 'TB',
    nodes: new Map(),
    edges: [],
    subgraphs: new Map(),
  };
  const directionOf = (written: string | undefined) =>
    ARROWS[written ?? ''] ?? normalizeDirection(written);

  reader.take(BETWEEN);
  if (reader.done) reader.fail('Empty diagram', 0);
  const header = reader.take(HEADER);
  if (!header) reader.fail('Expected "graph" or "flowchart" header');
  graph.direction = directionOf(header[1]);

  /** The subgraphs we're in. */
  const stack: Array<{ id: string; at: number }> = [];
  const looks = new Map<string, MermaidStyle>();
  const own = new Map<string, MermaidStyle>();
  const classes = new Map<string, string[]>();
  const edgeLooks = new Map<number | 'default', MermaidStyle>();
  const clicks: Array<{ id: string; url: string }> = [];
  const edgeIds = new Set<string>();

  /** Whether one subgraph is another, or somewhere inside it. */
  const inside = (outer: string, id: string): boolean => {
    const parent = graph.subgraphs.get(id)?.parent;
    return id === outer || (!!parent && inside(outer, parent));
  };

  const touch = (ref: NodeRef) => {
    const current = stack.at(-1)?.id ?? null;
    if (ref.classes) classes.set(ref.id, [...(classes.get(ref.id) ?? []), ...ref.classes]);
    // An edge endpoint can name a subgraph; that's not a node
    const subgraph = graph.subgraphs.get(ref.id);
    if (subgraph && !ref.label) {
      // …which goes in the one that names it
      if (current && !subgraph.parent && !inside(ref.id, current)) subgraph.parent = current;
      return;
    }
    let node = graph.nodes.get(ref.id);
    if (!node) {
      node = { id: ref.id, label: ref.id, shape: 'rect', subgraph: current };
      graph.nodes.set(ref.id, node);
    }
    if (ref.label) {
      node.label = ref.label.text;
      if (ref.label.runs) node.runs = ref.label.runs;
      else delete node.runs;
    }
    const icon = ref.icon ?? ref.label?.icon;
    if (icon) node.icon = icon;
    if (ref.shape) {
      node.shape = ref.shape;
      if (ref.stencil) node.stencil = ref.stencil;
      else delete node.stencil;
    }
    // First subgraph a node appears in claims it
    if (node.subgraph === null && current !== null) node.subgraph = current;
  };

  const openSubgraph = () => {
    const at = reader.at;
    const spec = reader.take(/(?:"[^"]*"|[^;\n"]|")*/y)![0];
    const written = spec
      .replace(/\s%%.*$/, '')
      .replace(CLASS_LAST, '')
      .trim();
    const [, name, label] = /^([^\s["]+)\s*\[([\s\S]+)\]$/.exec(written) ?? [];
    const { text: title, runs } = readFlowLabel(label ?? written);
    const id = name ?? (/^[\p{L}\p{N}_-]+$/u.test(written) ? written : slug(title));
    let unique = id;
    for (let n = 2; graph.subgraphs.has(unique); n++) unique = `${id}_${n}`;
    const parent = stack.at(-1)?.id ?? null;
    graph.subgraphs.set(unique, {
      id: unique,
      title,
      ...(runs ? { runs } : {}),
      parent,
      direction: null,
    });
    stack.push({ id: unique, at });
  };

  const statement = () => {
    const start = reader.at;
    if (reader.take(/subgraph(?=[\s;]|$)/iy)) return openSubgraph();
    if (reader.take(/end(?=[^\S\n]*(?:[;\n]|%%|$))/iy)) {
      if (!stack.pop()) reader.fail('"end" without "subgraph"', start);
      return;
    }
    const direction = reader.take(/direction[^\S\n]+(TB|TD|BT|LR|RL)(?=[^\S\n]*(?:[;\n]|%%|$))/iy);
    if (direction) {
      const current = stack.at(-1);
      if (current) graph.subgraphs.get(current.id)!.direction = directionOf(direction[1]);
      else graph.direction = directionOf(direction[1]);
      return;
    }
    if (reader.take(/accDescr\s*\{[^}]*\}|acc(?:Title|Descr)\s*:[^\n]*/y)) return;
    const styling = reader.take(/(classDef|class|style|linkStyle|click)(?=[^\S\n])/y);
    if (styling) {
      const [, names, said = ''] = /^(\S+(?:\s*,\s*\S+)*)\s*([\s\S]*)$/.exec(reader.rest()) ?? [];
      const each = (names ?? '').split(',').map((name) => name.trim()).filter(Boolean); // prettier-ignore
      if (styling[1] === 'click') {
        const url = webLink(/^(?:href\s+)?"([^"]*)"/.exec(said)?.[1]);
        if (url) for (const id of each) clicks.push({ id, url });
      } else if (styling[1] === 'class') {
        for (const id of each) classes.set(id, [...(classes.get(id) ?? []), said.trim()]);
      } else if (styling[1] === 'linkStyle') {
        const look = readStyle(said.replace(/^interpolate\s+\S+\s*/, ''));
        for (const name of each) {
          const at = name === 'default' ? name : Number(name);
          edgeLooks.set(at, { ...edgeLooks.get(at), ...look });
        }
      } else {
        const into = styling[1] === 'style' ? own : looks;
        for (const name of each) into.set(name, { ...into.get(name), ...readStyle(said) });
      }
      return;
    }

    // (`e1@{ animate: true }`, of a link)
    const data = reader.take(/([^\s@"|&;]+)@\{/y);
    if (data && edgeIds.has(data[1])) {
      readData(reader);
      return;
    }
    reader.at = start;

    // Node declaration or a chain of links
    let nodes = readNodes(reader);
    if (!nodes) reader.fail(`Can't read "${reader.here}"`);
    nodes.forEach(touch);
    for (let link = readLink(reader); link; link = readLink(reader)) {
      const at = reader.at;
      reader.take(/(?:\s|%%[^\n]*\n)*/y);
      const next = readNodes(reader);
      if (!next) reader.fail(`Missing node after link in "${lineAt(reader.text, start)}"`, at);
      next.forEach(touch);
      const { id, label, ...how } = link;
      if (id) edgeIds.add(id);
      for (const from of nodes) {
        for (const to of next) {
          const edge: MermaidEdge = {
            from: from.id,
            to: to.id,
            label: label?.text || null,
            ...how,
          };
          if (label?.runs) edge.runs = label.runs;
          graph.edges.push(edge);
        }
      }
      nodes = next;
    }
  };

  for (;;) {
    if (!reader.take(ENDS)) {
      reader.take(SPACE);
      reader.fail(`Unexpected "${reader.here}"`);
    }
    reader.take(BETWEEN);
    if (reader.done) break;
    statement();
  }
  const unclosed = stack.at(-1);
  if (unclosed) reader.fail(`Unclosed subgraph "${unclosed.id}"`, unclosed.at);

  // Those named before they were there aren't nodes, but are in what named them
  for (const [id, subgraph] of graph.subgraphs) {
    const outer = graph.nodes.get(id)?.subgraph;
    if (outer && !subgraph.parent && !inside(id, outer)) subgraph.parent = outer;
    graph.nodes.delete(id);
  }
  graph.subgraphs = parentsFirst(graph);

  // How everything looks: as all nodes do, then its classes, then itself
  const lookOf = (id: string, named: string[]) => {
    const style: MermaidStyle = Object.assign({}, ...named.map((name) => looks.get(name)));
    Object.assign(style, own.get(id));
    return Object.keys(style).length > 0 ? { style } : {};
  };
  for (const node of graph.nodes.values()) {
    const named = classes.get(node.id) ?? [];
    Object.assign(node, lookOf(node.id, ['default', ...named]));
    // What a map MavisDraw wrote says of it: its icon, and what it's drawn as
    const icon = named.find((name) => name.startsWith(ICON_CLASS));
    if (icon) node.icon ??= iconNamed(icon.slice(ICON_CLASS.length));
    const kind = named.filter(isKind).at(-1) ?? named.at(-1);
    if (kind) node.className = kind;
    if ((kind === 'ellipse' || kind === 'triangle') && node.shape !== 'diamond') node.shape = kind;
    // (A sign's name is only how it's written: it isn't shown)
    if (isSign(node.shape)) node.label = '';
  }
  for (const subgraph of graph.subgraphs.values()) {
    Object.assign(subgraph, lookOf(subgraph.id, classes.get(subgraph.id) ?? []));
  }
  graph.edges.forEach((edge, i) => {
    const look = { ...edgeLooks.get('default'), ...edgeLooks.get(i) };
    if (Object.keys(look).length > 0) edge.look = look;
    Object.assign(edge, joinedRows(graph, edge));
  });
  // (They can come before the node they're about)
  for (const { id, url } of clicks) {
    const node = graph.nodes.get(id);
    if (node) node.link = url;
  }
  return graph;
}

const lineAt = (text: string, at: number) => text.slice(at).split('\n')[0].trim();
