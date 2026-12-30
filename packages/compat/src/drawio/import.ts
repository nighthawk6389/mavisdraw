import type {
  Diagram,
  LinearElement,
  MavisElement,
  PortalElement,
  RectangleElement,
  RenderMode,
  TextElement,
  TrackBinding,
} from '@mavisdraw/types';
import { diagramLink, fromCorner, pointAlongPolyline, routeElbow, webLink } from '@mavisdraw/math';
import { readDrawioXml, type XY } from './cells';
import { calledAs, frameFor, headerOf, isContainer, strip } from './containers';
import { connectorFor, routeOf, type Joined } from './edges';
import { htmlTableIn, pinToRow, type HtmlTable } from './htmlTables';
import { cellLabel, estimate, labelLook, labelPlace, says, styleOf, type Measure } from './labels';
import { pageIn, pageLink } from './links';
import { blank, boxOf, shapeFor } from './shapes';
import { colourOf, INK, PAPER, type Style } from './style';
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
import type { DrawioCell, DrawioDiagram, DrawioGeometry } from './types';
import { boundLabel, freeText, textFrom } from './words';

let idCounter = 0;
function generateId(): string {
  return `dio-${Date.now()}-${++idCounter}`;
}

export interface DrawioImportOptions {
  /** How large words come out, in the fonts they'll be drawn in (guessed when absent). */
  measure?: Measure;
}

/**
 * Parse draw.io XML and convert to MavisDraw elements.
 * Uses browser DOMParser (no external XML library needed).
 * A file that may be compressed goes through `inflateDrawio` first.
 * Multi-page: each <diagram> element → separate MavisDraw Diagram.
 */
export function importFromDrawio(
  xmlString: string,
  { measure = estimate }: DrawioImportOptions = {},
): { diagrams: Diagram[]; elements: MavisElement[] } {
  idCounter = 0;
  const file = readDrawioXml(xmlString, generateId);

  // Every page first: a link can open a page that comes later in the file
  const diagrams: Diagram[] = [];
  const pages = new Map<string, Diagram>();
  for (const page of file.diagrams) {
    const diagram = blankDiagram(page, diagrams[0]?.id ?? null);
    diagrams.push(diagram);
    if (!pages.has(page.id)) pages.set(page.id, diagram);
  }
  // And every cell: a link can go to one on another page
  const ids = file.diagrams.map((page) => new Map(page.cells.map((c) => [c.id, generateId()])));

  const elements = file.diagrams.flatMap((page, i) => {
    /** A cell's link as an element keeps it: an address, a page, or a shape on one. */
    const linkOf = (value: string | undefined): string | null => {
      const to = pageLink(value);
      if (!to) return webLink(value);
      const opens = to.page === null ? diagrams[i] : pages.get(to.page);
      if (!opens) return null;
      return diagramLink(opens.id, to.cell && ids[diagrams.indexOf(opens)].get(to.cell));
    };
    return readPage(page, { diagram: diagrams[i], ids: ids[i], pages, linkOf, measure });
  });
  return { diagrams, elements };
}

