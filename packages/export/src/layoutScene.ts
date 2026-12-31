import * as dagreNs from '@dagrejs/dagre';
import type {
  ConnectorBinding,
  LinearElement,
  MavisDrawScene,
  MavisElement,
  PortalElement,
  RectangleElement,
  TableElement,
  TextElement,
} from '@mavisdraw/types';
import {
  CELL_ROOM,
  cellBox,
  cellKey,
  cellSpace,
  cellText,
  changeCells,
  isFreeText,
  isTable,
  mergedCells,
  PORTAL_TITLE,
  routeElbow,
  shapesInCells,
  tableLayout,
  tableOfEach,
  withCellSize,
  writtenCells,
  type CellRef,
  type CellShape,
  type ConnectionSide,
} from '@mavisdraw/math';
import { layOutLayers } from './layers.js';
import { settle, type LaidOut, type SettleEdge } from './settle.js';
import { rightAngleEnds, roomSideBySide } from './rightAngle.js';
import {
  anchorOnOutline,
  LABEL_PADDING,
  iconRoom,
  labelInsets,
  labelPadding,
  labelRoom,
  labelShare,
  portalCard,
  roomBesideIcon,
} from './library.js';
import { patternColors, stencilById, TONE_OUTLINE } from './stencils.js';

const dagre = (dagreNs as unknown as { default?: typeof dagreNs }).default ?? dagreNs;

export type LayoutDirection = 'TB' | 'BT' | 'LR' | 'RL';

export interface LayoutSceneOptions {
  /**
   * Which way the layers run: top to bottom or left to right; `auto` (the
   * default) tries both, with each of dagre's rankers, and keeps whichever
   * crosses fewest connectors, then is shortest, then fits a screen best.
   */
  direction?: LayoutDirection | 'auto';
  /** Top-left corner of each level's drawing. */
  origin?: { x: number; y: number };
}

type Point = { x: number; y: number };

/** Shapes a level is laid out with (and its text, but for labels; not connectors). */
const NODE_TYPES = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'portal',
  'image',
  'table',
]);
/** Room between a label and its shape's edge (as in the editor). */
/** The widest a shape grows for its name before the name wraps. */
const MAX_NODE_WIDTH = 240;
/** A pattern's shape goes wider than that for one long word (`payments.refund-requested`). */
const MAX_WORD_WIDTH = 360;
/** The longest a box's side gets for the connectors it shares with another. */
const LONGEST_SIDE = 420;
/** The widest words on their own get before they wrap. */
const MAX_TEXT_WIDTH = 320;
/** Gap between a connector's end and the outline it's joined to. */
const END_GAP = 4;

/** Roughly how wide text is: what's laid out has to leave room for it. */
export function estimateTextWidth(text: string, fontSize: number): number {
  return Math.max(...text.split('\n').map((l) => l.length)) * fontSize * 0.56;
}

/** The lines text wraps onto in a width, near enough (a word longer than it stays whole). */
export function wrapWords(text: string, width: number, fontSize: number): string[] {
  const perLine = Math.max(1, Math.floor(width / (fontSize * 0.56)));
  return text.split('\n').flatMap((paragraph) => {
    if (paragraph.length <= perLine) return [paragraph];
    const lines = [''];
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const line = lines[lines.length - 1];
      if (line && line.length + 1 + word.length > perLine) lines.push(word);
      else lines[lines.length - 1] = line ? `${line} ${word}` : word;
    }
    return lines;
  });
}

const wrappedLines = (text: string, width: number, fontSize: number): number =>
  wrapWords(text, width, fontSize).length;

const isPlain = (el: MavisElement) =>
  el.strokeColor.toLowerCase() === '#1e1e1e' && el.backgroundColor === 'transparent';
const stencilOf = (el: MavisElement) =>
  el.type === 'rectangle' ? ((el as RectangleElement).stencil ?? null) : null;

/**
 * Where a shape's label goes: the part of it that holds words (as the editor
 * places it), beside its icon when the words given fit there.
 */
