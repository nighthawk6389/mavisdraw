import type {
  Arrowhead,
  FrameElement,
  LinearElement,
  MavisElement,
  PortalElement,
  RectangleElement,
  StencilId,
  TableElement,
  TextElement,
} from '@mavisdraw/types';
import {
  BOX_CORNER,
  frameOfEach,
  isCovered,
  isFrame,
  isFreeText,
  isTable,
  nameSaid,
  nameText,
  tableLayout,
  tableWords,
  textRuns,
  trackName,
  webLink,
} from '@mavisdraw/math';
import { iconById, isGeneralShape, patternColors, TONE_OUTLINE } from '@mavisdraw/export/library';
import { hexColour, labelHtml } from '../html';
import { exportClasses } from './classExport';
import { exportEr } from './erExport';
import { FRAME_CLASS, ICON_CLASS } from './flow';
import { withRows, type JoinedRows } from './joins';
import { exportSequence } from './sequenceExport';
import { unusedNames } from './unused';

export interface MermaidExportOptions {
  /** Flow direction; by default, the way the top level's connectors mostly run. */
  direction?: 'LR' | 'TB';
}

const SHAPES = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'table',
]);

/** A table's rows, a line each: Mermaid has no tables. MavisDraw reads them back (`:::table`). */
function tableLines(el: MavisElement): string | null {
  if (!isTable(el)) return null;
  const { rows, columns } = tableLayout(el);
  const said = tableWords(el).map((row, r) =>
    row
      // (Merged into another: said there, once)
      .filter((_, c) => !isCovered(el, rows[r].id, columns[c].id))
      .map((w) => w.replace(/\s+/g, ' ').replace(/\|/g, '/').trim())
      .join(' | '),
  );
  return said.filter((row, r) => row || !rowCovered(el, rows[r].id)).join('\n');
}

/** Whether all of a row is part of cells merged from above it. */
const rowCovered = (el: TableElement, row: string) =>
  tableLayout(el).columns.every(({ id }) => isCovered(el, row, id));

const isNote = (el: MavisElement) =>
  el.type === 'rectangle' && (el as RectangleElement).stencil === 'sticky-note';

type Label = Pick<TextElement, 'text' | 'runs'>;

/** The formats Mermaid shows in a label. Colours, code and the marker pen it hasn't. */
const TAGS = { bold: 'b', italic: 'i', underline: 'u', strike: 's' };

/**
 * A label in Mermaid's quoted form: its formats as HTML, and what Mermaid
 * would read as something else (quotes, angle brackets, a backslash) escaped.
 */
function quoted({ text, runs }: Label): string {
  if (!text.trim()) return '" "';
  const plain = runs && textRuns({ text, runs }).map(({ color: _, highlight: __, ...run }) => run);
  const html = labelHtml({ text, ...(plain ? { runs: plain } : {}) }, TAGS)
    // (Quoted with ', as the label is with ")
    .replace(/<a href="([^"]*)">/g, (_, href: string) => `<a href='${href.replace(/'/g, '%27')}'>`)
    .replace(/&(\w+);/g, '#$1;')
    .replace(/"/g, '#quot;')
    .replace(/`/g, '#96;')
    // (Some versions take a line that starts so for Markdown they don't have)
    .replace(/(^|<br>)(\d+)\. /g, '$1$2#46; ')
    .replace(
      /(^|<br>)([-+*]) /g,
      (_, start: string, mark: string) => `${start}#${mark.charCodeAt(0)}; `,
    )
    .replace(/\\/g, '#92;');
  return `"${html}"`;
}

/** An edge label: as a node's, and never a `|`, which would end it. */
const edgeLabel = (label: Label) => quoted(label).replace(/\|/g, '#124;');

/**
 * The nearest thing Mermaid has to each pattern: messages travel in slanted
 * boxes, stores are cylinders, whatever decides where things go is a hexagon,
 * and what works on them has double sides.
 */
