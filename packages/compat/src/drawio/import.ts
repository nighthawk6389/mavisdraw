import type {
  FontFamily,
  ConnectorBinding,
  MavisElement,
  Diagram,
  RectangleElement,
  EllipseElement,
  DiamondElement,
  TriangleElement,
  FrameElement,
  LinearElement,
  TextElement,
  RenderMode,
  PortalElement,
  TrackBinding,
} from '@mavisdraw/types';
import {
  diagramLink,
  fromCorner,
  nameChange,
  nameRead,
  pointAlongPolyline,
  trimmed,
  webLink,
  type Named,
} from '@mavisdraw/math';
import { readLabelHtml } from '../html';
import type { DrawioFile, DrawioDiagram, DrawioCell, DrawioGeometry } from './types';
import {
  parseDrawioStyle,
  inferElementType,
  inferRoutingMode,
  mapArrowhead,
  mapColors,
  mapStrokeWidth,
  mapOpacity,
  mapStrokeStyle,
  mapRoundness,
} from './mapping';
import { htmlTableIn, pinToRow } from './htmlTables';
import { patternOf, quarterTurned } from './pattern';
import {
  drawioTableLook,
  drawioTables,
  partCells,
  readDrawioTable,
  spotOnTable,
  tableOfLines,
  type DrawioTable,
  type ReadCell,
} from './tables';

/** The size draw.io writes a shape's words in, and an edge's, when they don't say. */
const FONT_SIZE = { shape: 12, edge: 11 };

let idCounter = 0;
function generateId(): string {
  return `dio-${Date.now()}-${++idCounter}`;
}

/**
 * Parse draw.io XML and convert to MavisDraw elements.
 * Uses browser DOMParser (no external XML library needed).
 * A file that may be compressed goes through `inflateDrawio` first.
 * Multi-page: each <diagram> element → separate MavisDraw Diagram.
 */
export function importFromDrawio(xmlString: string): {
  diagrams: Diagram[];
  elements: MavisElement[];
} {
  idCounter = 0;

  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'text/xml');

  const errorNode = doc.querySelector('parsererror');
  if (errorNode) {
    throw new Error('Invalid draw.io XML: parse error');
  }

  const drawioFile = parseDrawioXml(doc);
  return convertDrawioFile(drawioFile);
}

function parseDrawioXml(doc: Document): DrawioFile {
  const pages = Array.from(doc.querySelectorAll('diagram'));
  const diagrams: DrawioDiagram[] = [];

  // Without a <diagram>, the model on its own: what draw.io's clipboard holds
  for (const diagNode of pages.length > 0 ? pages : [doc]) {
    const page = diagNode instanceof Element ? diagNode : null;
    const name = page?.getAttribute('name') || 'Untitled';
    const id = page?.getAttribute('id') || generateId();

    // Find mxGraphModel — could be direct child or nested
    const graphModel = diagNode.querySelector('mxGraphModel');
    if (!graphModel) continue;

    const background = graphModel.getAttribute('background') || undefined;
    const gridSize = parseInt(graphModel.getAttribute('gridSize') || '10', 10);

    const cells: DrawioCell[] = [];
    // A cell in an <object> or <UserObject> (custom data, a link) has its id,
    // label and link on that. All in the file's order, which is what's on top
    for (const cellNode of graphModel.querySelectorAll('mxCell')) {
      const cell = parseMxCell(cellNode);
      cells.push(cell);
      const holder = cellNode.parentElement;
      if (holder?.tagName !== 'object' && holder?.tagName !== 'UserObject') continue;
      cell.id = holder.getAttribute('id') || cell.id;
      cell.value = holder.getAttribute('label') || cell.value;
      const link = holder.getAttribute('link');
      if (link) cell.link = link;
      if (holder.getAttribute('mavisdraw') === 'link') cell.linkOnly = true;
    }

    diagrams.push({ name, id, cells, gridSize, background: background || undefined });
  }

  return { diagrams };
}