export function labelBox(
  el: MavisElement,
  words = '',
): { x: number; y: number; width: number; height: number } {
  const shape = { ...el, stencil: stencilOf(el) };
  const beside = roomBesideIcon(shape);
  const longest = estimateTextWidth(words.replace(/\s+/g, '\n'), 16);
  return beside && longest <= beside.width ? beside : labelRoom(shape);
}

/** What's said of a table's sizes where it's written: those aren't for the words to decide. */
type SaidSizes = { widths: Record<string, number> };

/** A table's columns as wide as their words and its rows as high, near enough (nothing's measured). */
function fittedTable(table: TableElement, said: SaidSizes | undefined): Partial<TableElement> {
  const { rows, columns } = tableLayout(table);
  const { padX, padY, row: usual } = cellSpace(table);
  // (A copy's: where a table's words go is remembered, and it's about to change)
  const texts = writtenCells({ ...table });
  // (A merged cell takes what the columns and rows it's over have, and its last row what it lacks)
  const merged = mergedCells(table);
  const over = (cell: CellRef) =>
    merged.get(cellKey(cell.row, cell.column)) ?? { rows: [cell.row], columns: [cell.column] };
  const widths = new Map(
    columns.map(({ id, size }) => {
      if (said?.widths[id] !== undefined) return [id, size] as const;
      const longest = texts
        .filter(({ cell }) => cell.column === id && over(cell).columns.length === 1)
        .map(({ text }) => estimateTextWidth(text.text, text.fontSize));
      // (Titles are bold, a little wider; and a word that doesn't fit breaks)
      const wide = Math.ceil(Math.max(0, ...longest) * 1.15) + padX * 2;
      return [id, Math.min(320, Math.max(80, wide))] as const;
    }),
  );
  const sum = (ids: string[], sizes: Map<string, number>) =>
    ids.reduce((all, id) => all + sizes.get(id)!, 0);
  const heights = new Map(rows.map(({ id }) => [id, table.rows[id].min ?? usual]));
  const needs = texts.map(({ cell, text }) => {
    const area = over(cell);
    const lines = wrappedLines(text.text, sum(area.columns, widths) - padX * 2, text.fontSize);
    return { rows: area.rows, height: lines * text.fontSize * text.lineHeight + padY * 2 };
  });
  for (const { rows: ids, height } of needs.sort((a, b) => a.rows.length - b.rows.length)) {
    const last = ids[ids.length - 1];
    const lacks = Math.ceil(height) - sum(ids, heights);
    if (lacks > 0) heights.set(last, heights.get(last)! + lacks);
  }
  const sized = {
    columns: Object.fromEntries(
      columns.map(({ id }) => [id, { ...table.columns[id], size: widths.get(id)! }]),
    ),
    rows: Object.fromEntries(
      rows.map(({ id }) => [id, { ...table.rows[id], size: heights.get(id)! }]),
    ),
  };
  const { width, height } = tableLayout(sized);
  return { ...sized, width, height };
}

/** A shape's size: its pattern's own, or its default, wide enough for its name and tall enough for it wrapped. */
function sizeFor(el: MavisElement, label: string): { width: number; height: number } {
  if (isFreeText(el)) {
    const width = Math.min(MAX_TEXT_WIDTH, Math.ceil(estimateTextWidth(label, el.fontSize)));
    const lines = wrappedLines(label, width, el.fontSize);
    return { width, height: Math.ceil(lines * el.fontSize * el.lineHeight) };
  }
  const stencil = stencilById(stencilOf(el));
  const base =
    stencil?.size ??
    (el.type === 'portal'
      ? { width: 200, height: 90 }
      : el.type === 'cylinder'
        ? { width: 160, height: 110 }
        : labelShare(el.type) < 1
          ? { width: 180, height: 100 }
          : { width: 180, height: 80 });
  if (!label || stencil) {
    const width = label ? wideEnough(el, base, label) : base.width;
    const size = { width, height: base.height };
    return { width, height: Math.max(base.height, heightFor(el, size, label)) };
  }
  const k = labelShare(el.type);
  let wanted: number;
  if (el.type === 'portal') {
    // Its name's in bold, on one line between its icon and the way in
    const { name } = portalCard({ ...(el as PortalElement), ...base });
    wanted = estimateTextWidth(label, PORTAL_TITLE.card.fontSize) * 1.08 + base.width - name.width;
  } else {
    // (Its icon's tile takes some of it, at its left)
    const icon = iconRoom({ ...el, ...base, stencil: null });
    wanted = (estimateTextWidth(label, 16) + labelPadding(el.type) * 2 + 24 + icon) / k;
  }
  const width = Math.round(
    Math.min(MAX_NODE_WIDTH / (k < 1 ? k : 1), Math.max(base.width, wanted)),
  );
  return {
    width,
    height: Math.max(base.height, heightFor(el, { width, height: base.height }, label)),
  };
}

