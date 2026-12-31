import type { Arrowhead } from '@mavisdraw/types';
import { joinRows } from './erRows';
import { word } from './erWord';
import {
  cleanLabel,
  MermaidParseError,
  normalizeDirection,
  slug,
  titleAbove,
  unfence,
  type MermaidEdge,
  type MermaidGraph,
} from './parse';
import { unusedNames } from './unused';

/**
 * Parser for Mermaid's entity relationship diagrams (`erDiagram`): the
 * tables of a database, their fields, and which of them belong together.
 * Styling is passed over, as in a flowchart. What comes out is a graph like
 * a flowchart's, whose nodes have fields.
 */

/** A field of an entity. */
export interface ErField {
  name: string;
  /** As written (`string`, `varchar(99)`); empty when it says none. */
  type: string;
  /** `PK`, `FK`, `UK`. */
  keys: string[];
  comment?: string;
}

const HEADER_RE = /^erDiagram\b\s*;?/i;
const IGNORED_RE = /^(classDef|class|style|linkStyle|click|title|accTitle|accDescr)\b/;

/** Quick check used to decide whether pasted text is one of these. */
export function isMermaidEr(text: string): boolean {
  const first = unfence(text)
    .split('\n')
    .map((l) => l.replace(/%%.*$/, '').trim())
    .find((l) => l.length > 0);
  return !!first && HEADER_RE.test(first);
}

// An entity: its id (short, so that `id1||--||id2` is read), the name it's
// shown by (`p["Customer Account"]`) and its class
const ENTITY = String.raw`("[^"]+"|[^\s"[\]{}|:]+?)(?:\s*\[\s*("[^"]*"|[^\]"]*?)\s*\])?(?:\s*:::\s*[\w,-]+)?`;
const SIGN = String.raw`\|\||\|o|o\||\}o|o\{|\}\||\|\{`;
const WORDS = String.raw`one or zero|zero or one|one or more|one or many|many\(1\)|1\+|zero or more|zero or many|many\(0\)|0\+|only one|1`;
const RELATION_RE = new RegExp(
  String.raw`^${ENTITY}\s*(${SIGN}|(?<=\s)(?:${WORDS}))\s*(--|\.\.|\.-|-\.|(?<=\s)(?:optionally to|to)(?=\s))\s*(${SIGN}|(?:${WORDS})(?=\s))\s*${ENTITY}\s*(?::(?!::)\s*(.*?))?\s*;?$`,
  'i',
);
const BLOCK_RE = new RegExp(String.raw`^${ENTITY}\s*\{(.*)$`);
const ALONE_RE = new RegExp(String.raw`^${ENTITY}\s*;?$`);

/** How many of the entity at an end there are, as the connector's end is drawn. */
function headOf(cardinality: string): Arrowhead {
  switch (cardinality.toLowerCase()) {
    case '||':
    case 'only one':
    case '1':
      return 'one';
    case '|o':
    case 'o|':
    case 'one or zero':
    case 'zero or one':
      return 'zero-or-one';
    case '}|':
    case '|{':
    case 'one or more':
    case 'one or many':
    case 'many(1)':
    case '1+':
      return 'one-or-many';
    default:
      return 'zero-or-many';
  }
}

const KEYS = String.raw`(?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*`;
const FIELD_RE = new RegExp(
  String.raw`([^\s"{}]+)\s+([^\s"{},]+)(?:[ \t]+(${KEYS})(?=\s|"|$))?(?:[ \t]*"([^"]*)")?`,
  'g',
);
const LINE_RE = new RegExp(String.raw`^(.*?)(?:(?:^|\s+)(${KEYS}))?(?:\s*"([^"]*)")?\s*;?$`);

function fieldOf(type: string, name: string, keys = '', comment = ''): ErField {
  const listed = keys ? keys.split(',').map((k) => k.trim()) : [];
  // (`*id` is its primary key too)
  if (name.startsWith('*') && !listed.includes('PK')) listed.unshift('PK');
  const [exact, ...rest] = cleanLabel(comment).split(', ');
  // A type Mermaid can't have (`decimal(10,2)`), said beside it (erExport.ts)
  const isType = exact !== type && word(exact) === type;
  const said = isType ? rest.join(', ') : cleanLabel(comment);
  return {
    name: name.replace(/^\*/, ''),
    type: isType ? exact : type.replace(/^_$/, ''),
    keys: listed,
    ...(said ? { comment: said } : {}),
  };
}

/** The fields on a line of an entity: one each, as they're mostly written. */
function fieldsOn(line: string): ErField[] {
  const [, said, keys, comment] = LINE_RE.exec(line) ?? [];
  const words = said?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (words.length === 0) return [];
  // A type of several words isn't Mermaid's, but it's how databases call some
  if (!said.includes('"') && !new RegExp(String.raw`\s${KEYS}\s`).test(said)) {
    const name = words.pop()!;
    return [fieldOf(words.join(' '), name, keys, comment)];
  }
  return Array.from(line.matchAll(FIELD_RE), ([, type, name, k, c]) => fieldOf(type, name, k, c));
}

