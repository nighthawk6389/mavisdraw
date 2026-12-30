import type { Diagram } from '@mavisdraw/types';
import type {
  ConnectorBinding,
  MavisElement,
  RectangleElement,
  PortalElement,
  LinearElement,
  TableElement,
  TextElement,
  GitHubLink,
  StencilId,
} from '@mavisdraw/types';
import type { MavisDrawScene } from '@mavisdraw/types';
import {
  BOX_CORNER,
  CELL_ROOM,
  cellBox,
  diagramLink,
  markdownTableAt,
  markdownWords,
  isTable,
  nameRead,
  TABLE,
  tableLayout,
  trackNamed,
  type CellRef,
  type FormattedText,
  type MarkdownTable,
  webAddress,
  withCellSize,
} from '@mavisdraw/math';
import { labelWith, readDetails, readLabel, readName } from './labelMarkdown.js';
import { nameIn } from './labels.js';
import { readWrittenLink } from './serialize.js';
import { isStencilId } from './stencils.js';
import {
  looksOn,
  readLook,
  withLooks,
  type TableLooks,
  type WrittenLook,
} from './tableLooks.js';
import { gridFrom } from './tables.js';

// ── Public API ──────────────────────────────────────────────

/** A scene read from Markdown, which has more to say of some things than a scene has. */
export interface WrittenScene extends MavisDrawScene {
  /** What's said of how tables look, by their ids: the rest is only as a new one's. */
  looks?: ReadonlyMap<string, TableLooks>;
}

/**
 * Parse LLM-readable structured Markdown back into a MavisDraw scene.
 *
 * This is a best-effort parser. LLM-generated text may not match exactly,
 * so we're lenient with formatting while preserving topology.
 *
 * `outside`: the link for a diagram (and a shape on it) the Markdown names
 * but doesn't have, when it's part of a map that's known.
 */
export function deserializeScene(
  markdown: string,
  outside?: (to: { title: string; shape?: string }) => string | null,
): WrittenScene {
  const lines = markdown.split('\n');
  const ctx = new ParseContext(outside);
  /** Whether anything's been said yet: a map can have a title of its own, or none. */
  let begun = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Skip empty lines
    if (!trimmed) continue;

    // Heading — new diagram section
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const title = headingMatch[2];

      const first = !begun;
      begun = true;

      // Skip "Elements" and "Connections" sub-headings
      if (title === 'Elements' || title === 'Connections') continue;

      // "Architecture: ..." is the root, and so is what a map without one starts with
      if (first || title.startsWith('Architecture:')) {
        ctx.rootTitle = title.replace('Architecture:', '').trim();
        continue;
      }

      // Nested diagram
      ctx.pushDiagram(title, level);
      continue;
    }

    // A table: the rows of the [table] above it, or one on its own
    const rows = markdownTableAt(lines, i);
    begun ||= !!rows || trimmed.startsWith('- ');
    if (rows) {
      ctx.addRows(rows);
      i += rows.lines - 1;
      continue;
    }

    // A frame (an area drawn round shapes) needs places, which Markdown has none of
    if (/^-\s+\[frame\]/.test(trimmed)) {
      ctx.last = null;
      continue;
    }

    // Element line: - [type] "**label**" (pattern: name) (icon: name) ...
    const elementMatch = trimmed.match(
      /^-\s+\[(\w+)\]\s+"([^"]+)"(?:\s+\(pattern:\s*([\w-]+)\))?(?:\s+\(icon:\s*([\w-]+)\))?(?:\s+→\s+(.+))?$/,
    );
    if (elementMatch) {
      const type = elementMatch[1];
      const label = elementMatch[2];
      const pattern = elementMatch[3];
      const icon = elementMatch[4];
      const rest = elementMatch[5] ?? '';

      if (type === 'portal') {
        const drillMatch = rest.match(/drills into "([^"]+)"/);
        ctx.addPortal(label, drillMatch?.[1] ?? null);
      } else {
        ctx.addShape(type, readLabel(label), icon, pattern);
      }
      continue;
    }

    // GitHub link: - github: owner/repo @ path
    const githubMatch = trimmed.match(
      /^-\s+github:\s+([^/\s]+)\/([^\s@]+)(?:\s+@\s+([^\s(]+))?(?:\s+\(([^)]+)\))?$/,
    );
    if (githubMatch) {
      ctx.setLastPortalGitHub({
        owner: githubMatch[1],
        repo: githubMatch[2],
        path: githubMatch[3] ?? '',
        ref: githubMatch[4] ?? 'main',
      });
      continue;
    }

    // Where the element or connection above goes: - link: https://…, - link: "Diagram title"
    // or - link: "Diagram title" › "Shape"
    const linkMatch = trimmed.match(/^-\s+link:\s+(.+)$/);
    if (linkMatch) {
      if (ctx.last) ctx.last.link = linkMatch[1].trim();
      continue;
    }

    // How the table above looks: - style row "Payments": fill: light red
    const look = readLook(trimmed);
    if (look) {
      if (look.look) ctx.addLook(look.look);
      continue;
    }

    // What's in one of the cells of the table above: - in "Payments", "Doing": "Login page"
    const inCell = readInCell(trimmed);
    if (inCell) {
      ctx.putInCell(inCell);
      continue;
    }

    // What the element above says under its name, a line of it each: - text: • item
    const textMatch = line.match(/^\s*-\s+text:(?: (.*?))?\s*$/);
    if (textMatch) {
      const shape = ctx.last;
      if (shape && 'type' in shape) {
        (shape.details ??= []).push(textMatch[1] ?? '');
      }
      continue;
    }

    // Connection line: - "from" --> "to" or - "from" -->[label] "to"; either
    // can be a row of a table: "Orders" › "customer_id"
    const connection = readConnection(trimmed);
    if (connection) {
      ctx.addConnection(connection);
      continue;
    }
  }

  return ctx.toScene();
}