/** How wide a pattern's shape must be for its label to break between words, not in one. */
function wideEnough(
  el: MavisElement,
  base: { width: number; height: number },
  label: string,
): number {
  const longest = estimateTextWidth(label.replace(/\s+/g, '\n'), 16);
  let width = base.width;
  // (The words' part grows with the shape, though not always by as much)
  for (let i = 0; i < 4 && width < MAX_WORD_WIDTH; i++) {
    const room = labelBox({ ...el, ...base, width } as MavisElement, label).width;
    if (room >= longest) break;
    width = Math.min(MAX_WORD_WIDTH, Math.ceil(width + (longest - room)));
  }
  return width;
}

/** How tall a shape this wide must be for its label, wrapped, to fit inside it. */
function heightFor(
  el: MavisElement,
  size: { width: number; height: number },
  label: string,
): number {
  if (!label) return 0;
  const probe = { ...el, ...size } as MavisElement;
  const box = labelBox(probe, label);
  const lines = wrappedLines(label, box.width, 16);
  const needed = lines * 16 * 1.25;
  const caps = labelInsets(probe.type, probe.width, probe.height, stencilOf(probe));
  return Math.ceil((needed + LABEL_PADDING * 2) / labelShare(el.type) + caps.top + caps.bottom);
}

/** The point halfway along a path (by length). */
function midpointOf(path: Point[]): Point {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  }
  let left = total / 2;
  for (let i = 1; i < path.length; i++) {
    const seg = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    if (seg >= left && seg > 0) {
      const t = left / seg;
      return {
        x: path[i - 1].x + (path[i].x - path[i - 1].x) * t,
        y: path[i - 1].y + (path[i].y - path[i - 1].y) * t,
      };
    }
    left -= seg;
  }
  return path[0];
}

/** The widest a connector's words get before they wrap. */
const MAX_LABEL_WIDTH = 200;

/** How large a connector's label is, wrapped. */
const labelSize = (text: string, fontSize: number) => {
  const width = Math.min(MAX_LABEL_WIDTH, estimateTextWidth(text, fontSize) + 10);
  return { width, height: wrappedLines(text, width, fontSize) * fontSize * 1.25 };
};

/** What a connector's label takes of it, with a little line each side. */
const roomForLabel = (text: string) => {
  const { width, height } = labelSize(text, 14);
  return { width: width + 16, height: height + 10 };
};

type Ranker = 'network-simplex' | 'tight-tree' | 'longest-path';
const RANKERS: Ranker[] = ['network-simplex', 'tight-tree', 'longest-path'];

/**
 * One level's shapes placed in layers and its connectors drawn between them
 * (mutates them). What's in the cells of its tables stays in them: a
 * connector to one of those pulls the table.
 */