function blankDiagram(page: DrawioDiagram, parentDiagramId: string | null): Diagram {
  return {
    id: generateId(),
    projectId: 'imported',
    parentDiagramId,
    parentPortalId: null,
    title: page.name,
    viewBackgroundColor: colourOf(page.background, PAPER) ?? PAPER,
    gridEnabled: true,
    gridSize: page.gridSize || 10,
    renderMode: 'clean' as RenderMode,
    layers: [
      { id: 'default', name: 'Layer 1', isVisible: true, isLocked: false, opacity: 100, order: 0 },
    ],
    createdBy: 'import',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

interface PageContext {
  diagram: Diagram;
  /** The element each cell becomes. */
  ids: Map<string, string>;
  pages: Map<string, Diagram>;
  linkOf: (value: string | undefined) => string | null;
  measure: Measure;
}

function readPage(page: DrawioDiagram, context: PageContext): MavisElement[] {
  const { diagram, ids, pages, linkOf, measure } = context;
  const { cells } = page;
  const byId = new Map(cells.map((c) => [c.id, c]));
  const styles = new Map(cells.map((c) => [c, styleOf(c)]));
  const styled = (cell: DrawioCell) => styles.get(cell)!;
  const onEdges = edgeLabels(cells, byId, styled);
  // A table is one thing here: its rows and cells are in it, and what's
  // joined to one of them is joined to it
  const tables = drawioTables(cells);
  const tableOfPart = new Map<string, DrawioTable>();
  const tracks = new Map<string, { row: string; column?: string }>();
  for (const found of tables.values()) {
    for (const [id, at] of partCells(found)) tracks.set(id, at);
    for (const part of found.rows.flatMap(({ row, cells: inRow }) => [row, ...inRow])) {
      tableOfPart.set(part.id, found);
      ids.set(part.id, ids.get(found.table.id)!);
    }
  }
  const joined = new Set(cells.flatMap((c) => (c.edge && !c.hidden ? [c.source, c.target] : [])));
  const hasInside = new Set(cells.flatMap((c) => (c.vertex && !c.hidden ? [c.parent] : [])));

  /** What edges can join, by its cell. */
  const made = new Map<string, Joined>();
  /** Tables written in a box's label. */
  const written = new Map<string, HtmlTable>();
  /** What moves together: a cell's own group, for one with others in it. */
  const groups = new Map<string, string>();
  const out: MavisElement[] = [];

  const readVertex = (cell: DrawioCell): MavisElement[] => {
    const style = styled(cell);
    const id = ids.get(cell.id)!;
    const link = linkOf(cell.link);
    const linked = <T extends MavisElement>(el: T): T => (link ? { ...el, link } : el);
    const drawn = shapeFor(cell, style);
    if (!drawn) return says(cell) ? [linked(freeText(id, diagram.id, cell, style, measure))] : [];
    const el = { ...blank(id, diagram.id), ...drawn } as MavisElement;
    const join = (as: MavisElement) => made.set(cell.id, { el: as, cell, style });

    const grid = tables.get(cell.id);
    const inLabel = grid || isContainer(cell, style) ? null : htmlTableIn(cell, readTableCell);
    if (grid || inLabel) {
      const { roundness: _roundness, stencil: _stencil, ...rest } = el as RectangleElement;
      const table = grid
        ? readDrawioTable(grid, { ...rest, ...drawioTableLook(grid) }, readTableCell)
        : tableOfLines(inLabel!, { ...rest, ...inLabel!.look });
      if (inLabel) written.set(cell.id, inLabel);
      const whole = linked(table);
      join(whole);
      return [whole];
    }

    // A shape that opens another page: a nested diagram (MavisDraw writes
    // nested systems this way, and draw.io users link pages with it)
    const bare = isBare(el);
    const target = cell.linkOnly || bare ? undefined : pages.get(pageIn(cell.link) ?? '');
    if (target && target.id !== diagram.id) {
      const portal = portalFor(el, cell, style, target);
      // It's nested in the page whose shape opens it (the first one, if several do)
      if (target.parentPortalId === null) {
        target.parentDiagramId = diagram.id;
        target.parentPortalId = id;
      }
      join(portal);
      return [portal];
    }

    const isJoined = joined.has(cell.id);
    // Drawn as nothing itself: words, or a group
    if (bare && !isJoined) {
      return says(cell) ? [linked(freeText(id, diagram.id, cell, style, measure))] : [];
    }
    if (bare && !says(cell) && !hasInside.has(cell.id)) return [];

    if (isContainer(cell, style) && (hasInside.has(cell.id) || isFrameLike(style))) {
      // A frame, unless connectors run to it (they can't to a frame)
      if (!isJoined) {
        const { frame, header } = frameFor(el, cell, style, generateId());
        frames.add(cell.id);
        if (!header) return [linked(frame)];
        return [linked(frame), ...labelled(header, cell, header.angle ? upright(style) : style)];
      }
      const header = headerOf(cell, style);
      if (header) {
        const body = { ...el, ...bodyLook(style) } as MavisElement;
        const top = strip(generateId(), el, style, header.aside, header.size);
        join(body);
        return [linked(body), ...labelled(top, cell, header.aside ? upright(style) : style)];
      }
    }
    const [shape, ...words] = labelled(linked(el), cell, style);
    join(shape);
    return [shape, ...words];
  };

  /** A shape with its cell's words: its label, or beside it as a text that goes with it. */
  const labelled = (el: MavisElement, cell: DrawioCell, style: Style): MavisElement[] => {
    if (!says(cell)) return [el];
    const id = generateId();
    const at = { ...cell, geometry: { ...cell.geometry, ...sizeOf(el) } as DrawioGeometry };
    const own = el.id === ids.get(cell.id) ? cell : at;
    const bound = boundLabel(id, own, style, el, measure);
    if (bound) {
      const shape = { ...el, ...bound.shape, boundElements: [{ id, type: 'text' }] };
      return [shape as MavisElement, bound.label];
    }
    const group = groups.get(cell.id) ?? generateId();
    groups.set(cell.id, group);
    return [el, { ...freeText(id, diagram.id, own, style, measure) }];
  };

  const frames = new Set<string>();
  const groupsOf = (cell: DrawioCell): string[] => {
    const chain: string[] = [];
    const seen = new Set<string>();
    for (let at = byId.get(cell.parent); at && !seen.has(at.id); at = byId.get(at.parent)) {
      seen.add(at.id);
      const group = at.vertex && !frames.has(at.id) ? groups.get(at.id) : undefined;
      if (group) chain.unshift(group);
    }
    return chain;
  };
  const add = (cell: DrawioCell, els: MavisElement[]) => {
    const own = groups.get(cell.id);
    const inside = [...groupsOf(cell), ...(own ? [own] : [])];
    for (const el of els) {
      const bound = el.type === 'text' && el.containerId;
      out.push(bound || inside.length === 0 ? el : { ...el, groupIds: inside });
    }
  };

  // (Shapes first: where an edge meets one depends on what that's become)
  const vertices = new Map<DrawioCell, MavisElement[]>();
  for (const cell of cells) {
    if (!cell.vertex || cell.hidden || tableOfPart.has(cell.id) || onEdges.words.has(cell))
      continue;
    const els = readVertex(cell);
    vertices.set(cell, els);
    // What's in something that isn't a frame moves with it
    if (hasInside.has(cell.id) && !frames.has(cell.id) && !groups.has(cell.id)) {
      groups.set(cell.id, generateId());
    }
  }
  for (const [id, table] of tableOfPart) {
    const whole = made.get(table.table.id);
    const part = byId.get(id);
    if (whole && part) made.set(id, { ...whole, cell: part, style: styled(part) });
  }

  for (const cell of cells) {
    const els = vertices.get(cell);
    if (els) add(cell, els);
    if (!cell.edge || cell.hidden) continue;
    const style = styled(cell);
    const ends = { from: made.get(cell.source ?? ''), to: made.get(cell.target ?? '') };
    const route = routeOf(cell, style, ends);
    const connector = connectorFor(ids.get(cell.id)!, diagram.id, style, route, ends);
    pinToTables(connector, cell, tableOfPart, tracks, byId);
    const [from, to] = [written.get(cell.source ?? ''), written.get(cell.target ?? '')];
    if (from) pinToRow(connector, 'startBinding', from);
    if (to) pinToRow(connector, 'endBinding', to);
    const link = linkOf(cell.link);
    if (link) connector.link = link;
    add(cell, [connector, ...edgeWords(connector, cell, ends)]);
  }

  /** An edge's words: its label, and any others it has, beside it. */
  function edgeWords(
    connector: LinearElement,
    edge: DrawioCell,
    { from, to }: { from?: Joined; to?: Joined },
  ): TextElement[] {
    const all = [...(says(edge) ? [edge] : []), ...(onEdges.of.get(edge) ?? [])];
    if (all.length === 0) return [];
    const path = pathOf(connector, from, to);
    const spots = all.map((cell) => {
      const style = styled(cell);
      const words = { ...cellLabel(cell, style), ...labelLook(cell, style), lineHeight: 1.25 };
      const { width, height } = measure(words);
      const at = alongEdge(path, cell.geometry);
      const { t, off } = nearestAlong(path, at);
      // (As the file has it, when that's as good as where it is)
      const said = (Math.min(1, Math.max(-1, cell.geometry?.x || 0)) + 1) / 2;
      const as = Math.abs(t - said) < 0.03 ? said : Math.round(t * 1000) / 1000;
      return { cell, style, width, height, at, t: as, off };
    });
    // One's its label here: its own, or the one nearest its middle. Not one
    // that's well off the line
    const onLine = spots.filter((s) => s.off <= Math.max(26, s.height / 2 + 14));
    const main =
      onLine.find((s) => s.cell === edge) ??
      onLine.reduce<(typeof spots)[number] | undefined>(
        (best, s) => (best && Math.abs(best.t - 0.5) <= Math.abs(s.t - 0.5) ? best : s),
        undefined,
      );
    return spots.map((spot) => {
      const { cell, style, width, height, at, t } = spot;
      const id = generateId();
      const box = { x: at.x - width / 2, y: at.y - height / 2, width, height, angle: 0 };
      const middle = { textAlign: 'center', verticalAlign: 'middle' } as const;
      if (spot !== main) return textFrom(id, diagram.id, cell, style, box, middle);
      // Near enough the middle: there, wherever the route puts that
      if (Math.abs(t - 0.5) > 0.05) connector.labelPosition = Math.min(0.95, Math.max(0.05, t));
      connector.boundElements.push({ id, type: 'text' });
      return textFrom(id, diagram.id, cell, style, box, { ...middle, containerId: connector.id });
    });
  }

  return ungrouped(out);
}

/** A group of one is no group. */
function ungrouped(elements: MavisElement[]): MavisElement[] {
  const count = new Map<string, number>();
  for (const el of elements) {
    for (const group of el.groupIds) count.set(group, (count.get(group) ?? 0) + 1);
  }
  return elements.map((el) =>
    el.groupIds.some((g) => count.get(g) === 1)
      ? { ...el, groupIds: el.groupIds.filter((g) => count.get(g)! > 1) }
      : el,
  );
}

const sizeOf = ({ x, y, width, height }: MavisElement) => ({ x, y, width, height });

/** Nothing of it is drawn: no outline, no colour, no picture. */
const isBare = (el: MavisElement): boolean =>
  el.type !== 'image' &&
  el.type !== 'line' &&
  el.strokeWidth === 0 &&
  el.fillStyle === 'none' &&
  !('icon' in el && el.icon);

/** A container with nothing in it that's still one: a swimlane, or a frame of ours. */
const isFrameLike = (style: Style) =>
  style.get('shape') === 'swimlane' || style.get('verticalLabelPosition') === 'top';

const upright = (style: Style): Style =>
  new Map([...style].filter(([key]) => key !== 'horizontal' && key !== 'rotation'));

/** What's behind the body of a swimlane that stays a box. */
function bodyLook(style: Style): Partial<MavisElement> {
  const behind = colourOf(style.get('swimlaneFillColor'), PAPER);
  return behind
    ? { backgroundColor: behind, fillStyle: 'solid' }
    : { backgroundColor: 'transparent', fillStyle: 'none' };
}

function portalFor(
  el: MavisElement,
  cell: DrawioCell,
  style: Style,
  target: Diagram,
): PortalElement {
  const { roundness: _roundness, stencil: _stencil, ...rest } = el as RectangleElement;
  const portal: PortalElement = {
    ...rest,
    type: 'portal',
    label: target.title,
    targetDiagramId: target.id,
    thumbnailDataUrl: null,
    portalStyle: el.height < 60 ? 'badge' : 'card',
    githubLink: null,
  };
  return calledAs(portal, cell, style);
}

// ── What's written on edges ──────────────────────────────────

/**
 * What's set on a page's edges: cells whose parent is an edge, placed along
 * it (-1 its start, 1 its end, and a distance off the line). `words` are its
 * labels; anything else (an icon) is put where it is on the page.
 */
function edgeLabels(
  cells: DrawioCell[],
  byId: ReadonlyMap<string, DrawioCell>,
  styled: (cell: DrawioCell) => Style,
): { of: Map<DrawioCell, DrawioCell[]>; words: Set<DrawioCell> } {
  const of = new Map<DrawioCell, DrawioCell[]>();
  const words = new Set<DrawioCell>();
  for (const cell of cells) {
    const edge = byId.get(cell.parent);
    const geo = cell.geometry;
    if (!cell.vertex || !edge?.edge || !geo?.relative) continue;
    const kind = styled(cell).get('_shape');
    if ((kind === 'edgeLabel' || kind === 'text') && says(cell)) {
      words.add(cell);
      if (!cell.hidden) of.set(edge, [...(of.get(edge) ?? []), cell]);
      continue;
    }
    const ends = [edge.source, edge.target].map((id) => byId.get(id ?? '')?.geometry);
    const at = alongEdge(roughPath(edge, ends[0], ends[1]), geo);
    cell.geometry = { ...geo, x: at.x, y: at.y, relative: false, offset: undefined };
  }
  return { of, words };
}

/** Where an edge runs, near enough: between its shapes' middles, from side to side, by its bends. */
function roughPath(edge: DrawioCell, from?: DrawioGeometry, to?: DrawioGeometry): XY[] {
  const geo = edge.geometry;
  const bends = geo?.points ?? [];
  const middle = (g: DrawioGeometry) => ({ x: g.x + g.width / 2, y: g.y + g.height / 2 });
  const start = from ? middle(from) : (geo?.sourcePoint ?? bends[0] ?? { x: 0, y: 0 });
  const end = to
    ? middle(to)
    : (geo?.targetPoint ?? bends[bends.length - 1] ?? { x: start.x + 100, y: start.y });
  const side = (box: DrawioGeometry | undefined, at: XY, next: XY): XY => {
    if (!box) return at;
    const [dx, dy] = [next.x - at.x, next.y - at.y];
    const t = Math.min(
      dx === 0 ? Infinity : box.width / 2 / Math.abs(dx),
      dy === 0 ? Infinity : box.height / 2 / Math.abs(dy),
    );
    return t < 1 ? { x: at.x + dx * t, y: at.y + dy * t } : at;
  };
  return [
    side(from, start, bends[0] ?? end),
    ...bends,
    side(to, end, bends[bends.length - 1] ?? start),
  ];
}

/** Where a connector runs on the page, one that finds its own way too. */
function pathOf(connector: LinearElement, from?: Joined, to?: Joined): XY[] {
  const points = connector.points.map(([x, y]): [number, number] => [
    x + connector.x,
    y + connector.y,
  ]);
  const own = connector.routingMode === 'elbow' && !connector.elbowManualRoute;
  const path = own
    ? routeElbow(
        points[0],
        points[points.length - 1],
        from && boxOf(from.cell),
        to && boxOf(to.cell),
      )
    : points;
  return path.map(([x, y]) => ({ x, y }));
}

/** Where something placed along an edge (-1 to 1, and off it) is on the page. */
function alongEdge(on: XY[], geo: DrawioGeometry | undefined): XY {
  const path = on.map((p): [number, number] => [p.x, p.y]);
  const t = (Math.min(1, Math.max(-1, geo?.x || 0)) + 1) / 2;
  const [x, y] = pointAlongPolyline(path, t);
  // (Its y is a distance from the line, to one side of the way it runs)
  const [bx, by] = pointAlongPolyline(path, Math.max(0, t - 0.01));
  const [ax, ay] = pointAlongPolyline(path, Math.min(1, t + 0.01));
  const length = Math.hypot(ax - bx, ay - by) || 1;
  const off = geo?.y || 0;
  return {
    x: x + ((ay - by) / length) * off + (geo?.offset?.x ?? 0),
    y: y - ((ax - bx) / length) * off + (geo?.offset?.y ?? 0),
  };
}

/** The spot on a path nearest a point: how far along it (0–1), and how far off it the point is. */
function nearestAlong(path: XY[], p: XY): { t: number; off: number } {
  const lengths = path.slice(1).map((b, i) => Math.hypot(b.x - path[i].x, b.y - path[i].y));
  const whole = lengths.reduce((sum, l) => sum + l, 0) || 1;
  let best = { t: 0.5, off: Infinity };
  let before = 0;
  lengths.forEach((length, i) => {
    const [a, b] = [path[i], path[i + 1]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const k = length ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / (length * length) : 0;
    const on = Math.min(1, Math.max(0, k));
    const off = Math.hypot(a.x + dx * on - p.x, a.y + dy * on - p.y);
    if (off < best.off - 0.01) best = { t: (before + on * length) / whole, off };
    before += length;
  });
  return best;
}

// ── Tables ───────────────────────────────────────────────────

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
  const style = styleOf(edge);
  for (const [end, side, id, other] of [
    ['startBinding', 'exit', edge.source, edge.target],
    ['endBinding', 'entry', edge.target, edge.source],
  ] as const) {
    const part = cells.get(id ?? '');
    const table = tableOfPart.get(id ?? '');
    const binding = connector[end];
    const at = tracks.get(id ?? '');
    if (!part || !table || !binding || !at) continue;
    const right = isRight(table, other);
    const [x, y] = pinnedAt(style, side) ?? [right ? 1 : 0, 0.5];
    const down = at.column !== undefined && (y === 0 || y === 1) && x > 0 && x < 1;
    const track: TrackBinding = down
      ? { axis: 'column', id: at.column!, along: x }
      : { axis: 'row', id: at.row, along: y };
    // On the table's own side: there's no way into it
    const [spotX, spotY] = spotOnTable(table, part, [x, y]);
    const across = x === 0 || x === 1 ? x : right ? 1 : 0;
    const anchor: [number, number] = down ? [spotX, y] : [across, spotY];
    connector[end] = { elementId: binding.elementId, gap: 0, anchor, track };
  }
}

/** The spot on its shape's box an edge's end says it's pinned to; none for its middle. */
function pinnedAt(style: Style, end: 'exit' | 'entry'): [number, number] | null {
  const [x, y] = [`${end}X`, `${end}Y`].map((key) => parseFloat(style.get(key) ?? ''));
  const on = x >= 0 && x <= 1 && y >= 0 && y <= 1 && !(x === 0.5 && y === 0.5);
  return on ? [x, y] : null;
}

/** What a table's cell says, how it's written, and the colour behind it. */
function readTableCell(cell: DrawioCell): ReadCell {
  const style = styleOf(cell);
  const { strokeColor, ...look } = labelLook(cell, style);
  const fill = style.get('fillColor');
  return {
    ...cellLabel(cell, style),
    ...look,
    // (Not said, it's a table's usual one)
    ...(strokeColor === INK && !style.get('fontColor')?.startsWith('#') ? {} : { strokeColor }),
    ...labelPlace(cell, style),
    fill: fill === 'default' ? null : colourOf(fill, PAPER),
  };
}