const PATTERN_SHAPES: Partial<Record<StencilId, [string, string]>> = {
  topic: ['[/', '/]'],
  'event-log': ['[/', '/]'],
  'dead-letter': ['[/', '/]'],
  'message-bus': ['[/', '/]'],
  message: ['>', ']'],
  router: ['{{', '}}'],
  gateway: ['{{', '}}'],
  splitter: ['[[', ']]'],
  aggregator: ['[[', ']]'],
  translator: ['[[', ']]'],
  filter: ['[[', ']]'],
  function: ['[[', ']]'],
  'scheduled-job': ['[[', ']]'],
  cache: ['[(', ')]'],
  'object-store': ['[(', ')]'],
  'search-index': ['[(', ')]'],
  warehouse: ['[(', ')]'],
  'external-system': ['([', '])'],
  person: ['((', '))'],
  'web-client': ['(', ')'],
  'mobile-client': ['(', ')'],
  pill: ['([', '])'],
  parallelogram: ['[/', '/]'],
  trapezoid: ['[/', '\\]'],
  hexagon: ['{{', '}}'],
  subprocess: ['[[', ']]'],
  cloud: ['(', ')'],
  'speech-bubble': ['(', ')'],
  'sticky-note': ['[', ']'],
};

/**
 * How a shape is written in Mermaid: its delimiters around the label. What it
 * is exactly goes along as a class (`:::topic`), which Mermaid passes over
 * and MavisDraw reads back.
 */
function node(el: MavisElement, label: Label): string {
  const q = quoted(label);
  switch (el.type) {
    case 'ellipse':
      // (Mermaid's has gone in and out of its versions)
      return Math.abs(el.width) > 1.2 * Math.abs(el.height) ? `([${q}]):::ellipse` : `((${q}))`;
    case 'triangle':
      return `[/${q}\\]:::triangle`;
    case 'diamond':
      return `{${q}}`;
    case 'cylinder':
      return `[(${q})]`;
    case 'queue':
      return `[(${q})]:::queue`;
    case 'rectangle': {
      const rect = el as RectangleElement;
      // A shape Mermaid has nothing like (a star, a folder) is a box
      const id = rect.stencil?.startsWith('outline:') ? null : (rect.stencil as StencilId | null);
      const pattern = id && (PATTERN_SHAPES[id] ?? (isGeneralShape(id) ? ['[', ']'] : null));
      if (pattern) return `${pattern[0]}${q}${pattern[1]}:::${id}`;
      // (Every box has its corners taken off a little)
      return rect.roundness > BOX_CORNER ? `(${q})` : `[${q}]`;
    }
    case 'table':
      // (Its columns are told apart by the bars, whatever is beside them)
      return `[${q.replace(/#nbsp;/g, ' ')}]:::table`;
    case 'text':
      return `@{ shape: text, label: ${q} }`;
    default:
      return `[${q}]`;
  }
}

/** Line ends that aren't arrows, as Mermaid's nearest: a dot or a cross. */
const TIPS: Partial<Record<Arrowhead, 'o' | 'x'>> = {
  dot: 'o',
  circle: 'o',
  bar: 'x',
  one: 'x',
};
const headOf = (head: Arrowhead | null | undefined) => (head && head !== 'none' ? head : null);
const isThick = (a: LinearElement) => a.strokeWidth >= 3.5;

/** The arrow between two ids: solid, dotted or thick, with its ends. */
function link(a: LinearElement): string {
  const thick = isThick(a);
  const dotted = !thick && a.strokeStyle !== 'solid';
  const start = headOf(a.startArrowhead);
  const end = headOf(a.endArrowhead);
  const body = thick ? '==' : dotted ? '-.-' : '--';
  return [
    start ? (TIPS[start] ?? '<') : '',
    body,
    end ? (TIPS[end] ?? '>') : thick ? '=' : dotted ? '' : '-',
  ].join('');
}

/** Ink, the colour of whatever nobody has coloured: Mermaid's own does for it. */
const INK = '#1e1e1e';
const inkOf = (el: MavisElement | undefined) => (el && hexColour(el.strokeColor)) ?? INK;
const DASHES: Partial<Record<string, string>> = { dashed: '6 4', dotted: '2 3' };