function layoutLevel(
  nodes: MavisElement[],
  arrows: LinearElement[],
  labelOf: (id: string) => TextElement | undefined,
  direction: LayoutDirection,
  ranker: Ranker,
  origin: Point,
  inCells: InCells,
): void {
  const byId = new Map(nodes.map((n) => [n.id, n] as const));
  const labelled = arrows.map((a) => labelOf(a.id)?.text ?? '');
  /** The shape that's laid out: itself, or the table it's in a cell of. */
  const placedAs = (id: string): string => {
    const at = inCells.get(id);
    return at ? placedAs(at.table) : id;
  };
  /** The tables a shape is in. */
  const holding = (id: string): string[] => {
    const at = inCells.get(id);
    return at ? [at.table, ...holding(at.table)] : [];
  };
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({
    rankdir: direction,
    ranker,
    nodesep: 60,
    ranksep: labelled.some(Boolean) ? 70 : 80,
    edgesep: 30,
    marginx: 0,
    marginy: 0,
  });
  g.setDefaultEdgeLabel(() => ({}));
  const free = nodes.filter((n) => !inCells.has(n.id));
  const links = arrows.map((a, i) => ({
    from: a.startBinding!.elementId,
    to: a.endBinding!.elementId,
    fromTrack: a.startBinding!.track,
    toTrack: a.endBinding!.track,
    ...(labelled[i] && { label: roomForLabel(labelled[i]) }),
  }));
  // Boxes several connectors join, side by side, have room there for what each says
  const beside = roomSideBySide(links, direction);
  for (const n of free) {
    const isBox = n.type === 'portal' || (n.type === 'rectangle' && !stencilOf(n));
    const long = isBox ? Math.min(LONGEST_SIDE, beside.get(n.id) ?? 0) : 0;
    if (direction === 'LR' || direction === 'RL') n.height = Math.max(n.height, long);
    else n.width = Math.max(n.width, long);
  }
  for (const n of free) g.setNode(n.id, { width: n.width, height: n.height });
  const loops: SettleEdge[] = [];
  arrows.forEach((a, i) => {
    const text = labelled[i];
    const from = placedAs(a.startBinding!.elementId);
    const to = placedAs(a.endBinding!.elementId);
    if (from === to) {
      if (isLoop(a)) loops.push({ from, to, ...(text && { label: roomForLabel(text) }) });
      return;
    }
    g.setEdge(from, to, text ? { ...roomForLabel(text), labelpos: 'c' } : {}, `e${i}`);
  });
  layOutLayers(dagre, g, direction);

  const settled = settle(
    free.map((n) => ({
      id: n.id,
      width: n.width,
      height: n.height,
      ...(g.node(n.id) as LaidOut),
    })),
    [
      ...g.edges().map((e) => {
        const { points, width, height } = g.edge(e) as { points?: Point[] } & {
          width?: number;
          height?: number;
        };
        return {
          from: e.v,
          to: e.w,
          points,
          ...(width && height ? { label: { width, height } } : {}),
        };
      }),
      ...loops,
    ],
    direction,
  );
  for (const n of free) {
    const at = settled.get(n.id)!;
    n.x = Math.round(at.x + origin.x);
    n.y = Math.round(at.y + origin.y);
  }
  // Then what's in their cells, a table in one before what's in its own
  for (const [id, { table, x, y }] of inCells) {
    const n = byId.get(id)!;
    const holder = byId.get(table)!;
    Object.assign(n, { x: holder.x + x, y: holder.y + y });
  }
  for (const n of nodes) {
    const label = labelOf(n.id);
    if (label) Object.assign(label, labelBox(n, label.text));
  }

  // Each connector at right angles, as the editor routes one (elbow): from
  // the middle of the side facing the other shape to the middle of the side
  // facing back, around the shapes in the way. Shapes in line get a straight
  // one (the route is a single leg).
  const ends = rightAngleEnds(
    nodes.map((n) => ({ ...boxOf(n), ...(isTable(n) ? { table: n } : { shape: n }) })),
    links,
    direction,
  );
  const paths: Point[][] = arrows.map((a, i) => {
    const from = byId.get(a.startBinding!.elementId)!;
    const to = byId.get(a.endBinding!.elementId)!;
    const { fromSide, toSide, startAnchor, endAnchor, turns, loop } = ends[i];
    const at = (shape: MavisElement, anchor: [number, number]): [number, number] => {
      const { x, y } = anchorOnOutline(shape, anchor, END_GAP);
      return [x, y];
    };
    const start = at(from, startAnchor ?? SIDE_DOT[fromSide]);
    const end = at(to, endAnchor ?? SIDE_DOT[toSide]);
    // Pinned where they're spread, so the editor keeps them apart; a spot
    // picked for where the shapes were goes (but not a table's row)
    a.startBinding = bindingAt(from.id, startAnchor, a.startBinding!.track);
    a.endBinding = bindingAt(to.id, endAnchor, a.endBinding!.track);
    if (loop) for (const end of [a.startBinding, a.endBinding]) end.fixed = true;
    // (A table that one of them is in a cell of is no obstacle)
    const around = new Set([from.id, to.id, ...holding(from.id), ...holding(to.id)]);
    const others = nodes.filter((n) => !around.has(n.id));
    const label = labelOf(a.id)?.width;
    if (turns) a.elbowTurns = turns;
    else delete a.elbowTurns;
    return routeElbow(start, end, from, to, others, 0, label, turns).map(([x, y]) => ({ x, y }));
  });

  arrows.forEach((a, i) => {
    const path = paths[i];
    a.routingMode = 'elbow';
    a.x = path[0].x;
    a.y = path[0].y;
    a.points = path.map((p) => [p.x - path[0].x, p.y - path[0].y] as [number, number]);
    const xs = a.points.map((p) => p[0]);
    const ys = a.points.map((p) => p[1]);
    a.width = Math.max(...xs) - Math.min(...xs);
    a.height = Math.max(...ys) - Math.min(...ys);
    a.elbowManualRoute = false;

    const label = labelOf(a.id);
    if (label) {
      const mid = midpointOf(path);
      const { width, height } = labelSize(label.text, label.fontSize);
      Object.assign(label, { x: mid.x - width / 2, y: mid.y - height / 2, width, height });
    }
  });
}