function parseMxCell(cellNode: Element): DrawioCell {
  const id = cellNode.getAttribute('id') || '';
  const value = cellNode.getAttribute('value') || '';
  const style = cellNode.getAttribute('style') || '';
  const vertex = cellNode.getAttribute('vertex') === '1';
  const edge = cellNode.getAttribute('edge') === '1';
  const source = cellNode.getAttribute('source') || undefined;
  const target = cellNode.getAttribute('target') || undefined;
  const parent = cellNode.getAttribute('parent') || '1';

  let geometry: DrawioGeometry | undefined;
  const geoNode = cellNode.querySelector('mxGeometry');
  if (geoNode) {
    const points: { x: number; y: number }[] = [];
    const arrayNode = geoNode.querySelector('Array');
    if (arrayNode) {
      const pointNodes = arrayNode.querySelectorAll('mxPoint');
      for (const pt of pointNodes) {
        points.push({
          x: parseFloat(pt.getAttribute('x') || '0'),
          y: parseFloat(pt.getAttribute('y') || '0'),
        });
      }
    }

    // The loose ends of an edge, a label's offset: points of the geometry itself
    const named = (as: string) => {
      const pt = Array.from(geoNode.children).find(
        (c) => c.tagName === 'mxPoint' && c.getAttribute('as') === as,
      );
      return pt
        ? {
            x: parseFloat(pt.getAttribute('x') || '0'),
            y: parseFloat(pt.getAttribute('y') || '0'),
          }
        : undefined;
    };

    geometry = {
      x: parseFloat(geoNode.getAttribute('x') || '0'),
      y: parseFloat(geoNode.getAttribute('y') || '0'),
      width: parseFloat(geoNode.getAttribute('width') || '100'),
      height: parseFloat(geoNode.getAttribute('height') || '60'),
      relative: geoNode.getAttribute('relative') === '1',
      points: points.length > 0 ? points : undefined,
      sourcePoint: named('sourcePoint'),
      targetPoint: named('targetPoint'),
      offset: named('offset'),
    };
    const own = Array.from(geoNode.children).find(
      (c) => c.tagName === 'mxRectangle' && c.getAttribute('as') === 'alternateBounds',
    );
    const [width, height] = ['width', 'height'].map((k) => parseFloat(own?.getAttribute(k) ?? ''));
    if (width > 0 && height > 0) geometry.own = { width, height };
  }

  return { id, value, style, vertex, edge, source, target, parent, geometry };
}

/**
 * The page a draw.io link opens, and the cell it picks there: its page links,
 * and the actions of its custom links (open a page; select, highlight or
 * scroll to a cell). `page` is null for a cell on the link's own page.
 */
function pageLink(value: string | undefined): { page: string | null; cell?: string } | null {
  if (!value) return null;
  const pageIn = (link: unknown) =>
    typeof link === 'string' ? /^data:page\/id,(.+)$/.exec(link)?.[1] : undefined;
  const page = pageIn(value);
  if (page !== undefined) return { page };
  if (!value.startsWith(ACTIONS) || value.length > 10_000) return null;
  try {
    const { actions } = JSON.parse(value.slice(ACTIONS.length)) as { actions?: unknown };
    let opens: string | null = null;
    let cell: string | undefined;
    for (const action of Array.isArray(actions) ? (actions as unknown[]) : []) {
      if (!action || typeof action !== 'object') continue;
      const does = action as Record<string, { cells?: unknown } | string | undefined>;
      opens ??= pageIn(does.open) ?? null;
      for (const key of ['select', 'highlight', 'scroll']) {
        const on = does[key];
        const cells = on && typeof on === 'object' ? on.cells : undefined;
        if (Array.isArray(cells) && typeof cells[0] === 'string') cell ??= cells[0];
      }
    }
    return opens !== null || cell !== undefined
      ? { page: opens, ...(cell === undefined ? {} : { cell }) }
      : null;
  } catch {
    return null;
  }
}
const ACTIONS = 'data:action/json,';

