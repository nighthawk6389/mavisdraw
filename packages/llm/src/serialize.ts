import type { Diagram } from '@mavisdraw/types';
import {
  contentsOf,
  cellKey,
  hasName,
  isFrame,
  isTable,
  nameSaid,
  parseLink,
  shapesInCells,
  tableLayout,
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
  TextElement,
} from '@mavisdraw/types';
import type { MavisDrawScene } from '@mavisdraw/types';
import { connectorEnds, writtenConnector } from './connector.js';
import type { WrittenScene } from './deserialize.js';
import {
  writtenDetails,
  writtenLabel,
  writtenName,
  writtenOnConnection,
  readName,
} from './labelMarkdown.js';
import { getBoundLabel, getElementLabel, isNote, labelParts } from './labels.js';
import { isStencilId } from './stencils.js';
import { lookLines, looksOf, trackCalled } from './tableLooks.js';
import { tableMarkdown } from './tables.js';

// ── Public API ──────────────────────────────────────────────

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
  /** What's said of tables' looks, when that's known. */
  looks?: WrittenScene['looks'];
}

/**
 * A MavisDraw scene as Markdown that people and agents can read.
 *
 * Element names, types, connections and links: no coordinates, sizes or
 * styling, but for words in bold and such, and how tables look (their
 * colours say things: what's late, who does what). Their sizes only when the
 * scene is from Markdown that gives them.
 *
 * `whole`: the map the scene is part of, so that links out of it are written too.
 */
export function serializeScene(
  scene: WrittenScene,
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
    { ...linkable, looks: scene.looks },
    lines,
    0,
    new Set(),
  );

  return lines.join('\n');
}

/** Titles can run over lines, or quote things: here they're on one line, in quotes. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').replace(/"/g, "'").trim();

/** What an element is called, plain: where it's said again. */
const labelLine = (el: MavisElement, elementMap: Map<string, MavisElement>) =>
  writtenName(getElementLabel(el, elementMap));

/** …and where it's defined, with its formats and line breaks. */
function nameLine(el: MavisElement, elementMap: Map<string, MavisElement>): string {
  const label = hasName(el)
    ? nameSaid(el)
    : el.type === 'text'
      ? { text: (el as TextElement).text, runs: (el as TextElement).runs }
      : isTable(el)
        ? null
        : getBoundLabel(el, elementMap);
  const whole = el.type === 'text' || isNote(el) || hasName(el);
  const name = label && (whole ? label : labelParts(label).name);
  return (name?.text.trim() && writtenLabel(name)) || labelLine(el, elementMap);
}

/** An end of a connection. A frame says so: it isn't a part, and one can have the same name. */
const endLine = (el: MavisElement, elementMap: Map<string, MavisElement>) =>
  `${el.type === 'frame' ? 'frame ' : ''}"${labelLine(el, elementMap)}"`;

/** The row (or column) of a table that a connection is at, by its name: ` › "customer_id"`. */
function rowOf(binding: LinearElement['startBinding'], shape: MavisElement): string {
  const name = binding?.track && isTable(shape) ? trackName(shape, binding.track) : null;
  return name ? ` › "${writtenName(name)}"` : '';
}

/** What's in each of a table's cells, by the row's and the column's name (or number, from 1). */
function inCells(
  table: TableElement,
  elements: MavisElement[],
  elementMap: Map<string, MavisElement>,
): string[] {
  const { rows, columns } = tableLayout(table);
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
      const at = `${trackCalled(table, 'row', cell.row)}, ${trackCalled(table, 'column', cell.column)}`;
      return `- in ${at}: ${names.join(', ')}`;
    });
}

const LINES = new Set(['arrow', 'line', 'freedraw']);