/** Whether a connector is from a shape to itself, as a whole. */
const isLoop = ({ startBinding: a, endBinding: b }: LinearElement) =>
  !!a && a.elementId === b?.elementId && !(a.track && b.track);

/** Whether a connector joins two different rows (or columns). */
const betweenRows = ({ startBinding: a, endBinding: b }: LinearElement) =>
  !!a?.track && !!b?.track && a.track.axis === b.track.axis && a.track.id !== b.track.id;

/** The middle of each side, as a fixed attachment. */
const SIDE_DOT: Record<ConnectionSide, [number, number]> = {
  top: [0.5, 0],
  right: [1, 0.5],
  bottom: [0.5, 1],
  left: [0, 0.5],
};

const boxOf = ({ id, x, y, width, height }: MavisElement) => ({ id, x, y, width, height });

/** Where a shape in a table's cell is, from the table's corner. */
type InCells = Map<string, { table: string; x: number; y: number }>;

/** What's in the cells of a level's tables, the innermost tables first. */
function cellsOf(nodes: MavisElement[]): { table: string; shapes: CellShape[] }[] {
  const tables = nodes.filter((n) => isTable(n));
  if (tables.length === 0) return [];
  const tableOf = tableOfEach(nodes);
  return tables
    .sort((a, b) => a.width * a.height - b.width * b.height)
    .map((table) => ({
      table: table.id,
      shapes: shapesInCells({ ...table }, nodes).filter((shape) =>
        shape.elements.every((el) => tableOf.get(el.id) === table.id),
      ),
    }))
    .filter(({ shapes }) => shapes.length > 0);
}

