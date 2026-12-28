import type { Diagram } from '@mavisdraw/types';
import {
  contentsOf,
  cellKey,
  hasHeader,
  isCovered,
  isFrame,
  isTable,
  mergedCells,
  MERGED_LEFT,
  MERGED_UP,
  parseLink,
  plainMarkdown,
  shapesInCells,
  tableLayout,
  tableWords,
  toMarkdownTable,
  trackName,
  type CellRef,
} from '@mavisdraw/math';
import type {
  FrameElement,
  MavisElement,
  PortalElement,
  LinearElement,
  GitHubLink,
  RectangleElement,
  TableElement,
} from '@mavisdraw/types';
import type { MavisDrawScene } from '@mavisdraw/types';
import { getBoundText, getElementLabel, isNote, labelDetails } from './labels.js';
import { isStencilId } from './stencils.js';

// ── Public API ──────────────────────────────────────────────

/**
 * Serialize a MavisDraw scene to LLM-readable structured Markdown.
 *
 * Topology-only: element names, types, connections, and GitHub links.
 * No coordinates, sizes, or styling information.
 */
/** A shape's or connector's own label: it's said with what it labels, not again on its own. */
function isLabel(el: MavisElement, elementMap: Map<string, MavisElement>): boolean {
  if (el.type !== 'text') return false;
  const container = (el as { containerId?: string | null }).containerId;
  return !!container && !!elementMap.get(container) && !elementMap.get(container)!.isDeleted;
}

/** Where links can go: the diagrams and shapes they're named by. */
interface Linkable {
  diagrams: Map<string, Diagram>;
  elements: Map<string, MavisElement>;
}

/**
 * `whole`: the map the scene is part of, so that links out of it are written too.
 */
export function serializeScene(
  scene: MavisDrawScene,
  projectName?: string,
  whole: Pick<MavisDrawScene, 'diagrams' | 'elements'> = scene,
): string {
  const { diagrams, elements, rootDiagramId } = scene;

  const diagramMap = new Map<string, Diagram>();
  for (const d of diagrams) {
    diagramMap.set(d.id, d);
  }

  const elementsByDiagram = new Map<string, MavisElement[]>();
  for (const el of elements) {
    if (el.isDeleted) continue;
    const list = elementsByDiagram.get(el.diagramId) ?? [];
    list.push(el);
    elementsByDiagram.set(el.diagramId, list);
  }

  const elementMap = new Map<string, MavisElement>();
  for (const el of elements) {
    if (!el.isDeleted) elementMap.set(el.id, el);
  }

  const lines: string[] = [];

  const rootDiagram = diagramMap.get(rootDiagramId);
  const title = projectName ?? rootDiagram?.title ?? 'Untitled';
  lines.push(`# Architecture: ${title}`);
  lines.push('');

  const linkable: Linkable = {
    diagrams: new Map(whole.diagrams.map((d) => [d.id, d])),
    elements: new Map(whole.elements.filter((el) => !el.isDeleted).map((el) => [el.id, el])),
  };
  // The top level goes by the name it has here
  if (rootDiagram) {
    linkable.diagrams.set(rootDiagramId, { ...rootDiagram, title });
  }

  // Render diagrams recursively starting from root
  serializeDiagram(
    rootDiagramId,
    diagramMap,
    elementsByDiagram,
    elementMap,
    linkable,
    lines,
    0,
    new Set(),
  );

  return lines.join('\n');
}

/** Names can run over lines (a list), or quote things: here they're on one line, in quotes. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').replace(/"/g, "'").trim();

const labelLine = (el: MavisElement, elementMap: Map<string, MavisElement>) =>
  oneLine(getElementLabel(el, elementMap));

/** The row (or column) of a table that a connection is at, by its name: ` › "customer_id"`. */
function rowOf(binding: LinearElement['startBinding'], shape: MavisElement): string {
  const name = binding?.track && isTable(shape) ? trackName(shape, binding.track) : null;
  return name ? ` › "${name}"` : '';
}

/** What's in each of a table's cells, by the row's and the column's name (or number, from 1). */
function inCells(
  table: TableElement,
  elements: MavisElement[],
  elementMap: Map<string, MavisElement>,
): string[] {
  const { rows, columns } = tableLayout(table);
  const called = (axis: 'row' | 'column', id: string) => {
    const name = trackName(table, { axis, id }, true);
    const at = (axis === 'row' ? rows : columns).findIndex((track) => track.id === id);
    return name ? `"${name}"` : String(at + 1);
  };
  const cells = new Map<string, { cell: CellRef; names: string[] }>();
  for (const { cell, elements: held } of shapesInCells(table, elements)) {
    const key = cellKey(cell.row, cell.column);
    const names = cells.get(key)?.names ?? [];
    for (const el of held) {
      if (LINES.has(el.type) || isLabel(el, elementMap)) continue;
      names.push(`"${labelLine(el, elementMap)}"`);
    }
    if (names.length > 0) cells.set(key, { cell, names });
  }
  const order = (tracks: { id: string }[]) => new Map(tracks.map(({ id }, i) => [id, i]));
  const [down, across] = [order(rows), order(columns)];
  return Array.from(cells.values())
    .sort(
      ({ cell: a }, { cell: b }) =>
        down.get(a.row)! - down.get(b.row)! || across.get(a.column)! - across.get(b.column)!,
    )
    .map(({ cell, names }) => {
      const at = `${called('row', cell.row)}, ${called('column', cell.column)}`;
      return `- in ${at}: ${names.join(', ')}`;
    });
}