// ── Parse Helpers ───────────────────────────────────────────

/** An end of a connection as it's written: a shape's name, and a row's when it's at one of a table. */
const WRITTEN_END = '"([^"]+)"(?:\\s*[›>]\\s*"([^"]+)")?';
const CONNECTION = new RegExp(
  // (A label can have a link in it, or brackets of its own)
  `^-\\s*${WRITTEN_END}\\s*(<-->|--[->]+)(?:\\[((?:[^[\\]]|\\[[^[\\]]*\\])*)\\])?\\s*${WRITTEN_END}\\s*$`,
);

/** A connection as a line of Markdown writes it, or null when it isn't one. */
export function readConnection(line: string): WrittenConnection | null {
  const found = CONNECTION.exec(line);
  if (!found) return null;
  const [, fromLabel, fromRow, arrow, label, toLabel, toRow] = found;
  return {
    fromLabel: readName(fromLabel),
    toLabel: readName(toLabel),
    label: label || null,
    heads: arrow === '<-->' ? 2 : arrow.includes('>') ? 1 : 0,
    ...(fromRow && { fromRow: readName(fromRow) }),
    ...(toRow && { toRow: readName(toRow) }),
  };
}

/** What a line says is in a cell: its row and column by name, or by number from 1. */
export interface WrittenInCell {
  row: string | number;
  column: string | number;
  names: string[];
}

const TRACK = '("[^"]+"|\\d+)';
const NAMES = '("[^"]+"(?:\\s*,\\s*"[^"]+")*)';
const IN_CELL = new RegExp(`^-\\s*in\\s+${TRACK}\\s*,\\s*${TRACK}\\s*:\\s*${NAMES}$`);

export function readInCell(line: string): WrittenInCell | null {
  const found = IN_CELL.exec(line);
  if (!found) return null;
  const track = (said: string) => 
    said.startsWith('"') ? readName(said.slice(1, -1)) : Number(said);
  return {
    row: track(found[1]),
    column: track(found[2]),
    names: Array.from(found[3].matchAll(/"([^"]+)"/g), (m) => readName(m[1])),
  };
}

/** The cell of a table that a line names; null for a row or column it hasn't got. */
export function cellNamed(table: TableElement, { row, column }: WrittenInCell): CellRef | null {
  const { rows, columns } = tableLayout(table);
  const id = (axis: 'row' | 'column', tracks: { id: string }[], said: string | number) => {
    if (typeof said === 'number') return tracks[said - 1]?.id;
    return trackNamed(table, said, axis)?.id;
  };
  const [r, c] = [id('row', rows, row), id('column', columns, column)];
  return r && c ? { row: r, column: c } : null;
}

// ── Parse Context ───────────────────────────────────────────

let nextId = 1;
function genId(): string {
  return `parsed_${nextId++}`;
}