/** How a shape is coloured as `style` says it, but for what it'd have anyway. */
function shapeStyle(el: MavisElement, color: string): string {
  const usual = usualColors(el);
  const filled = el.fillStyle !== 'none' && hexColour(el.backgroundColor);
  const fill = filled || 'none';
  const stroke = inkOf(el);
  const dashes = DASHES[el.strokeStyle];
  // (The finer one is what patterns and nested systems come with)
  const usualWidth = el.strokeWidth === 2 || el.strokeWidth === TONE_OUTLINE;
  const same =
    fill === (usual?.backgroundColor ?? 'none') &&
    stroke === (usual?.strokeColor ?? INK) &&
    usualWidth &&
    color === INK &&
    !dashes;
  if (same) return '';
  return [
    (filled || usual) && `fill:${fill}`,
    `stroke:${stroke}`,
    !usualWidth && `stroke-width:${el.strokeWidth}px`,
    dashes && `stroke-dasharray:${dashes}`,
    // (On a fill, one that can be read whatever Mermaid's theme)
    (filled || color !== INK) && `color:${color}`,
  ]
    .filter(Boolean)
    .join(',');
}

/** A frame's colours: it has nothing behind it, whatever Mermaid gives a subgraph. */
function frameStyle(el: FrameElement): string {
  const dashes = DASHES[el.strokeStyle];
  return [
    `fill:${(el.fillStyle !== 'none' && hexColour(el.backgroundColor)) || 'none'}`,
    `stroke:${inkOf(el)}`,
    el.strokeWidth !== 1 && `stroke-width:${el.strokeWidth}px`,
    dashes && `stroke-dasharray:${dashes}`,
  ]
    .filter(Boolean)
    .join(',');
}

/** The colours a pattern (or a queue) comes with: its class says them. */
const usualColors = (el: MavisElement) =>
  el.type === 'queue'
    ? patternColors({ type: 'queue' })
    : el.type === 'rectangle'
      ? patternColors({ stencil: (el as RectangleElement).stencil })
      : null;

/** How a connector is coloured, as `linkStyle` says it; none for one in ink. */
function linkStyle(a: LinearElement, label: TextElement | undefined): string {
  const stroke = inkOf(a);
  const color = inkOf(label);
  return [
    stroke !== INK && `stroke:${stroke}`,
    a.strokeWidth !== (isThick(a) ? 3.5 : 2) && `stroke-width:${a.strokeWidth}px`,
    color !== INK && `color:${color}`,
  ]
    .filter(Boolean)
    .join(',');
}

/** What says a thing, with everything it says it of. */
function grouped(said: Array<[of: string, what: string]>): Array<[what: string, of: string[]]> {
  const all = new Map<string, string[]>();
  for (const [of, what] of said) if (what) all.set(what, [...(all.get(what) ?? []), of]);
  return Array.from(all);
}

/** The rows (or columns) of tables a connector joins, by what they say; null when it's none. */
function rowsAt(arrow: LinearElement, byId: ReadonlyMap<string, MavisElement>): JoinedRows | null {
  const rows = [arrow.startBinding, arrow.endBinding].map((binding) => {
    const table = binding?.track && byId.get(binding.elementId);
    return isTable(table) ? trackName(table, binding!.track!) : null;
  });
  return rows.some(Boolean) ? (rows as JoinedRows) : null;
}

/** What's part of the diagram, in the kinds that have no place for a note. */
const isPart = (el: MavisElement) => (SHAPES.has(el.type) && !isNote(el)) || el.type === 'portal';

/**
 * A map as a Mermaid flowchart, to keep in a README or a pull request: its
 * shapes as nodes, its connectors as edges, and each nested system a
 * subgraph holding its own level (and theirs, all the way down), in their
 * colours. Frames are subgraphs too, round what's in them. Pasted back into
 * MavisDraw, it's the same map. Free text no connector joins, drawings and
 * images aren't part of it. One of nothing but a
 * database's tables, of classes, or of lifelines and what passes between
 * them, is what Mermaid has for those (`exportEr`, `exportClasses`,
 * `exportSequence`).
 */