const LINES = new Set(['arrow', 'line', 'freedraw']);

const arrowOf = ({ type, startArrowhead, endArrowhead }: LinearElement) => {
  if (type !== 'arrow') return '---';
  const drawn = (head: LinearElement['endArrowhead'] | undefined) => !!head && head !== 'none';
  return drawn(startArrowhead) && drawn(endArrowhead) ? '<-->' : '-->';
};

// ── Internals ───────────────────────────────────────────────

function serializeDiagram(
  diagramId: string,
  diagramMap: Map<string, Diagram>,
  elementsByDiagram: Map<string, MavisElement[]>,
  elementMap: Map<string, MavisElement>,
  linkable: Linkable,
  lines: string[],
  depth: number,
  /** Written already: a diagram two systems open into (or one round in a circle) is written once. */
  written: Set<string>,
): void {
  const diagram = diagramMap.get(diagramId);
  if (!diagram || written.has(diagramId)) return;
  written.add(diagramId);

  const diagramElements = elementsByDiagram.get(diagramId) ?? [];
  const headingPrefix = '#'.repeat(Math.min(depth + 2, 6));

  if (depth > 0) {
    lines.push(`${headingPrefix} ${oneLine(diagram.title)}`);
    lines.push('');
  }

  // Separate element types
  const shapes: MavisElement[] = [];
  const connections: LinearElement[] = [];
  const portals: PortalElement[] = [];
  const frames: FrameElement[] = [];

  for (const el of diagramElements) {
    if (el.type === 'arrow' || el.type === 'line') {
      connections.push(el as LinearElement);
    } else if (el.type === 'portal') {
      portals.push(el as PortalElement);
    } else if (isFrame(el)) {
      frames.push(el);
    } else if (el.type !== 'freedraw' && !isLabel(el, elementMap)) {
      shapes.push(el);
    }
  }

  // Elements section
  if (shapes.length > 0 || portals.length > 0 || frames.length > 0) {
    lines.push(`${headingPrefix}# Elements`);
    lines.push('');

    for (const el of shapes) {
      const label = labelLine(el, elementMap);
      const connectedTo = getConnections(el.id, connections, elementMap);
      let line = `- [${el.type}] "${label}"`;
      // What it stands for: a topic, a cache, a dead-letter queue…
      const pattern = el.type === 'rectangle' ? (el as RectangleElement).stencil : null;
      if (isStencilId(pattern)) line += ` (pattern: ${pattern})`;
      if (el.icon && /^[\w-]+$/.test(el.icon)) line += ` (icon: ${el.icon})`;
      if (connectedTo.length > 0) {
        line += ` → connected to ${connectedTo.map((c) => `"${c}"`).join(', ')}`;
      }
      lines.push(line);
      pushLink(el, linkable, lines);
      if (isTable(el)) {
        for (const row of tableRows(el)) lines.push(`  ${row}`);
        for (const held of inCells(el, diagramElements, elementMap)) lines.push(`  ${held}`);
      }
      // The list under its name
      const text = el.type === 'text' || isNote(el) ? null : getBoundText(el, elementMap);
      const details = text ? labelDetails(text) : '';
      if (details) for (const said of details.split('\n')) lines.push(`  - text: ${said}`);
    }

    for (const portal of portals) {
      const targetDiagram = diagramMap.get(portal.targetDiagramId);
      let line = `- [portal] "${oneLine(portal.label)}"`;
      if (targetDiagram) {
        line += ` → drills into "${oneLine(targetDiagram.title)}"`;
      }
      lines.push(line);

      if (portal.githubLink) {
        lines.push(`  - github: ${formatGitHubLink(portal.githubLink)}`);
      }
      pushLink(portal, linkable, lines);
    }

    // Areas drawn round some of them: a team, a network, a phase
    for (const frame of frames) {
      const names = contentsOf(frame, diagramElements)
        .filter((el) => !LINES.has(el.type))
        .map((el) => `"${labelLine(el, elementMap)}"`);
      const name = labelLine(frame, elementMap);
      lines.push(`- [frame] "${name}"${names.length > 0 ? ` around ${names.join(', ')}` : ''}`);
      pushLink(frame, linkable, lines);
    }

    lines.push('');
  }

  // Connections section
  if (connections.length > 0) {
    const namedConnections = connections.filter((c) => c.startBinding && c.endBinding);
    if (namedConnections.length > 0) {
      lines.push(`${headingPrefix}# Connections`);
      lines.push('');

      for (const conn of namedConnections) {
        const fromEl = conn.startBinding ? elementMap.get(conn.startBinding.elementId) : null;
        const toEl = conn.endBinding ? elementMap.get(conn.endBinding.elementId) : null;
        if (!fromEl || !toEl) continue;

        const from = `"${labelLine(fromEl, elementMap)}"${rowOf(conn.startBinding, fromEl)}`;
        const to = `"${labelLine(toEl, elementMap)}"${rowOf(conn.endBinding, toEl)}`;

        // Check for bound text label on the arrow
        const arrowLabel = oneLine(getBoundText(conn, elementMap) ?? '');
        const arrowType = arrowOf(conn);

        if (arrowLabel) {
          lines.push(`- ${from} ${arrowType}[${arrowLabel}] ${to}`);
        } else {
          lines.push(`- ${from} ${arrowType} ${to}`);
        }
        pushLink(conn, linkable, lines);
      }

      lines.push('');
    }
  }

  // Render nested diagrams
  for (const portal of portals) {
    if (portal.targetDiagramId && diagramMap.has(portal.targetDiagramId)) {
      serializeDiagram(
        portal.targetDiagramId,
        diagramMap,
        elementsByDiagram,
        elementMap,
        linkable,
        lines,
        depth + 1,
        written,
      );
    }
  }
}