/** Whose line in a sequence diagram each bar on one is: it says when they're busy, not who. */
function barsOn(
  elements: MavisElement[],
  elementMap: Map<string, MavisElement>,
): Map<string, MavisElement> {
  const lines = elements.filter((el) => el.type === 'rectangle' && el.stencil === 'lifeline');
  const bars = new Map<string, MavisElement>();
  if (lines.length === 0) return bars;
  for (const el of elements) {
    if (el.type !== 'rectangle' || el.stencil || getBoundLabel(el, elementMap)) continue;
    const [x, y] = [el.x + el.width / 2, el.y + el.height / 2];
    const on = lines.find(
      (line) =>
        el.width < line.width &&
        Math.abs(x - line.x - line.width / 2) < line.width / 4 &&
        y > line.y &&
        y < line.y + line.height,
    );
    if (on) bars.set(el.id, on);
  }
  return bars;
}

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

  const bars = barsOn(diagramElements, elementMap);
  /** What a connector's end is at, by the name it goes by here. */
  const endAt = (binding: LinearElement['startBinding']) =>
    binding ? (bars.get(binding.elementId) ?? elementMap.get(binding.elementId)) : undefined;

  for (const el of diagramElements) {
    if (bars.has(el.id)) continue;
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

  // (What happens in a sequence diagram, in order)
  if (shapes.some((el) => el.type === 'rectangle' && el.stencil === 'lifeline')) {
    connections.sort((a, b) => a.y - b.y);
  }

  // Elements section
  if (shapes.length > 0 || portals.length > 0 || frames.length > 0) {
    lines.push(`${headingPrefix}# Elements`);
    lines.push('');

    for (const el of shapes) {
      const label = nameLine(el, elementMap);
      const connectedTo = getConnections(el, connections, endAt, elementMap);
      let line = `- [${el.type}] "${label}"`;
      // What it stands for: a topic, a cache, a dead-letter queue…
      const pattern = el.type === 'rectangle' ? (el as RectangleElement).stencil : null;
      if (isStencilId(pattern)) line += ` (pattern: ${pattern})`;
      if (el.icon && /^[\w-]+$/.test(el.icon)) line += ` (icon: ${el.icon})`;
      if (connectedTo.length > 0) {
        line += ` → connected to ${connectedTo.join(', ')}`;
      }
      lines.push(line);
      pushLink(el, linkable, lines);
      if (isTable(el)) {
        for (const row of tableMarkdown(el).split('\n')) lines.push(`  ${row}`);
        const { widths = {}, heights = {} } = linkable.looks?.get(el.id) ?? {};
        const looks = { ...looksOf(el), widths, heights };
        for (const look of lookLines(el, looks)) lines.push(`  ${look}`);
        for (const held of inCells(el, diagramElements, elementMap)) lines.push(`  ${held}`);
      }
      // The list under its name
      const said = el.type === 'text' || isNote(el) ? null : getBoundLabel(el, elementMap);
      for (const under of said ? writtenDetails(said) : []) lines.push(`  - text: ${under}`);
    }

    for (const portal of portals) {
      const targetDiagram = diagramMap.get(portal.targetDiagramId);
      let line = `- [portal] "${nameLine(portal, elementMap)}"`;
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
      const name = nameLine(frame, elementMap);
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
        const ends = connectorEnds(conn);
        const [fromEl, toEl] = [endAt(ends.from), endAt(ends.to)];
        if (!fromEl || !toEl) continue;

        const from = `${endLine(fromEl, elementMap)}${rowOf(ends.from, fromEl)}`;
        const to = `${endLine(toEl, elementMap)}${rowOf(ends.to, toEl)}`;

        // Check for bound text label on the arrow
        const said = getBoundLabel(conn, elementMap);
        const arrowLabel = said && writtenOnConnection(said);
        const arrowType = writtenConnector(conn);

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
  if (both) return { title: both[1], shape: readName(both[2]) };
  const title = /^"(.+)"$/.exec(written)?.[1];
  return title === undefined ? null : { title };
}

/** …and written that way, from their names. */
export const writeTarget = (to: { title: string; shape?: string }): string =>
  `"${oneLine(to.title)}"` + (to.shape === undefined ? '' : ` › "${writtenName(to.shape)}"`);

/** What it points to, each once (but itself: a table's row can point to another of its rows). */
function getConnections(
  el: MavisElement,
  connections: LinearElement[],
  endAt: (binding: LinearElement['startBinding']) => MavisElement | undefined,
  elementMap: Map<string, MavisElement>,
): string[] {
  const targets = new Set<string>();
  for (const conn of connections) {
    const { from, to } = connectorEnds(conn);
    const target = endAt(to);
    if (target && target !== el && endAt(from) === el) targets.add(endLine(target, elementMap));
  }
  return Array.from(targets);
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