export function exportToMermaid(
  rootDiagramId: string,
  elementsByDiagram: Map<string, MavisElement[]>,
  options: MermaidExportOptions = {},
): string {
  const live = (diagramId: string) =>
    (elementsByDiagram.get(diagramId) ?? []).filter((el) => !el.isDeleted);

  const sequence = exportSequence(live(rootDiagramId));
  if (sequence) return sequence;
  const direction = options.direction ?? directionOf(live(rootDiagramId));
  const er = exportEr(rootDiagramId, live, isPart, direction);
  if (er) return er;
  const classes = exportClasses(rootDiagramId, live, isPart, direction);
  if (classes) return classes;

  // Readable ids from names, unique across the whole file
  const used = new Set<string>();
  const unused = unusedNames(used);
  const idOf = new Map<string, string>();
  const idFor = (el: MavisElement, name: string) => {
    let base =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32) || el.type;
    if (/^\d/.test(base)) base = `n_${base}`;
    // Words Mermaid reads as its own
    if (['end', 'subgraph', 'graph', 'flowchart', 'style', 'class', 'click'].includes(base)) {
      base = `${base}_`;
    }
    const id = unused(base);
    used.add(id);
    idOf.set(el.id, id);
    return id;
  };

  const lines: string[] = [];
  const edges: string[] = [];
  const clicks: string[] = [];
  /** How things look, by id (a link's is which it is): said at the end. */
  const styles: Array<[string, string]> = [];
  const linkStyles: Array<[string, string]> = [];
  const icons: Array<[string, string]> = [];
  const patterns = new Map<string, string>();
  const frames: string[] = [];
  const visited = new Set<string>();

  const writeLevel = (diagramId: string, indent: string) => {
    visited.add(diagramId);
    const elements = live(diagramId);
    const labels = new Map<string, TextElement>();
    for (const el of elements) {
      const label = el as TextElement;
      if (el.type !== 'text' || !label.containerId || !label.text.trim()) continue;
      labels.set(label.containerId, label);
    }
    // Top to bottom, left to right: the order a reader would list them
    const joined = new Set(
      elements.flatMap((el) =>
        el.type === 'arrow' || el.type === 'line'
          ? [el.startBinding?.elementId, el.endBinding?.elementId]
          : [],
      ),
    );
    const byId = new Map(elements.map((el) => [el.id, el]));
    const frameOf = frameOfEach(elements);
    /** What's in each frame (or in none), but for the frames with nothing in them. */
    const inside = new Map<string | undefined, MavisElement[]>();
    const put = (el: MavisElement) => {
      const frame = frameOf.get(el.id);
      const beside = inside.get(frame);
      if (beside) beside.push(el);
      else {
        inside.set(frame, [el]);
        if (frame) put(byId.get(frame)!);
      }
    };
    const isIn = (el: MavisElement) =>
      isPart(el) ||
      (isNote(el) && labels.has(el.id)) ||
      (isFreeText(el) && joined.has(el.id) && el.text.trim() !== '');
    elements.filter(isIn).forEach(put);
    writeShapes(undefined, indent);

    function writeShapes(frame: string | undefined, indent: string) {
      const shapes = inside.get(frame) ?? [];
      shapes.sort((a, b) => a.y - b.y || a.x - b.x).forEach((el) => writeShape(el, indent));
    }
    function writeShape(el: MavisElement, indent: string) {
      if (isFrame(el)) {
        const id = idFor(el, el.name?.trim() || 'frame');
        lines.push(`${indent}subgraph ${id} [${quoted(nameSaid(el))}]`);
        writeShapes(el.id, `${indent}  `);
        lines.push(`${indent}end`);
        frames.push(id);
        styles.push([id, frameStyle(el)]);
        return;
      }
      if (el.type === 'portal') {
        const portal = el as PortalElement;
        const title = portal.label || 'Nested diagram';
        const id = idFor(el, title);
        const name = nameSaid({ ...portal, label: title });
        lines.push(`${indent}subgraph ${id} [${quoted(name)}]`);
        styles.push([id, shapeStyle(portal, inkOf(nameText(portal)))]);
        if (portal.targetDiagramId && !visited.has(portal.targetDiagramId)) {
          writeLevel(portal.targetDiagramId, `${indent}  `);
        }
        lines.push(`${indent}end`);
        return;
      }
      const rows = tableLines(el);
      const label = isFreeText(el) ? el : rows === null ? labels.get(el.id) : { text: rows };
      const id = idFor(el, (rows ? rows.split('\n')[0] : label?.text.trim()) || el.type);
      lines.push(`${indent}${id}${node(el, label ?? { text: ' ' })}`);
      const url = webLink(el.link);
      if (url) clicks.push(`  click ${id} href "${url.replace(/"/g, '%22')}" _blank`);
      if (iconById(el.icon)) icons.push([id, el.icon!]);
      if (isTable(el)) return;
      if (isFreeText(el)) {
        const color = inkOf(el);
        if (color !== INK) styles.push([id, `color:${color}`]);
        return;
      }
      styles.push([id, shapeStyle(el, inkOf(labels.get(el.id)))]);
      const usual = usualColors(el);
      const kind = el.type === 'queue' ? el.type : (el as RectangleElement).stencil;
      if (usual && kind) {
        const { backgroundColor, strokeColor } = usual;
        patterns.set(kind, `fill:${backgroundColor},stroke:${strokeColor},color:${INK}`);
      }
    }
    for (const el of elements) {
      if (el.type !== 'arrow' && el.type !== 'line') continue;
      const a = el as LinearElement;
      const from = a.startBinding && idOf.get(a.startBinding.elementId);
      const to = a.endBinding && idOf.get(a.endBinding.elementId);
      if (!from || !to) continue;
      const label = labels.get(a.id);
      const rows = rowsAt(a, byId);
      // One that points only back is written from there: Mermaid has none that do
      const back = headOf(a.startArrowhead) && !headOf(a.endArrowhead);
      const said = rows
        ? { text: withRows(label?.text.trim() ?? null, back ? [rows[1], rows[0]] : rows) }
        : label;
      const arrow = link(
        back ? { ...a, startArrowhead: 'none', endArrowhead: a.startArrowhead } : a,
      );
      const written = said ? `${arrow}|${edgeLabel(said)}|` : arrow;
      linkStyles.push([String(edges.length), linkStyle(a, label)]);
      edges.push(back ? `  ${to} ${written} ${from}` : `  ${from} ${written} ${to}`);
    }
  };

  writeLevel(rootDiagramId, '  ');
  // Shapes that look alike share a class
  let looks = 0;
  return [
    `flowchart ${direction}`,
    ...lines,
    ...edges,
    ...clicks,
    ...(frames.length > 0 ? [`  class ${frames.join(',')} ${FRAME_CLASS}`] : []),
    ...grouped(icons).map(([icon, of]) => `  class ${of.join(',')} ${ICON_CLASS}${icon}`),
    ...grouped(Array.from(patterns).sort()).map(
      ([look, of]) => `  classDef ${of.join(',')} ${look}`,
    ),
    ...grouped(styles).flatMap(([look, of]) => {
      if (of.length === 1) return [`  style ${of[0]} ${look}`];
      const name = `look${++looks}`;
      return [`  classDef ${name} ${look}`, `  class ${of.join(',')} ${name}`];
    }),
    ...grouped(linkStyles).map(([look, of]) => `  linkStyle ${of.join(',')} ${look}`),
    '',
  ].join('\n');
}

/** Left to right, unless the top level's connectors mostly run up and down. */
function directionOf(elements: MavisElement[]): 'LR' | 'TB' {
  const byId = new Map(elements.map((el) => [el.id, el]));
  let across = 0;
  let down = 0;
  for (const el of elements) {
    if (el.type !== 'arrow') continue;
    const a = el as LinearElement;
    const from = a.startBinding && byId.get(a.startBinding.elementId);
    const to = a.endBinding && byId.get(a.endBinding.elementId);
    if (!from || !to) continue;
    const dx = Math.abs(to.x + to.width / 2 - (from.x + from.width / 2));
    const dy = Math.abs(to.y + to.height / 2 - (from.y + from.height / 2));
    if (dx >= dy) across++;
    else down++;
  }
  return down > across ? 'TB' : 'LR';
}