function convertDrawioFile(file: DrawioFile): {
  diagrams: Diagram[];
  elements: MavisElement[];
} {
  const allDiagrams: Diagram[] = [];
  const allElements: MavisElement[] = [];

  // Every page first: a link can open a page that comes later in the file
  const pages = new Map<string, Diagram>();
  for (let i = 0; i < file.diagrams.length; i++) {
    const dioDiag = file.diagrams[i];
    const diagramId = generateId();

    const diagram: Diagram = {
      id: diagramId,
      projectId: 'imported',
      parentDiagramId: i === 0 ? null : allDiagrams[0]?.id || null,
      parentPortalId: null,
      title: dioDiag.name,
      viewBackgroundColor: dioDiag.background || '#ffffff',
      gridEnabled: true,
      gridSize: dioDiag.gridSize || 10,
      renderMode: 'clean' as RenderMode,
      layers: [
        { id: 'default', name: 'Layer 1', isVisible: true, isLocked: false, opacity: 100, order: 0 },
      ],
      createdBy: 'import',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    allDiagrams.push(diagram);
    if (!pages.has(dioDiag.id)) pages.set(dioDiag.id, diagram);
  }

  // And every cell: a link can go to one on another page
  const cellIds = file.diagrams.map((page) => {
    const ids = new Map<string, string>();
    for (const cell of page.cells) {
      if (cell.id === '0' || cell.id === '1') continue; // Skip root cells
      ids.set(cell.id, generateId());
    }
    return ids;
  });
  /** A cell's link as an element keeps it: an address, a page, or a shape on one. */
  const linkOf = (value: string | undefined, here: number): string | null => {
    const to = pageLink(value);
    if (!to) return webLink(value);
    const page = to.page === null ? allDiagrams[here] : pages.get(to.page);
    if (!page) return null;
    return diagramLink(page.id, to.cell && cellIds[allDiagrams.indexOf(page)].get(to.cell));
  };

  for (let i = 0; i < file.diagrams.length; i++) {
    const dioDiag = file.diagrams[i];
    const diagramId = allDiagrams[i].id;
    const idMap = cellIds[i];

    placeOnPage(dioDiag.cells);
    const { labels, extra } = edgeLabels(dioDiag.cells);
    const byId = new Map(dioDiag.cells.map((c) => [c.id, c]));
    const asLabel = new Set(
      [...labels.values(), ...extra].map((l) => l.cell.id),
    );
    // A table is one thing here: its rows and cells are in it, and what's
    // joined to one of them is joined to it
    const tables = drawioTables(dioDiag.cells);
    const tableOfPart = new Map<string, DrawioTable>();
    const tracks = new Map<string, { row: string; column?: string }>();
    for (const found of tables.values()) {
      const { table, rows } = found;
      for (const [id, at] of partCells(found)) tracks.set(id, at);
      for (const part of rows.flatMap(({ row, cells }) => [row, ...cells])) {
        tableOfPart.set(part.id, found);
        idMap.set(part.id, idMap.get(table.id)!);
      }
    }
    // One written in a box's label is one of ours too
    const written = new Map(
      dioDiag.cells.flatMap((cell) => {
        const table = isContainer(cell) ? null : htmlTableIn(cell, readTableCell);
        return table ? [[cell.id, table] as const] : [];
      }),
    );
    const joined = new Set(dioDiag.cells.flatMap((c) => (c.edge ? [c.source, c.target] : [])));

    // Convert cells to elements
    for (const cell of dioDiag.cells) {
      if (cell.id === '0' || cell.id === '1') continue;
      // (A label of an edge is made with its edge)
      if (!cell.edge && asLabel.has(cell.id)) continue;
      if (tableOfPart.has(cell.id)) continue;
      const newId = idMap.get(cell.id)!;

      const grid = tables.get(cell.id);
      const drawn = grid && convertCell(cell, newId, diagramId, idMap, byId);
      if (grid && drawn) {
        const { roundness: _roundness, ...rest } = drawn as RectangleElement;
        const table = readDrawioTable(grid, { ...rest, ...drawioTableLook(grid) }, readTableCell);
        const link = linkOf(cell.link, i);
        allElements.push(link ? { ...table, link } : table);
        continue;
      }

      // A shape that opens another page: a nested diagram (MavisDraw writes
      // nested systems this way, and draw.io users link pages with it)
      const linked = cell.vertex ? /^data:page\/id,(.+)$/.exec(cell.link ?? '')?.[1] : undefined;
      const page = linked !== undefined ? pages.get(linked) : undefined;
      const target = cell.linkOnly ? undefined : page;
      if (target && target.id !== diagramId) {
        const shape = convertCell(cell, newId, diagramId, idMap, byId);
        if (!shape) continue;
        const { roundness: _roundness, ...rest } = shape as RectangleElement;
        const portal: PortalElement = {
          ...rest,
          type: 'portal',
          label: target.title,
          targetDiagramId: target.id,
          thumbnailDataUrl: null,
          portalStyle: 'card',
          githubLink: null,
        };
        allElements.push(calledAs(portal, cell));
        // It's nested in the page whose shape opens it (the first one, if several do)
        if (target.parentPortalId === null) {
          target.parentDiagramId = diagramId;
          target.parentPortalId = newId;
        }
        continue;
      }

      const inLabel = written.get(cell.id);
      // (One of draw.io's texts is a box here: a table has lines of its own)
      const asBox = { ...cell, style: cell.style.replace(/^text;/, '') };
      const box = inLabel && convertCell(asBox, newId, diagramId, idMap, byId);
      if (inLabel && box) {
        const { roundness: _roundness, ...rest } = box as RectangleElement;
        const table = tableOfLines(inLabel, { ...rest, ...inLabel.look });
        const link = linkOf(cell.link, i);
        allElements.push(link ? { ...table, link } : table);
        continue;
      }

      // A group is drawn as nothing itself
      if (!cell.value && parseDrawioStyle(cell.style).get('_shape') === 'group') continue;

      const element = convertCell(cell, newId, diagramId, idMap, byId);
      if (element) {
        if (cell.edge) {
          const connector = element as LinearElement;
          pinToTables(connector, cell, tableOfPart, tracks, byId);
          const [from, to] = [written.get(cell.source ?? ''), written.get(cell.target ?? '')];
          if (from) pinToRow(connector, 'startBinding', from);
          if (to) pinToRow(connector, 'endBinding', to);
        }
        const link = linkOf(cell.link, i);
        if (link) element.link = link;
        // A container is a frame, unless connectors run to it (they can't to a frame)
        if (isContainer(cell) && !joined.has(cell.id)) {
          const { roundness: _roundness, ...rest } = element as RectangleElement;
          const frame: FrameElement = { ...rest, type: 'frame', name: 'Frame' };
          allElements.push(calledAs(frame, cell));
          continue;
        }
        allElements.push(element);

        const label = cell.edge ? labels.get(cell.id) : undefined;
        if (label) {
          const connector = element as LinearElement;
          if (label.at !== undefined) connector.labelPosition = label.at;
          const [x, y] = pointAlongPolyline(connector.points, label.at ?? 0.5);
          const text = edgeLabelText(label.cell, diagramId, generateId(), {
            x: connector.x + x,
            y: connector.y + y,
          });
          allElements.push({ ...text, containerId: newId });
          connector.boundElements.push({ id: text.id, type: 'text' });
        }

        // If vertex has text value, create a bound text element
        if (cell.vertex && cell.value && element.type !== 'text') {
          const textId = generateId();
          const textEl: TextElement = {
            id: textId,
            type: 'text',
            diagramId,
            x: element.x,
            y: element.y,
            width: element.width,
            height: element.height,
            angle: element.angle,
            opacity: 100,
            strokeColor: '#000000',
            ...labelLook(parseDrawioStyle(cell.style)),
            backgroundColor: 'transparent',
            fillStyle: 'none',
            strokeWidth: 1,
            strokeStyle: 'solid',
            roughness: 0,
            seed: Math.floor(Math.random() * 2147483647),
            renderMode: 'clean',
            layerId: 'default',
            groupIds: [],
            isLocked: false,
            isDeleted: false,
            boundElements: [],
            version: 1,
            updatedAt: Date.now(),
            ...cellLabel(cell),
            ...labelPlace(cell),
            containerId: newId,
            lineHeight: 1.25,
          };
          allElements.push(textEl);

          // Add bound reference to parent
          element.boundElements.push({ id: textId, type: 'text' });
        }
      }
    }

    // A connector has one label here: an edge's others stand beside it
    for (const { cell, at } of extra) {
      allElements.push(edgeLabelText(cell, diagramId, generateId(), at));
    }
  }

  return { diagrams: allDiagrams, elements: allElements };
}

type XY = { x: number; y: number };

/**
 * The words on a page's edges. draw.io keeps them on the edge itself, or (once
 * more are added, or one is moved) in label cells whose parent is the edge,
 * placed along it: -1 its start, 1 its end, and a distance off the line.
 * Each edge gets one label, its own or the one nearest its middle; `extra`
 * are the rest ("1" and "0..*" at the ends), with where they are on the page.
 */
function edgeLabels(cells: DrawioCell[]): {
  labels: Map<string, { cell: DrawioCell; at?: number }>;
  extra: { cell: DrawioCell; at: XY }[];
} {
  const byId = new Map(cells.map((c) => [c.id, c]));
  const onEdge = new Map<string, DrawioCell[]>();
  for (const cell of cells) {
    const edge = byId.get(cell.parent);
    if (!cell.vertex || !edge?.edge || !cell.geometry?.relative) continue;
    const kind = parseDrawioStyle(cell.style).get('_shape');
    if ((kind === 'edgeLabel' || kind === 'text') && says(cell)) {
      onEdge.set(edge.id, [...(onEdge.get(edge.id) ?? []), cell]);
    } else {
      // Something else set on an edge (an icon): where it is on the page
      const geo = cell.geometry;
      const at = pointOnEdge(edge, geo, byId);
      cell.geometry = {
        ...geo,
        x: at.x - geo.width / 2,
        y: at.y - geo.height / 2,
        relative: false,
      };
    }
  }

  const labels = new Map<string, { cell: DrawioCell; at?: number }>();
  const extra: { cell: DrawioCell; at: XY }[] = [];
  const along = (cell: DrawioCell) => Math.min(1, Math.max(-1, cell.geometry?.x || 0));
  for (const edge of cells) {
    if (!edge.edge) continue;
    const all = [...(says(edge) ? [edge] : []), ...(onEdge.get(edge.id) ?? [])];
    if (all.length === 0) continue;
    const main = says(edge)
      ? edge
      : all.reduce((best, c) => (Math.abs(along(c)) < Math.abs(along(best)) ? c : best));
    // Near enough the middle: there, wherever the route puts that
    const near = Math.abs(along(main)) < 0.1;
    labels.set(edge.id, {
      cell: main,
      ...(near ? {} : { at: Math.min(0.9, Math.max(0.1, (along(main) + 1) / 2)) }),
    });
    for (const cell of all) {
      if (cell !== main) extra.push({ cell, at: pointOnEdge(edge, cell.geometry!, byId) });
    }
  }
  return { labels, extra };
}

const says = (cell: DrawioCell) => readLabelHtml(cell.value).text.trim() !== '';

/** Where an edge runs on the page: from side to side of its shapes, by its bends. */
function edgePath(edge: DrawioCell, byId: Map<string, DrawioCell>): XY[] {
  const geo = edge.geometry;
  const bends = geo?.points ?? [];
  const boxOf = (id: string | undefined) => {
    const cell = byId.get(id ?? '');
    return cell?.vertex && cell.geometry && !cell.geometry.relative ? cell.geometry : undefined;
  };
  const middle = (g: DrawioGeometry) => ({ x: g.x + g.width / 2, y: g.y + g.height / 2 });
  const from = boxOf(edge.source);
  const to = boxOf(edge.target);
  const style = parseDrawioStyle(edge.style);
  const pinned = (g: DrawioGeometry, end: 'exit' | 'entry') => {
    const { anchor } = pinOf(style, end);
    return anchor && { x: g.x + g.width * anchor[0], y: g.y + g.height * anchor[1] };
  };
  const startPin = from && pinned(from, 'exit');
  const endPin = to && pinned(to, 'entry');
  const start =
    startPin ?? (from ? middle(from) : (geo?.sourcePoint ?? bends[0] ?? { x: 0, y: 0 }));
  const end =
    endPin ??
    (to
      ? middle(to)
      : (geo?.targetPoint ?? bends[bends.length - 1] ?? { x: start.x + 100, y: start.y }));
  const side = (box: DrawioGeometry | undefined, at: XY, next: XY): XY => {
    if (!box) return at;
    const dx = next.x - at.x;
    const dy = next.y - at.y;
    const t = Math.min(
      dx === 0 ? Infinity : box.width / 2 / Math.abs(dx),
      dy === 0 ? Infinity : box.height / 2 / Math.abs(dy),
    );
    return t < 1 ? { x: at.x + dx * t, y: at.y + dy * t } : at;
  };
  return [
    startPin ?? side(from, start, bends[0] ?? end),
    ...bends,
    endPin ?? side(to, end, bends[bends.length - 1] ?? start),
  ];
}

/** Where something placed along an edge (-1 to 1, and off it) is on the page. */
function pointOnEdge(edge: DrawioCell, geo: DrawioGeometry, byId: Map<string, DrawioCell>): XY {
  const path = edgePath(edge, byId).map((p): [number, number] => [p.x, p.y]);
  const t = (Math.min(1, Math.max(-1, geo.x || 0)) + 1) / 2;
  const [x, y] = pointAlongPolyline(path, t);
  // (Its y is a distance from the line, to one side of the way it runs)
  const [bx, by] = pointAlongPolyline(path, Math.max(0, t - 0.01));
  const [ax, ay] = pointAlongPolyline(path, Math.min(1, t + 0.01));
  const length = Math.hypot(ax - bx, ay - by) || 1;
  const off = geo.y || 0;
  return {
    x: x + ((ay - by) / length) * off + (geo.offset?.x ?? 0),
    y: y - ((ax - bx) / length) * off + (geo.offset?.y ?? 0),
  };
}

/** The words of an edge's label as text, its middle at `at`. */
function edgeLabelText(cell: DrawioCell, diagramId: string, id: string, at: XY): TextElement {
  const style = parseDrawioStyle(cell.style);
  const label = cellLabel(cell);
  const { fontSize } = labelLook(style, FONT_SIZE.edge);
  const lines = label.text.split('\n');
  const width = Math.max(20, ...lines.map((l) => l.length * fontSize * 0.6));
  const height = lines.length * fontSize * 1.25;
  return {
    id,
    type: 'text',
    diagramId,
    x: at.x - width / 2,
    y: at.y - height / 2,
    width,
    height,
    angle: 0,
    opacity: 100,
    strokeColor: '#000000',
    ...labelLook(style, FONT_SIZE.edge),
    backgroundColor: 'transparent',
    fillStyle: 'none',
    strokeWidth: 1,
    strokeStyle: 'solid',
    roughness: 0,
    seed: Math.floor(Math.random() * 2147483647),
    renderMode: 'clean',
    layerId: 'default',
    groupIds: [],
    isLocked: false,
    isDeleted: false,
    boundElements: [],
    version: 1,
    updatedAt: Date.now(),
    ...label,
    textAlign: 'center',
    verticalAlign: 'middle',
    containerId: null,
    lineHeight: 1.25,
  };
}

/** A swimlane, or anything set to hold others (not a list, as a class's fields are). */
function isContainer(cell: DrawioCell): boolean {
  if (!cell.vertex) return false;
  const style = parseDrawioStyle(cell.style);
  return (
    (style.get('container') === '1' || /(^|;)swimlane(;|$)/.test(cell.style)) &&
    !style.has('childLayout')
  );
}

/**
 * What's in a container (or a group, or a layer that was moved) is placed
 * from its corner: put everything where it is on the page.
 */
function placeOnPage(cells: DrawioCell[]): void {
  const byId = new Map(cells.map((c) => [c.id, c]));
  const corner = (id: string, seen = new Set<string>()): { x: number; y: number } => {
    const cell = byId.get(id);
    if (!cell || cell.edge || !cell.vertex || seen.has(id)) return { x: 0, y: 0 };
    seen.add(id);
    const up = corner(cell.parent ?? '1', seen);
    return { x: up.x + (cell.geometry?.x ?? 0), y: up.y + (cell.geometry?.y ?? 0) };
  };
  const offsets = cells.map((c) => corner(c.parent ?? '1'));
  cells.forEach((cell, i) => {
    const geo = cell.geometry;
    const by = offsets[i];
    // (A label on a connector is placed along it)
    if (!geo || (!cell.edge && geo.relative) || (by.x === 0 && by.y === 0)) return;
    if (!cell.edge) {
      geo.x += by.x;
      geo.y += by.y;
    }
    const moved = (p: XY) => ({ x: p.x + by.x, y: p.y + by.y });
    geo.points = geo.points?.map(moved);
    geo.sourcePoint = geo.sourcePoint && moved(geo.sourcePoint);
    geo.targetPoint = geo.targetPoint && moved(geo.targetPoint);
  });
}

function convertCell(
  cell: DrawioCell,
  newId: string,
  diagramId: string,
  idMap: Map<string, string>,
  cells: Map<string, DrawioCell>,
): MavisElement | null {
  const style = parseDrawioStyle(cell.style);
  const geo = cell.geometry;

  const colors = mapColors(style);

  const base = {
    id: newId,
    diagramId,
    x: geo?.x || 0,
    y: geo?.y || 0,
    width: geo?.width || 100,
    height: geo?.height || 60,
    angle: ((parseFloat(style.get('rotation') ?? '') || 0) * Math.PI) / 180,
    opacity: mapOpacity(style),
    strokeColor: colors.strokeColor,
    backgroundColor: colors.backgroundColor,
    fillStyle: colors.backgroundColor === 'transparent' ? 'none' as const : 'solid' as const,
    strokeWidth: mapStrokeWidth(style),
    strokeStyle: mapStrokeStyle(style),
    roughness: 0,
    seed: Math.floor(Math.random() * 2147483647),
    renderMode: 'clean' as RenderMode,
    layerId: 'default',
    groupIds: [],
    isLocked: false,
    isDeleted: false,
    boundElements: [] as { id: string; type: string }[],
    version: 1,
    updatedAt: Date.now(),
  };

  const pattern = cell.edge ? null : patternOf(style);
  const turned = pattern ? quarterTurned(style) : 0;
  // (A cloud says it's an ellipse too)
  const elementType = pattern ? 'rectangle' : inferElementType(style, cell.edge);

  switch (elementType) {
    case 'rectangle':
      return {
        ...base,
        type: 'rectangle',
        roundness: mapRoundness(style),
        // draw.io's note: paper with a folded corner
        ...(/^note2?$/.test(style.get('shape') ?? '')
          ? {
              stencil: 'sticky-note' as const,
              roundness: 0,
              ...(style.get('strokeColor') === 'none'
                ? { strokeWidth: 0, strokeColor: '#1e1e1e' }
                : {}),
            }
          : {}),
        ...(pattern ? { stencil: pattern } : {}),
        ...(turned
          ? // Its box holds it turned; ours is the one it had before
            {
              x: base.x + (base.width - base.height) / 2,
              y: base.y + (base.height - base.width) / 2,
              width: base.height,
              height: base.width,
              angle: base.angle + turned,
            }
          : {}),
      } as RectangleElement;

    case 'ellipse':
      return { ...base, type: 'ellipse' } as EllipseElement;

    case 'diamond':
      return { ...base, type: 'diamond' } as DiamondElement;

    case 'triangle':
      return { ...base, type: 'triangle' } as TriangleElement;

    case 'cylinder':
    case 'queue':
      return { ...base, type: elementType } as MavisElement;

    case 'text':
      return {
        ...base,
        type: 'text',
        ...cellLabel(cell),
        ...labelLook(style),
        ...(style.get('whiteSpace') === 'wrap' ? { autoResize: false } : {}),
        ...labelPlace(cell),
        containerId: null,
        lineHeight: 1.25,
      } as TextElement;

    case 'arrow': {
      const path = edgePath(cell, cells);
      const [start] = path;
      const points = path.map((p): [number, number] => [p.x - start.x, p.y - start.y]);

      return {
        ...base,
        type: 'arrow',
        x: start.x,
        y: start.y,
        width: 0,
        height: 0,
        points,
        startBinding: cell.source
          ? { elementId: idMap.get(cell.source) || cell.source, gap: 5, ...pinOf(style, 'exit') }
          : null,
        endBinding: cell.target
          ? { elementId: idMap.get(cell.target) || cell.target, gap: 5, ...pinOf(style, 'entry') }
          : null,
        routingMode: inferRoutingMode(style),
        startArrowhead: mapArrowhead(style.get('startArrow'), style.get('startFill') !== '0'),
        endArrowhead: mapArrowhead(
          style.get('endArrow') || 'classic',
          style.get('endFill') !== '0',
        ),
      } as LinearElement;
    }

    default:
      return null;
  }
}

/**
 * The spot on a shape an edge's end is pinned to (draw.io's exitX/exitY and
 * entryX/entryY, 0–1 across its box), which it keeps whichever way the edge
 * goes. The middle of the shape is no spot: the end follows the facing side.
 */
function pinOf(style: Map<string, string>, end: 'exit' | 'entry'): Partial<ConnectorBinding> {
  const [x, y] = [`${end}X`, `${end}Y`].map((key) => parseFloat(style.get(key) ?? ''));
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1) || (x === 0.5 && y === 0.5)) return {};
  return { gap: 0, anchor: [x, y], ...(isDot(x, y) ? { fixed: true } : {}) };
}