interface ParsedShape {
  id: string;
  type: string;
  /** What connections and links call it. */
  label: string;
  /** …and how its label says that. */
  name: FormattedText;
  diagramId: string;
  icon?: string;
  stencil?: StencilId;
  /** As written: an address, or a diagram's title in quotes (and a shape's). */
  link?: string;
  /** Lines under its name, as they're written: a list. */
  details?: string[];
  /** A table's, titles first. */
  rows?: string[][];
  /** Which side its columns' words are on. */
  aligned?: MarkdownTable['aligned'];
  /** …and which shapes are in its cells. */
  inCells?: WrittenInCell[];
  /** …and how it looks. */
  looks?: WrittenLook[];
}

/** A table's rows, columns and words; one with nothing under it has its name for titles. */
function tableGrid({ label, rows, aligned }: ParsedShape) {
  const titles = label.split(' · ');
  return gridFrom(rows ?? [titles, titles.map(() => '')], aligned, genId);
}

/** Shapes kept as written; anything else (but a table, or text) becomes a (rounded) rectangle. */
const KEPT_SHAPES = new Set(['ellipse', 'diamond', 'triangle', 'cylinder', 'queue']);

interface ParsedPortal {
  id: string;
  label: string;
  /** …with its formats. */
  name: FormattedText;
  targetDiagramTitle: string | null;
  githubLink: GitHubLink | null;
  diagramId: string;
  link?: string;
}

interface WrittenConnection {
  fromLabel: string;
  toLabel: string;
  /** What it says, as it's written. */
  label: string | null;
  /** How many arrowheads: a line (`---`), an arrow (`-->`) or one both ways (`<-->`). */
  heads: 0 | 1 | 2;
  /** The table's row (or column) it's at. */
  fromRow?: string;
  toRow?: string;
}

interface ParsedConnection extends WrittenConnection {
  diagramId: string;
  link?: string;
}

interface ParsedDiagram {
  id: string;
  title: string;
  parentId: string | null;
  level: number;
}

class ParseContext {
  rootTitle = 'Untitled';
  /** The nested sections, in order. Several can have the same title (on different levels). */
  diagrams: ParsedDiagram[] = [];
  shapes: ParsedShape[] = [];
  portals: ParsedPortal[] = [];
  connections: ParsedConnection[] = [];

  /** The element or connection last added: a `- link:` line under it is its link. */
  last: ParsedShape | ParsedPortal | ParsedConnection | null = null;

  /** Ids of a diagram's shapes by their names (once all of them are read). */
  private idsByName = new Map<string, Map<string, string>>();

  private currentDiagramId: string;
  private rootDiagramId: string;
  private lastPortalId: string | null = null;
  private diagramStack: Array<{ id: string; level: number }> = [];

  constructor(
    private readonly outside?: (to: { title: string; shape?: string }) => string | null,
  ) {
    this.rootDiagramId = genId();
    this.currentDiagramId = this.rootDiagramId;
  }

  pushDiagram(title: string, level: number): void {
    // Pop stack back to parent level
    while (this.diagramStack.length > 0) {
      const top = this.diagramStack[this.diagramStack.length - 1];
      if (top.level >= level) {
        this.diagramStack.pop();
      } else {
        break;
      }
    }

    const parentId =
      this.diagramStack.length > 0
        ? this.diagramStack[this.diagramStack.length - 1].id
        : this.rootDiagramId;

    const id = genId();
    this.diagrams.push({ id, title, parentId, level });
    this.diagramStack.push({ id, level });
    this.currentDiagramId = id;
  }

  addShape(
    type: string,
    name: FormattedText,
    icon?: string,
    pattern?: string,
  ): void {
    // Only a pattern there is, on a box
    const stencil = type === 'rectangle' && isStencilId(pattern) ? pattern : undefined;
    const called = nameIn({ type, stencil } as MavisElement, name.text) ?? name.text;
    const shape: ParsedShape = {
      id: genId(),
      type,
      label: readName(called),
      name,
      diagramId: this.currentDiagramId,
      ...(icon ? { icon } : {}),
      ...(stencil ? { stencil } : {}),
    };
    this.shapes.push(shape);
    this.last = shape;
    this.lastPortalId = null;
  }

  /** The rows of the table just named; else of one named by its titles. */
  addRows({ rows, aligned }: MarkdownTable): void {
    const last = this.last;
    if (!last || !('type' in last) || last.type !== 'table' || last.rows) {
      const titles = rows[0].map((w) => markdownWords(w).text.trim()).filter(Boolean);
      this.addShape('table', { text: titles.join(' · ') || 'Table' });
    }
    Object.assign(this.last as ParsedShape, { rows, aligned });
  }