/** Tables with room for what's in their cells: one beneath the other, under the cell's words. */
function putInCells(cells: ReturnType<typeof cellsOf>, byId: Map<string, MavisElement>): InCells {
  const placed: InCells = new Map();
  for (const { table: id, shapes } of cells) {
    // (Copies: where a table's words go is remembered, and it's about to change)
    let table = { ...(byId.get(id) as TableElement) };
    const stacks = new Map<string, { cell: CellRef; elements: MavisElement[] }>();
    for (const { cell, elements } of shapes) {
      const key = cellKey(cell.row, cell.column);
      const stack = stacks.get(key) ?? { cell, elements: [] };
      stack.elements.push(...elements.map((el) => byId.get(el.id)!));
      stacks.set(key, stack);
    }
    const words = new Map<string, number>();
    for (const [key, { cell, elements }] of stacks) {
      const text = cellText(table, cell);
      const said = text?.text.trim() ? text : null;
      if (said) {
        const lines = wrappedLines(said.text, said.width, said.fontSize);
        words.set(key, lines * said.fontSize * said.lineHeight + cellSpace(table).padY);
        const top = { [key]: { verticalAlign: 'top' as const } };
        table = { ...table, ...changeCells(table, top) } as TableElement;
      }
      table = withCellSize(table, cell, {
        width: Math.max(...elements.map((el) => el.width)) + CELL_ROOM * 2,
        height:
          elements.reduce((sum, el) => sum + el.height + CELL_ROOM, CELL_ROOM) +
          (words.get(key) ?? 0),
      });
    }
    // (Once every row and column is as large as it'll be)
    for (const [key, { cell, elements }] of stacks) {
      const at = cellBox(table, cell)!;
      let y = at.y + CELL_ROOM + (words.get(key) ?? 0);
      for (const el of elements) {
        placed.set(el.id, { table: id, x: at.x + CELL_ROOM, y });
        y += el.height + CELL_ROOM;
      }
    }
    Object.assign(byId.get(id)!, table);
  }
  // Outer tables first: a table in a cell has its place before what's in it
  return new Map([...placed].reverse());
}

const bindingAt = (
  elementId: string,
  anchor?: [number, number] | null,
  track?: ConnectorBinding['track'],
): ConnectorBinding => ({
  elementId,
  gap: END_GAP,
  ...(anchor ? { anchor } : {}),
  ...(anchor && track ? { track } : {}),
});

/** How many pairs of a level's connectors cross. */
function crossingsOf(arrows: LinearElement[]): number {
  const paths = arrows.map((a) => a.points.map(([x, y]) => ({ x: a.x + x, y: a.y + y })));
  let crossings = 0;
  for (let i = 0; i < paths.length; i++) {
    for (let j = i + 1; j < paths.length; j++) {
      if (pathsCross(paths[i], paths[j])) crossings += 1;
    }
  }
  return crossings;
}

/** How a laid-out level reads: crossings first, then total connector length, then fit on a 16:10 screen. */
function scoreLevel(nodes: MavisElement[], arrows: LinearElement[]): number {
  const paths = arrows.map((a) => a.points.map(([x, y]) => ({ x: a.x + x, y: a.y + y })));
  let crossings = 0;
  for (let i = 0; i < paths.length; i++) {
    for (let j = i + 1; j < paths.length; j++) {
      if (pathsCross(paths[i], paths[j])) crossings += 1;
    }
  }
  let length = 0;
  for (const p of paths) {
    for (let k = 1; k < p.length; k++)
      length += Math.hypot(p[k].x - p[k - 1].x, p[k].y - p[k - 1].y);
  }
  const xs = nodes.flatMap((n) => [n.x, n.x + n.width]);
  const ys = nodes.flatMap((n) => [n.y, n.y + n.height]);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const aspect = Math.abs(Math.log(w / Math.max(1, h) / 1.6));
  return crossings * 1e6 + length + aspect * 400;
}

function pathsCross(p: Point[], q: Point[]): boolean {
  for (let s = 1; s < p.length; s++) {
    for (let t = 1; t < q.length; t++) {
      if (segmentsCross(p[s - 1], p[s], q[t - 1], q[t])) return true;
    }
  }
  return false;
}

/**
 * A scene laid out as MavisDraw lays out a map it imports: each level on
 * its own, its shapes in layers along their connections (fewest crossings,
 * dagre), each pattern at its own size and in its colours, labels inside
 * their shapes, room kept between layers for connector labels, and a
 * connector that spans layers or would cut through a shape curving around
 * them through the room the layout kept for it. Positions the scene had
 * are replaced; nothing else changes.
 */