/**
 * An edge that ends at a row of a table is at that row, on the side it comes
 * to, and follows it; one at the top or bottom of a cell, at its column.
 */
function pinToTables(
  connector: LinearElement,
  edge: DrawioCell,
  tableOfPart: ReadonlyMap<string, DrawioTable>,
  tracks: ReadonlyMap<string, { row: string; column?: string }>,
  cells: ReadonlyMap<string, DrawioCell>,
): void {
  /** Whether a shape is to the right of the middle of a table (turned back, if it's turned). */
  const isRight = ({ table, angle }: DrawioTable, id: string | undefined) => {
    const [box, of] = [cells.get(id ?? '')?.geometry, table.geometry];
    if (!box || !of) return true;
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    return fromCorner({ ...of, angle }, middle).x >= of.width / 2;
  };
  for (const [end, id, other] of [
    ['startBinding', edge.source, edge.target],
    ['endBinding', edge.target, edge.source],
  ] as const) {
    const part = cells.get(id ?? '');
    const table = tableOfPart.get(id ?? '');
    const binding = connector[end];
    const at = tracks.get(id ?? '');
    if (!part || !table || !binding || !at) continue;
    const right = isRight(table, other);
    const [x, y] = binding.anchor ?? [right ? 1 : 0, 0.5];
    const down = at.column !== undefined && (y === 0 || y === 1) && x > 0 && x < 1;
    const track: TrackBinding = down
      ? { axis: 'column', id: at.column!, along: x }
      : { axis: 'row', id: at.row, along: y };
    // On the table's own side: there's no way into it
    const [spotX, spotY] = spotOnTable(table, part, [x, y]);
    const side = x === 0 || x === 1 ? x : right ? 1 : 0;
    const anchor: [number, number] = down ? [spotX, y] : [side, spotY];
    connector[end] = { elementId: binding.elementId, gap: 0, anchor, track };
  }
}