  putInCell(written: WrittenInCell): void {
    const last = this.last;
    if (last && 'type' in last && last.type === 'table') (last.inCells ??= []).push(written);
  }

  addLook(written: WrittenLook): void {
    const last = this.last;
    if (last && 'type' in last && last.type === 'table') (last.looks ??= []).push(written);
  }

  addPortal(written: string, targetTitle: string | null): void {
    const id = genId();
    const label = readName(written);
    const name = readLabel(written);
    const portal: ParsedPortal = {
      id,
      label,
      name: name.text.trim() ? name : { text: label },
      targetDiagramTitle: targetTitle,
      githubLink: null,
      diagramId: this.currentDiagramId,
    };
    this.portals.push(portal);
    this.last = portal;
    this.lastPortalId = id;
  }

  setLastPortalGitHub(link: GitHubLink): void {
    if (!this.lastPortalId) return;
    const portal = this.portals.find((p) => p.id === this.lastPortalId);
    if (portal) portal.githubLink = link;
  }

  addConnection(written: WrittenConnection): void {
    const connection = { ...written, diagramId: this.currentDiagramId };
    this.connections.push(connection);
    this.last = connection;
  }

  /** A link as an element keeps it; nothing for what isn't an address or a diagram here. */
  private linkOf(written: string | undefined): { link?: string } {
    if (!written) return {};
    const to = readWrittenLink(written);
    if (!to) {
      const url = webAddress(written);
      return url ? { link: url } : {};
    }
    // (Of several diagrams of the same title, the one with that shape on it)
    const called = [
      ...this.diagrams.filter((d) => d.title === to.title).map((d) => d.id),
      ...(to.title === this.rootTitle ? [this.rootDiagramId] : []),
    ];
    for (const id of to.shape === undefined ? [] : called) {
      const shape = this.idsByName.get(id)?.get(to.shape!);
      if (shape) return { link: diagramLink(id, shape) };
    }
    const link = called.length > 0 ? diagramLink(called[0]) : this.outside?.(to);
    return link ? { link } : {};
  }

