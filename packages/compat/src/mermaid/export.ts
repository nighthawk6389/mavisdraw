import type {
  LinearElement,
  MavisElement,
  PortalElement,
  RectangleElement,
  StencilId,
  TableElement,
  TextElement,
} from '@mavisdraw/types';
import { isCovered, isTable, tableLayout, tableWords, trackName, webLink } from '@mavisdraw/math';
import { isGeneralShape } from '@mavisdraw/export/library';
import { exportEr } from './erExport';
import { withRows, type JoinedRows } from './joins';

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

/** A label in Mermaid's quoted form: quotes, angle brackets and line breaks escaped. */
function quoted(text: string): string {
  return `"${text
    .replace(/&/g, '#amp;')
    .replace(/"/g, '#quot;')
    .replace(/</g, '#lt;')
    .replace(/>/g, '#gt;')
    .replace(/\r?\n/g, '<br>')}"`;
}

/** An edge label: as a node's, and never a `|`, which would end it. */
const edgeLabel = (text: string) => quoted(text.replace(/\|/g, '/'));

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
};

/**
 * How a shape is written in Mermaid: its delimiters around the label. What it
 * is exactly goes along as a class (`:::topic`), which Mermaid passes over
 * and MavisDraw reads back.
 */
function node(el: MavisElement, label: string): string {
  const q = quoted(label);
  switch (el.type) {
    case 'ellipse':
      return `((${q}))`;
    case 'diamond':
      return `{${q}}`;
    case 'cylinder':
      return `[(${q})]`;
    case 'queue':
      return `[(${q})]:::queue`;
    case 'rectangle': {
      const rect = el as RectangleElement;
      // A shape Mermaid has nothing like (a star, a folder) is a box
      const pattern =
        rect.stencil &&
        (PATTERN_SHAPES[rect.stencil] ?? (isGeneralShape(rect.stencil) ? ['[', ']'] : null));
      if (pattern) return `${pattern[0]}${q}${pattern[1]}:::${rect.stencil}`;
      return rect.roundness > 0 ? `(${q})` : `[${q}]`;
    }
    case 'table':
      return `[${q}]:::table`;
    default:
      return `[${q}]`;
  }
}

/** The arrow between two ids: solid, dotted or thick, with its heads and label. */
function link(a: LinearElement, label: string | null): string {
  const thick = a.strokeWidth >= 3.5;
  const dotted = !thick && a.strokeStyle !== 'solid';
  const end = a.endArrowhead && a.endArrowhead !== 'none';
  const start = a.startArrowhead && a.startArrowhead !== 'none';
  const body = thick ? '==' : dotted ? '-.-' : '--';
  let op: string;
  if (end) op = `${start ? '<' : ''}${body}>`;
  else op = thick ? '===' : dotted ? '-.-' : '---';
  return label ? `${op}|${edgeLabel(label)}|` : op;
}

/** The rows (or columns) of tables a connector joins, by what they say; null when it's none. */
function rowsAt(arrow: LinearElement, byId: ReadonlyMap<string, MavisElement>): JoinedRows | null {
  const rows = [arrow.startBinding, arrow.endBinding].map((binding) => {
    const table = binding?.track && byId.get(binding.elementId);
    return isTable(table) ? trackName(table, binding!.track!) : null;
  });
  return rows.some(Boolean) ? (rows as JoinedRows) : null;
}

/** What's part of the diagram: sticky notes are about it. */
const isPart = (el: MavisElement) => (SHAPES.has(el.type) && !isNote(el)) || el.type === 'portal';

/**
 * A map as a Mermaid flowchart, to keep in a README or a pull request: its
 * shapes as nodes, its connectors as edges, and each nested system a
 * subgraph holding its own level (and theirs, all the way down). Pasted back
 * into MavisDraw, it's the same map. Free text, drawings and images aren't
 * part of it. One of nothing but a database's tables is what Mermaid has
 * for those (`exportEr`).
 */
export function exportToMermaid(
  rootDiagramId: string,
  elementsByDiagram: Map<string, MavisElement[]>,
  options: MermaidExportOptions = {},
): string {
  const live = (diagramId: string) =>
    (elementsByDiagram.get(diagramId) ?? []).filter((el) => !el.isDeleted);

  const direction = options.direction ?? directionOf(live(rootDiagramId));
  const er = exportEr(rootDiagramId, live, isPart, direction);
  if (er) return er;

  // Readable ids from names, unique across the whole file
  const used = new Set<string>();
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
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}_${n}`;
    used.add(id);
    idOf.set(el.id, id);
    return id;
  };

  const lines: string[] = [];
  const edges: string[] = [];
  const visited = new Set<string>();

  const writeLevel = (diagramId: string, indent: string) => {
    visited.add(diagramId);
    const elements = live(diagramId);
    const labels = new Map<string, string>();
    for (const el of elements) {
      if (el.type === 'text' && (el as TextElement).containerId) {
        labels.set((el as TextElement).containerId!, (el as TextElement).text.trim());
      }
    }
    // Top to bottom, left to right: the order a reader would list them
    const shapes = elements.filter(isPart).sort((a, b) => a.y - b.y || a.x - b.x);
    const byId = new Map(elements.map((el) => [el.id, el]));
    for (const el of shapes) {
      if (el.type === 'portal') {
        const portal = el as PortalElement;
        const title = portal.label || 'Nested diagram';
        const id = idFor(el, title);
        lines.push(`${indent}subgraph ${id} [${quoted(title)}]`);
        if (portal.targetDiagramId && !visited.has(portal.targetDiagramId)) {
          writeLevel(portal.targetDiagramId, `${indent}  `);
        }
        lines.push(`${indent}end`);
        continue;
      }
      const rows = tableLines(el);
      const label = rows ?? labels.get(el.id) ?? '';
      const id = idFor(el, (rows ? rows.split('\n')[0] : label) || el.type);
      lines.push(`${indent}${id}${node(el, label || ' ')}`);
      const url = webLink(el.link);
      if (url) edges.push(`  click ${id} href "${url.replace(/"/g, '%22')}" _blank`);
    }
    for (const el of elements) {
      if (el.type !== 'arrow' && el.type !== 'line') continue;
      const a = el as LinearElement;
      const from = a.startBinding && idOf.get(a.startBinding.elementId);
      const to = a.endBinding && idOf.get(a.endBinding.elementId);
      if (!from || !to) continue;
      const rows = rowsAt(a, byId);
      const label = labels.get(a.id) || null;
      edges.push(`  ${from} ${link(a, rows ? withRows(label, rows) : label)} ${to}`);
    }
  };

  writeLevel(rootDiagramId, '  ');
  return [`flowchart ${direction}`, ...lines, ...edges, ''].join('\n');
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