/** The middle of a side: a connection dot, which an end may leave unless it's fixed there. */
const isDot = (x: number, y: number) =>
  (x === 0.5 && (y === 0 || y === 1)) || (y === 0.5 && (x === 0 || x === 1));

/** A nested system or a frame called what its cell says, in its formats and its colour. */
function calledAs<T extends Named>(el: T, cell: DrawioCell): T {
  const label = trimmed(cellLabel(cell));
  if (!label.text) return el;
  const named = { ...el, ...nameRead(el, label) };
  const { strokeColor } = labelLook(parseDrawioStyle(cell.style));
  return strokeColor ? { ...named, ...nameChange(named, { strokeColor }) } : named;
}

/** The font nearest one draw.io names. */
function fontOf(name: string | undefined): FontFamily {
  if (!name) return 'sans-serif';
  if (/mono|courier|consolas|menlo|\bcode\b/i.test(name)) return 'monospace';
  if (/architects|comic|hand|marker|script|cursive|caveat/i.test(name)) return 'hand-drawn';
  if (/nunito|rounded|quicksand|varela/i.test(name)) return 'rounded';
  if (/sans/i.test(name)) return 'sans-serif';
  if (/serif|georgia|times|garamond|lora|palatino|cambria/i.test(name)) return 'serif';
  return 'sans-serif';
}