export function layoutScene(
  scene: MavisDrawScene & { looks?: ReadonlyMap<string, SaidSizes> },
  options: LayoutSceneOptions = {},
): MavisDrawScene {
  const direction = options.direction ?? 'auto';
  const origin = options.origin ?? { x: 100, y: 100 };
  const elements = scene.elements.map((el) => ({ ...el }) as MavisElement);
  const byId = new Map(elements.map((el) => [el.id, el] as const));
  const labelOf = new Map<string, TextElement>();
  for (const el of elements) {
    if (el.type === 'text' && (el as TextElement).containerId && !el.isDeleted) {
      labelOf.set((el as TextElement).containerId!, el as TextElement);
    }
  }
  const nameOf = (el: MavisElement) =>
    el.type === 'portal'
      ? (el as PortalElement).label
      : isFreeText(el)
        ? el.text
        : (labelOf.get(el.id)?.text ?? '');

  for (const diagram of scene.diagrams) {
    const nodes = elements.filter(
      (el) =>
        el.diagramId === diagram.id && !el.isDeleted && (NODE_TYPES.has(el.type) || isFreeText(el)),
    );
    if (nodes.length === 0) continue;
    const cells = cellsOf(nodes);
    const nodeIds = new Set(nodes.map((n) => n.id));
    const arrows = elements.filter(
      (el): el is LinearElement =>
        el.diagramId === diagram.id &&
        !el.isDeleted &&
        (el.type === 'arrow' || el.type === 'line') &&
        !!(el as LinearElement).startBinding &&
        !!(el as LinearElement).endBinding &&
        nodeIds.has((el as LinearElement).startBinding!.elementId) &&
        nodeIds.has((el as LinearElement).endBinding!.elementId) &&
        ((el as LinearElement).startBinding!.elementId !==
          (el as LinearElement).endBinding!.elementId ||
          // (A table's row can point to another of its rows)
          betweenRows(el as LinearElement)),
    );

    // Sizes and colours first: the layout makes room for each shape as it'll be
    for (const n of nodes) {
      if (n.type === 'table') {
        Object.assign(n, fittedTable(n, scene.looks?.get(n.id)));
        continue;
      }
      const { width, height } = sizeFor(n, nameOf(n));
      n.width = width;
      n.height = height;
      if (isFreeText(n)) {
        // (Kept to that width, when it's what makes it wrap)
        if (height > n.text.split('\n').length * n.fontSize * n.lineHeight + 1)
          n.autoResize = false;
        continue;
      }
      const colors = isPlain(n) ? patternColors({ stencil: stencilOf(n), type: n.type }) : null;
      if (colors) {
        n.strokeColor = colors.strokeColor;
        n.backgroundColor = colors.backgroundColor;
        n.fillStyle = 'solid';
        // Paper has no outline
        if (stencilOf(n) === 'sticky-note') n.strokeWidth = 0;
        else if (n.strokeWidth === 2) n.strokeWidth = TONE_OUTLINE;
      }
    }
    const inCells = putInCells(cells, byId);

    const candidates: Array<{ direction: LayoutDirection; ranker: Ranker }> =
      direction === 'auto'
        ? (['TB', 'LR'] as const).flatMap((d) =>
            RANKERS.map((ranker) => ({ direction: d, ranker })),
          )
        : [{ direction, ranker: 'network-simplex' }];
    // Left to right unless top to bottom crosses fewer connectors: a system's
    // data moves across, not usually up and down; then whichever reads best
    const rank = (r: { crossings: number; across: boolean; score: number }) => [
      r.crossings,
      r.across ? 0 : 1,
      r.score,
    ];
    const better = (p: number[], q: number[]) => {
      for (let k = 0; k < p.length; k++) if (p[k] !== q[k]) return p[k] < q[k];
      return false;
    };
    let best: {
      score: number;
      crossings: number;
      across: boolean;
      laid: Map<string, MavisElement>;
    } | null = null;
    for (const c of candidates) {
      // Laid out on copies; the best one's positions are kept
      const copies = new Map<string, MavisElement>();
      for (const el of [...nodes, ...arrows]) copies.set(el.id, { ...el } as MavisElement);
      for (const el of [...nodes, ...arrows]) {
        const label = labelOf.get(el.id);
        if (label) copies.set(label.id, { ...label });
      }
      const copyNodes = nodes.map((n) => copies.get(n.id)!);
      const copyArrows = arrows.map((a) => copies.get(a.id) as LinearElement);
      const copyLabel = (id: string) => {
        const label = labelOf.get(id);
        return label ? (copies.get(label.id) as TextElement) : undefined;
      };
      layoutLevel(copyNodes, copyArrows, copyLabel, c.direction, c.ranker, origin, inCells);
      const found = {
        score: scoreLevel(copyNodes, copyArrows),
        crossings: crossingsOf(copyArrows),
        across: c.direction === 'LR' || c.direction === 'RL',
        laid: copies,
      };
      if (!best || better(rank(found), rank(best))) best = found;
    }
    for (const [id, laid] of best!.laid) Object.assign(byId.get(id)!, laid);
  }
  // (What was said of its tables is done)
  const { diagrams, rootDiagramId } = scene;
  return { diagrams, elements, rootDiagramId };
}