export function parseMermaidEr(text: string): MermaidGraph {
  const lines = unfence(text).split('\n');
  // Left to right unless it says: a table's rows are joined at its sides
  const graph: MermaidGraph = {
    direction: 'LR',
    nodes: new Map(),
    edges: [],
    subgraphs: new Map(),
  };
  const unused = unusedNames(graph.subgraphs);
  const stack: string[] = [];
  const relations: Array<MermaidEdge & { heads: [Arrowhead, Arrowhead] }> = [];
  let sawHeader = false;
  let open: ErField[] | null = null;

  const plain = (name: string) => name.replace(/^"(.*)"$/, '$1');
  const entity = (written: string, alias?: string) => {
    const id = plain(written);
    if (graph.subgraphs.has(slug(id)) && !graph.nodes.has(id)) return { id: slug(id), fields: [] };
    let node = graph.nodes.get(id);
    if (!node) {
      const subgraph = stack.at(-1) ?? null;
      node = { id, label: cleanLabel(written), shape: 'rect', subgraph, fields: [] };
      graph.nodes.set(id, node);
    }
    if (alias) node.label = cleanLabel(alias);
    // (First mentioned outside, by what it's joined to)
    if (node.subgraph === null) node.subgraph = stack.at(-1) ?? null;
    return { id, fields: node.fields! };
  };

  lines.forEach((raw, index) => {
    const lineNo = index + 1;
    let line = raw.replace(/%%.*$/, '').trim();
    if (!line) return;
    if (!sawHeader) {
      if (!HEADER_RE.test(line)) throw new MermaidParseError('Expected "erDiagram"', lineNo);
      sawHeader = true;
      line = line.replace(HEADER_RE, '').trim();
      if (!line) return;
    }
    if (open) {
      const end = line.replace(/"[^"]*"/g, (s) => '_'.repeat(s.length)).indexOf('}');
      open.push(...fieldsOn(end < 0 ? line : line.slice(0, end)));
      if (end >= 0) open = null;
      return;
    }

    const relation = RELATION_RE.exec(line);
    if (relation) {
      const [, from, fromAs, left, by, right, to, toAs, label] = relation;
      relations.push({
        from: entity(from, fromAs).id,
        to: entity(to, toAs).id,
        label: cleanLabel(label ?? '') || null,
        style: by === '--' || by.toLowerCase() === 'to' ? 'solid' : 'dotted',
        arrowStart: false,
        arrowEnd: false,
        heads: [headOf(left), headOf(right)],
      });
      return;
    }

    const sub = /^subgraph\s+(.+)$/i.exec(line);
    if (sub) {
      const titled = /^("[^"]+"|\S+)\s*\[(.+)\]$/.exec(sub[1].trim());
      const id = slug(plain(titled ? titled[1] : sub[1].trim()));
      const unique = unused(id);
      const title = cleanLabel(titled ? titled[2] : sub[1]);
      const parent = stack.at(-1) ?? null;
      graph.subgraphs.set(unique, { id: unique, title, parent, direction: 'LR' });
      stack.push(unique);
      return;
    }
    if (/^end$/i.test(line)) {
      if (stack.length === 0) throw new MermaidParseError('"end" without "subgraph"', lineNo);
      stack.pop();
      return;
    }
    const direction = /^direction\s+(TB|TD|BT|LR|RL)\s*;?$/i.exec(line);
    if (direction) {
      const within = graph.subgraphs.get(stack.at(-1) ?? '') ?? graph;
      within.direction = normalizeDirection(direction[1]);
      return;
    }

    const block = BLOCK_RE.exec(line);
    if (block) {
      // (A description of the diagram in several lines, for screen readers, is passed over)
      const fields = block[1] === 'accDescr' ? [] : entity(block[1], block[2]).fields;
      const rest = block[3].trim();
      if (rest.endsWith('}')) {
        const all = rest.slice(0, -1).matchAll(FIELD_RE);
        fields.push(...Array.from(all, ([, type, name, k, c]) => fieldOf(type, name, k, c)));
      } else {
        open = fields;
        if (rest) fields.push(...fieldsOn(rest));
      }
      return;
    }
    if (IGNORED_RE.test(line)) return;
    const alone = ALONE_RE.exec(line);
    if (!alone) throw new MermaidParseError(`Can't read "${line}"`, lineNo);
    entity(alone[1], alone[2]);
  });

  if (!sawHeader) throw new MermaidParseError('Empty diagram', 1);
  if (open) throw new MermaidParseError('An entity isn’t closed with "}"', lines.length);
  if (stack.length > 0) {
    throw new MermaidParseError(`Unclosed subgraph "${stack[stack.length - 1]}"`, lines.length);
  }
  graph.edges = joinRows(relations, (id) => graph.nodes.get(id));
  const title = titleAbove(text);
  return { ...graph, ...(title ? { title } : {}) };
}