/** How a cell's words look: their size, font and colour (the usual one when it doesn't say). */
function labelLook(
  style: Map<string, string>,
  usual = FONT_SIZE.shape,
): Pick<TextElement, 'fontSize' | 'fontFamily'> & { strokeColor?: string } {
  const color = style.get('fontColor') ?? '';
  return {
    fontSize: parseFloat(style.get('fontSize') ?? '') || usual,
    fontFamily: fontOf(style.get('fontFamily')),
    ...(/^#[0-9a-f]{6}$/i.test(color) ? { strokeColor: color } : {}),
  };
}

/** Where in its shape a label is written. */
function labelPlace(cell: DrawioCell): Pick<TextElement, 'textAlign' | 'verticalAlign'> {
  const style = parseDrawioStyle(cell.style);
  // (Its texts start at their top left; what's in other shapes is in the middle)
  const text = style.get('_shape') === 'text';
  const across = style.get('align') ?? (text ? 'left' : 'center');
  const down = style.get('verticalAlign') ?? (text ? 'top' : 'middle');
  return {
    textAlign: across === 'left' || across === 'right' ? across : 'center',
    // A container's title is along its top, clear of what's in it
    verticalAlign: down === 'top' || down === 'bottom' ? down : isContainer(cell) ? 'top' : 'middle',
  };
}

/** What a table's cell says, how it's written, and the colour behind it. */
function readTableCell(cell: DrawioCell): ReadCell {
  const style = parseDrawioStyle(cell.style);
  const fill = style.get('fillColor') ?? '';
  return {
    ...cellLabel(cell),
    ...labelLook(style),
    ...labelPlace(cell),
    fill: /^#[0-9a-f]{6}$/i.test(fill) ? fill : null,
  };
}

/** What a cell says; its style can make all of it bold (1), italic (2), underlined (4) or crossed out (8). */
function cellLabel(cell: DrawioCell) {
  const fontStyle = parseInt(parseDrawioStyle(cell.style).get('fontStyle') || '0', 10);
  return readLabelHtml(
    cell.value,
    {
      bold: (fontStyle & 1) !== 0,
      italic: (fontStyle & 2) !== 0,
      underline: (fontStyle & 4) !== 0,
      strike: (fontStyle & 8) !== 0,
    },
    { colours: true },
  );
}