/** What a laid-out level looks like, to judge it by: where it'll read as tangled. */
export interface LevelReport {
  diagramId: string;
  title: string;
  shapes: number;
  connectors: number;
  /** Pairs of connectors whose lines cross. */
  crossings: Array<[string, string]>;
  /** Shapes with the most connectors, busiest first (more than 6 is a hub worth splitting). */
  busiest: Array<{ name: string; connectors: number }>;
  /** Shapes nothing connects to. */
  unconnected: string[];
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const cross = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** For each level of a laid-out scene: its size, crossing connectors, hubs and loose shapes. */
export function layoutReport(scene: MavisDrawScene): LevelReport[] {
  const labelOf = new Map<string, string>();
  for (const el of scene.elements) {
    if (el.type === 'text' && (el as TextElement).containerId && !el.isDeleted) {
      labelOf.set((el as TextElement).containerId!, (el as TextElement).text);
    }
  }
  const byId = new Map(scene.elements.map((el) => [el.id, el] as const));
  const nameOf = (id: string) => {
    const el = byId.get(id);
    if (el?.type === 'portal') return (el as PortalElement).label;
    return el && isFreeText(el) ? el.text : (labelOf.get(id) ?? id);
  };
  return scene.diagrams.map((d) => {
    const shapes = scene.elements.filter(
      (el) => el.diagramId === d.id && !el.isDeleted && NODE_TYPES.has(el.type),
    );
    const arrows = scene.elements.filter(
      (el): el is LinearElement =>
        el.diagramId === d.id && !el.isDeleted && (el.type === 'arrow' || el.type === 'line'),
    );
    const paths = arrows.map((a) => a.points.map(([x, y]) => ({ x: a.x + x, y: a.y + y })));
    const crossings: Array<[string, string]> = [];
    const between = (a: LinearElement) =>
      `${nameOf(a.startBinding?.elementId ?? '')} → ${nameOf(a.endBinding?.elementId ?? '')}`;
    for (let i = 0; i < arrows.length; i++) {
      for (let j = i + 1; j < arrows.length; j++) {
        if (pathsCross(paths[i], paths[j]))
          crossings.push([between(arrows[i]), between(arrows[j])]);
      }
    }
    const degree = new Map<string, number>();
    for (const a of arrows) {
      for (const id of [a.startBinding?.elementId, a.endBinding?.elementId]) {
        if (id) degree.set(id, (degree.get(id) ?? 0) + 1);
      }
    }
    return {
      diagramId: d.id,
      title: d.title,
      shapes: shapes.length,
      connectors: arrows.length,
      crossings,
      busiest: shapes
        .map((s) => ({ name: nameOf(s.id), connectors: degree.get(s.id) ?? 0 }))
        .filter((s) => s.connectors > 0)
        .sort((p, q) => q.connectors - p.connectors)
        .slice(0, 3),
      unconnected: shapes.filter((s) => !degree.has(s.id)).map((s) => nameOf(s.id)),
    };
  });
}