/**
 * A table's rows as a Markdown table's. Its first is its titles, as Markdown
 * has it: empty when the table has none. A first column of titles is in bold,
 * and a cell merged into another says which way that one is.
 */
function tableRows(table: TableElement): string[] {
  const { rows: tracks, columns } = tableLayout(table);
  const merged = mergedCells(table);
  const words = tableWords(table).map((row, r) =>
    row.map((said, c) => {
      const area = merged.get(cellKey(tracks[r].id, columns[c].id));
      if (!area || !isCovered(table, tracks[r].id, columns[c].id)) return plainMarkdown(said);
      return area.cell.column === columns[c].id ? MERGED_UP : MERGED_LEFT;
    }),
  );
  const headed = hasHeader(table, 'row');
  const body = headed ? words.slice(1) : words;
  const titled = hasHeader(table, 'column');
  const rows = [
    headed ? words[0] : words[0].map(() => ''),
    ...body.map(([first, ...rest]) => [
      titled && first.trim() && first !== MERGED_UP ? `**${first.trim()}**` : first,
      ...rest,
    ]),
  ];
  return toMarkdownTable(rows).split('\n');
}

function pushLink(el: MavisElement, { diagrams, elements }: Linkable, lines: string[]): void {
  const link = writtenLink(el.link, diagrams, elements);
  if (link) lines.push(`  - link: ${link}`);
}

/**
 * Where a link goes, as the Markdown writes it: an address, another diagram by
 * its title, or a shape on one (`"Payments" › "Ledger"`), when its name says
 * which. Null when it goes nowhere the Markdown can say.
 */
export function writtenLink(
  value: string | undefined,
  diagrams: ReadonlyMap<string, Diagram>,
  elements: Map<string, MavisElement>,
): string | null {
  const link = parseLink(value);
  if (link?.kind !== 'diagram') return link?.url ?? null;
  const diagram = diagrams.get(link.id);
  if (!diagram) return null;
  const title = `"${oneLine(diagram.title)}"`;
  const shape = link.shape ? elements.get(link.shape) : undefined;
  // One that's written under its diagram, by a name nothing else there has
  const written = (el: MavisElement) =>
    !el.isDeleted &&
    el.diagramId === diagram.id &&
    !['arrow', 'line', 'freedraw', 'frame'].includes(el.type) &&
    !isLabel(el, elements);
  if (!shape || !written(shape)) return title;
  const name = labelLine(shape, elements);
  for (const el of elements.values()) {
    if (el !== shape && written(el) && labelLine(el, elements) === name) return title;
  }
  return name ? `${title} › "${name}"` : title;
}

/** A diagram (and a shape on it) as `writtenLink` names them, or null for anything else. */
export function readWrittenLink(written: string): { title: string; shape?: string } | null {
  const both = /^"([^"]+)"\s*[›>]\s*"([^"]+)"$/.exec(written);
  if (both) return { title: both[1], shape: both[2] };
  const title = /^"(.+)"$/.exec(written)?.[1];
  return title === undefined ? null : { title };
}

function getConnections(
  elementId: string,
  connections: LinearElement[],
  elementMap: Map<string, MavisElement>,
): string[] {
  const targets: string[] = [];
  for (const conn of connections) {
    if (conn.startBinding?.elementId === elementId && conn.endBinding) {
      const target = elementMap.get(conn.endBinding.elementId);
      if (target) targets.push(labelLine(target, elementMap));
    }
  }
  return targets;
}

function formatGitHubLink(link: GitHubLink): string {
  let result = `${link.owner}/${link.repo}`;
  if (link.path) {
    result += ` @ ${link.path}`;
  }
  if (link.ref && link.ref !== 'main' && link.ref !== 'HEAD') {
    result += ` (${link.ref})`;
  }
  return result;
}