  toScene(): WrittenScene {
    const now = Date.now();
    const baseProps = {
      angle: 0,
      opacity: 100,
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
      fillStyle: 'none' as const,
      strokeWidth: 2,
      strokeStyle: 'solid' as const,
      roughness: 1,
      seed: Math.floor(Math.random() * 100000),
      renderMode: 'sketchy' as const,
      layerId: 'default',
      groupIds: [] as string[],
      isLocked: false,
      isDeleted: false,
      boundElements: [] as { id: string; type: string }[],
      version: 1,
      updatedAt: now,
    };

    // Who's called what, level by level: the same name on two levels is two
    // shapes, and a connection joins the ones on its own level
    const labelToId = this.idsByName;
    for (const { diagramId, label, id } of [...this.shapes, ...this.portals]) {
      const here = labelToId.get(diagramId) ?? new Map<string, string>();
      here.set(label, id);
      labelToId.set(diagramId, here);
    }

    const elements: MavisElement[] = [];
    const allDiagrams: Diagram[] = [];

    // Root diagram
    allDiagrams.push({
      id: this.rootDiagramId,
      projectId: 'project_1',
      parentDiagramId: null,
      parentPortalId: null,
      title: this.rootTitle,
      viewBackgroundColor: '#ffffff',
      gridEnabled: true,
      gridSize: 20,
      renderMode: 'sketchy',
      layers: [{ id: 'default', name: 'Default', isVisible: true, isLocked: false, opacity: 100, order: 0 }],
      createdBy: 'system',
      createdAt: now,
      updatedAt: now,
    });

    // Nested diagrams
    for (const d of this.diagrams) {
      allDiagrams.push({
        id: d.id,
        projectId: 'project_1',
        parentDiagramId: d.parentId,
        parentPortalId: null,
        title: d.title,
        viewBackgroundColor: '#ffffff',
        gridEnabled: true,
        gridSize: 20,
        renderMode: 'sketchy',
        layers: [{ id: 'default', name: 'Default', isVisible: true, isLocked: false, opacity: 100, order: 0 }],
        createdBy: 'system',
        createdAt: now,
        updatedAt: now,
      });
    }

    // Tables stand apart, beneath the grid, so that what's in a cell of one
    // is what's said to be
    const tablesNamed = new Set(this.shapes.filter((s) => s.type === 'table').map((s) => s.id));
    const inCells = new Set<string>();
    const cellsOf = (s: ParsedShape) =>
      (s.inCells ?? []).map((written) => ({
        written,
        // (A shape is in one cell, and a table isn't in another's)
        ids: written.names.flatMap((name) => {
          const id = labelToId.get(s.diagramId)?.get(name);
          if (!id || inCells.has(id) || tablesNamed.has(id)) return [];
          inCells.add(id);
          return [id];
        }),
      }));
    const held = new Map(this.shapes.map((s) => [s.id, cellsOf(s)] as const));
    const looksSaid = new Map<string, TableLooks>();
    /** Where what's in a cell goes. */
    const placed = new Map<string, { x: number; y: number }>();
    // (On top of the table: after it)
    const shapes = [...this.shapes].sort(
      (a, b) => Number(inCells.has(a.id)) - Number(inCells.has(b.id)),
    );
    let tableY = 100 + Math.ceil((this.shapes.length + this.portals.length) / 4) * 150 + 100;

    // Layout shapes in a grid
    let col = 0;
    let row = 0;
    const GRID_X = 250;
    const GRID_Y = 150;
    const WIDTH = 180;
    const TALLEST = 110;
    const next = () => {
      const at = { x: 100 + col * GRID_X, y: 100 + row * GRID_Y };
      col++;
      if (col >= 4) {
        col = 0;
        row++;
      }
      return at;
    };

    // Create shape elements
    for (const s of shapes) {
      const { x, y } = placed.get(s.id) ?? (s.type === 'table' ? { x: 100, y: tableY } : next());

      if (s.type === 'table') {
        let table: TableElement = {
          ...baseProps,
          ...tableGrid(s),
          id: s.id,
          type: 'table',
          diagramId: s.diagramId,
          x,
          y,
          strokeColor: TABLE.stroke,
          backgroundColor: TABLE.background,
          fillStyle: 'solid',
          strokeWidth: 1,
          fontSize: TABLE.fontSize,
          fontFamily: 'sans-serif',
          boundElements: [],
          ...this.linkOf(s.link),
        };
        if (s.looks) {
          const { looks } = looksOn(table, s.looks);
          looksSaid.set(s.id, looks);
          table = withLooks(table, looks);
        }
        // Room in its cells for what's in them, one beneath the other
        const cells = held.get(s.id)!.flatMap(({ written, ids }) => {
          const cell = cellNamed(table, written);
          return cell && ids.length > 0 ? [{ cell, ids }] : [];
        });
        for (const { cell, ids } of cells) {
          table = withCellSize(table, cell, {
            width: WIDTH + 2 * CELL_ROOM,
            height: ids.length * (TALLEST + CELL_ROOM) + CELL_ROOM,
          });
        }
        for (const { cell, ids } of cells) {
          const at = cellBox(table, cell)!;
          ids.forEach((id, i) =>
            placed.set(id, {
              x: x + at.x + CELL_ROOM,
              y: y + at.y + CELL_ROOM + i * (TALLEST + CELL_ROOM),
            }),
          );
        }
        elements.push(table);
        tableY += table.height + 100;
        continue;
      }

      if (s.type === 'text') {
        const words: TextElement = {
          ...baseProps,
          id: s.id,
          type: 'text',
          diagramId: s.diagramId,
          x,
          y,
          width: WIDTH,
          height: 20,
          ...labelWith(s.name, readDetails(s.details ?? [])),
          fontSize: 16,
          fontFamily: 'sans-serif',
          textAlign: 'left',
          verticalAlign: 'top',
          containerId: null,
          lineHeight: 1.25,
          ...this.linkOf(s.link),
        };
        elements.push(words);
        continue;
      }

      const kept = KEPT_SHAPES.has(s.type);
      const el = {
        ...baseProps,
        id: s.id,
        type: kept ? s.type : 'rectangle',
        diagramId: s.diagramId,
        x,
        y,
        width: WIDTH,
        height: s.type === 'cylinder' ? TALLEST : 80,
        ...(kept ? {} : { roundness: BOX_CORNER }),
        ...(s.icon ? { icon: s.icon } : {}),
        ...(s.stencil ? { stencil: s.stencil } : {}),
        ...this.linkOf(s.link),
      } as RectangleElement;
      elements.push(el);

      // Create bound text
      const textId = genId();
      const text: TextElement = {
        ...baseProps,
        id: textId,
        type: 'text',
        diagramId: s.diagramId,
        x: x + 10,
        y: y + 20,
        width: 160,
        height: 40,
        ...labelWith(s.name, readDetails(s.details ?? [])),
        fontSize: 16,
        fontFamily: 'sans-serif',
        textAlign: 'center',
        verticalAlign: 'middle',
        containerId: s.id,
        lineHeight: 1.25,
      };
      elements.push(text);

      // Update shape's boundElements
      el.boundElements = [{ id: textId, type: 'text' }];
    }

    // Create portals. Each opens the section of its own level's that's called
    // that (two of the same title: one each), else any that is
    const opened = new Set<string>();
    const sectionFor = (portal: ParsedPortal): string => {
      const titled = this.diagrams.filter((d) => d.title === portal.targetDiagramTitle);
      const under = titled.filter((d) => d.parentId === portal.diagramId);
      const section =
        under.find((d) => !opened.has(d.id)) ??
        under[0] ??
        titled.find((d) => !opened.has(d.id)) ??
        titled[0];
      if (section) opened.add(section.id);
      return section?.id ?? '';
    };
    for (const p of this.portals) {
      const { x, y } = placed.get(p.id) ?? next();

      const portal: PortalElement = {
        ...baseProps,
        id: p.id,
        type: 'portal',
        diagramId: p.diagramId,
        x,
        y,
        width: 180,
        height: 80,
        targetDiagramId: sectionFor(p),
        label: p.label,
        thumbnailDataUrl: null,
        portalStyle: 'card',
        githubLink: p.githubLink,
        ...this.linkOf(p.link),
      };
      elements.push({ ...portal, ...nameRead(portal, p.name) } as PortalElement);
    }

    /** The row of a table that an end is at, when there's one of that name. */
    const rowAt = (id: string, name: string | undefined): Pick<ConnectorBinding, 'track'> => {
      const table = name ? elements.find((el) => el.id === id) : undefined;
      const track = table && isTable(table) && trackNamed(table, name!);
      return track ? { track } : {};
    };

    // Create connections (arrows)
    for (const c of this.connections) {
      // Written under another level than the one they're both on: there
      const joins = (names: Map<string, string> | undefined) =>
        !!names?.has(c.fromLabel) && names.has(c.toLabel);
      const diagramId = joins(labelToId.get(c.diagramId))
        ? c.diagramId
        : [...labelToId].find(([, names]) => joins(names))?.[0];
      if (diagramId === undefined) continue;
      const fromId = labelToId.get(diagramId)!.get(c.fromLabel)!;
      const toId = labelToId.get(diagramId)!.get(c.toLabel)!;

      const arrowId = genId();
      const arrow: LinearElement = {
        ...baseProps,
        id: arrowId,
        type: c.heads === 0 ? 'line' : 'arrow',
        diagramId,
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        points: [
          [0, 0],
          [100, 0],
        ],
        startBinding: { elementId: fromId, gap: 5, ...rowAt(fromId, c.fromRow) },
        endBinding: { elementId: toId, gap: 5, ...rowAt(toId, c.toRow) },
        routingMode: 'straight',
        startArrowhead: c.heads === 2 ? 'arrow' : 'none',
        endArrowhead: c.heads === 0 ? 'none' : 'arrow',
        ...this.linkOf(c.link),
      };
      elements.push(arrow);

      // Add arrow label if present
      if (c.label) {
        const textId = genId();
        const text: TextElement = {
          ...baseProps,
          id: textId,
          type: 'text',
          diagramId,
          x: 0,
          y: 0,
          width: 100,
          height: 20,
          ...readLabel(c.label),
          fontSize: 14,
          fontFamily: 'sans-serif',
          textAlign: 'center',
          verticalAlign: 'middle',
          containerId: arrowId,
          lineHeight: 1.25,
        };
        elements.push(text);
        arrow.boundElements = [{ id: textId, type: 'text' }];
      }

      // Update bound elements on source and target
      const fromEl = elements.find((e) => e.id === fromId);
      const toEl = elements.find((e) => e.id === toId);
      if (fromEl) fromEl.boundElements.push({ id: arrowId, type: 'arrow' });
      if (toEl) toEl.boundElements.push({ id: arrowId, type: 'arrow' });
    }

    // Each nested diagram belongs to the portal that opens into it
    for (const d of allDiagrams) {
      if (!d.parentDiagramId) continue;
      const portal = elements.find(
        (el) => el.type === 'portal' && (el as PortalElement).targetDiagramId === d.id,
      );
      if (portal) d.parentPortalId = portal.id;
    }

    return {
      diagrams: allDiagrams,
      elements,
      rootDiagramId: this.rootDiagramId,
      ...(looksSaid.size > 0 ? { looks: looksSaid } : {}),
    };
  }
}
