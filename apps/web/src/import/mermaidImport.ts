import type {
  ConnectorBinding,
  Diagram,
  LinearElement,
  MavisElement,
  Point,
  PortalElement,
  RectangleElement,
  StencilId,
  TableElement,
  TextElement,
  TextRun,
} from '@mavisdraw/types';
import {
  iconRoom,
  labelInsets,
  labelPadding,
  labelShare,
  stencilById,
} from '@mavisdraw/export/library';
import type {
  MermaidEdge,
  MermaidGraph,
  MermaidNode,
  MermaidShape,
  MermaidStyle,
} from '@mavisdraw/compat';
import {
  isTable,
  nameChange,
  nameRead,
  trackNamed,
  type ConnectionSide,
  BOX_CORNER,
  diagramLink,
  PORTAL_TITLE,
} from '@mavisdraw/math';
import { preferredFont, useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { registerNewDiagram } from '../services/diagramSync';
import { flushPendingSaves } from '../services/saveTracker';
import { labelSpots } from '../layout/labelSpots';
import { computeLayout, type LayoutDirection } from '../layout/autoLayout';
import { makeLabel, connectElements } from '../editor/elementFactory';
import { measureText } from '../utils/fonts';
import { wrappedTextSize } from '../utils/textLayout';
import { boundTextBox, reglueArrowEndpoints } from '../stores/elementBindings';
import { rightAngleEnds } from '@mavisdraw/export/right-angle';
import { colourDrawnShape, colourNewShape } from '../editor/patternStyle';
import { tableOf } from '../editor/cellPaste';
import { databaseTable } from '../editor/databaseTable';

/**
 * Turn a Mermaid flowchart (or a data model, whose entities are tables) into
 * MavisDraw content inside the active diagram.
 *
 * The twist that makes this more than a format converter: every `subgraph`
 * becomes a portal you can drill into, so a flat README diagram becomes a
 * navigable, multi-level map. Links that cross subgraph boundaries are drawn
 * at the lowest level where both ends are visible (between the portals or
 * nodes that contain them), and every level is auto-laid out.
 */

type Level = string | null; // subgraph id, null = the diagram we import into

interface Entity {
  key: string; // node id or `sg:<subgraph id>`
  label: string;
  kind: 'node' | 'portal';
  shape?: MermaidShape;
  /** A table's rows (`:::table`, as an exported map has them). */
  table?: TableElement;
  width: number;
  height: number;
}

interface LevelEdge {
  from: string;
  to: string;
  labels: string[];
  /** For the layout only (a note beside what it's about): not drawn. */
  layoutOnly?: boolean;
  /** Between two tables of a data model: how its ends are drawn, and the rows they're at. */
  heads?: MermaidEdge['heads'];
  rows?: MermaidEdge['rows'];
  /** Its one label's words with their formats, its ends when they aren't arrows, and its colours. */
  runs?: TextRun[];
  tips?: MermaidEdge['tips'];
  look?: MermaidStyle;
  style: 'solid' | 'dotted' | 'thick';
  arrowStart: boolean;
  arrowEnd: boolean;
}

const PORTAL_SIZE = { width: 220, height: 130 };
/** A card is as wide as its name needs, up to this. */
const WIDEST_CARD = 380;
/** Wide enough for its name on one line, between its icon and the way in. */
function cardSize(name: string): { width: number; height: number } {
  const { card, pad, icon, tile } = PORTAL_TITLE;
  const words = measureText(name, card.fontSize, 'sans-serif', 1.25, [{ text: name, bold: true }]);
  const wanted = Math.ceil(words.width) + 4 + pad * 4 + tile + icon;
  const { width, height } = PORTAL_SIZE;
  return { width: Math.min(WIDEST_CARD, Math.max(width, wanted)), height };
}
const LABEL_FONT = 20;
/** A box is widened for a long name (`GetOrCreatePersonsByDistinctIds`) up to this, not to break it. */
const WIDEST_WORD = 400;
/** How wide the longest word of a label is, when it's long enough to matter. */
function longestWord(label: string): number {
  const long = label.split(/\s+/).filter((word) => word.length > 18);
  if (long.length === 0) return 0;
  const widths = long.map((word) => measureText(word, LABEL_FONT, preferredFont(), 1.25).width);
  return Math.min(WIDEST_WORD, Math.ceil(Math.max(...widths)) + 1);
}
/** Notes (free text beside what they're about) are smaller than labels. */
const NOTE_FONT = 16;

/** The shapes that aren't boxes, as the elements they're drawn with. */
const ELEMENT_TYPES: Partial<Record<MermaidShape, string>> = {
  circle: 'ellipse',
  ellipse: 'ellipse',
  diamond: 'diamond',
  triangle: 'triangle',
  cylinder: 'cylinder',
  queue: 'queue',
  text: 'text',
  start: 'ellipse',
  stop: 'ellipse',
  choice: 'diamond',
};

/** The element a node becomes: its own shape, or the one `nodeExtras` gives it. */
const elementTypeOf = (node: { shape?: MermaidShape }, extras?: { type?: string }): string =>
  extras?.type ?? ELEMENT_TYPES[node.shape ?? 'rect'] ?? 'rectangle';

/** Signs, which have no words to be as large as. */
const SIGNS: Partial<Record<MermaidShape, { width: number; height: number }>> = {
  start: { width: 28, height: 28 },
  stop: { width: 32, height: 32 },
  choice: { width: 44, height: 44 },
  bar: { width: 100, height: 10 },
};
const INK = '#1e1e1e';

/** A node's (or a connector's) colours, over those it would have. */
function paint(el: MavisElement, look: MermaidStyle | undefined, thick = 0): void {
  if (!look) return;
  if (look.fill) {
    el.backgroundColor = look.fill === 'none' ? 'transparent' : look.fill;
    el.fillStyle = look.fill === 'none' ? 'none' : 'solid';
  }
  if (look.stroke) el.strokeColor = look.stroke;
  // (A thick connector's stays, unless it's said to be thicker)
  if (look.strokeWidth !== undefined) el.strokeWidth = Math.max(thick, look.strokeWidth);
  if (look.dashed !== undefined) el.strokeStyle = look.dashed ? 'dashed' : 'solid';
}

function nodeSize(
  node: MermaidNode,
  type: string,
  across: boolean,
  stencil?: StencilId,
  icon?: string,
): { width: number; height: number } {
  const sign = SIGNS[node.shape];
  // (A bar lies across the way things go)
  if (sign) return across ? { width: sign.height, height: sign.width } : sign;
  if (type === 'text') {
    const note = measureText(node.label, NOTE_FONT, preferredFont(), 1.25, node.runs);
    return { width: Math.ceil(note.width) + 8, height: Math.ceil(note.height) + 8 };
  }
  if (!node.label && labelShare(type) < 1) return { width: 48, height: 48 };
  // As wide as its words, or wrapped (sooner in a shape that holds fewer: it's larger for them)
  const share = labelShare(type);
  const room = share === 1 ? Math.max(252, longestWord(node.label)) : 170;
  const text = wrappedTextSize(node.label, room, LABEL_FONT, preferredFont(), 1.25, node.runs);
  let width = Math.max(140, text.width + 48);
  let height = Math.max(70, text.height + 36);
  if (share < 1) {
    const grown = type === 'ellipse' ? 1 : 1.45;
    width = Math.max(width * grown, (text.width + labelPadding(type) * 2 + 4) / share);
    height = Math.max(height * grown, (text.height + labelPadding(type) * 2) / share);
    if (node.shape === 'circle') width = height = Math.max(width, height);
  } else {
    // Room for a database's lid and base, a queue's ends or a pattern's glyph, besides the label
    const caps = labelInsets(type, width * 1.2, height * 1.5, stencil);
    width += caps.left + caps.right;
    height += caps.top + caps.bottom;
    // A pattern shape is never smaller than it's drawn in the library
    const own = type === 'rectangle' && stencilById(stencil)?.size;
    if (own) {
      width = Math.max(width, own.width);
      height = Math.max(height, own.height);
    }
    // Its icon goes beside its name
    const room = iconRoom({ type, x: 0, y: 0, width, height, icon, stencil });
    if (room > 0) width = Math.max(width, text.width + 48 + caps.left + caps.right + room);
  }
  return { width: Math.round(width), height: Math.round(height) };
}

/** Subgraph path from the top level down to (and including) `sg`. */
function ancestry(graph: MermaidGraph, sg: string | null): string[] {
  const path: string[] = [];
  let current = sg;
  while (current) {
    path.unshift(current);
    current = graph.subgraphs.get(current)?.parent ?? null;
  }
  return path;
}

/** Where an edge endpoint lives and what represents it at a given depth. */
function endpointPath(graph: MermaidGraph, id: string): { path: string[]; entity: string } {
  if (graph.subgraphs.has(id)) {
    const full = ancestry(graph, id);
    return { path: full.slice(0, -1), entity: `sg:${id}` };
  }
  const node = graph.nodes.get(id);
  return { path: ancestry(graph, node?.subgraph ?? null), entity: id };
}

function representative(
  info: { path: string[]; entity: string },
  depth: number,
): string {
  return info.path.length === depth ? info.entity : `sg:${info.path[depth]}`;
}

export interface MermaidImportResult {
  elements: number;
  diagrams: number;
  /** Subgraph id → the portal created for it. */
  portals: Map<string, string>;
}

export interface MermaidImportOptions {
  /** Extra fields for the portal of a subgraph (e.g. a link to its code). */
  portalExtras?: (subgraphId: string) => Partial<PortalElement> | undefined;
  /**
   * The shape and icon for a node (e.g. a repo map's datastores), the
   * component it shows (shapes for one thing on several levels are one
   * component), or `type: 'text'` for a note: free text, not a shape.
   */
  nodeExtras?: (nodeId: string) => NodeExtras | undefined;
}

export interface NodeExtras {
  /** What the level is about (it stands out), what it offers, and what it works with there. */
  part?: 'self' | 'offer' | 'neighbour';
  /** The subgraph whose level its link opens. */
  opens?: string;
  type?: 'rectangle' | 'cylinder' | 'queue' | 'text';
  stencil?: StencilId;
  icon?: string;
  componentId?: string;
}

/**
 * What a node is drawn as, besides what Mermaid says: what the caller knows
 * of it, or the pattern its class names (`orders:::topic`, as an exported map
 * has). A decision stays one, whatever its class.
 */
function extrasOf(
  node: MermaidNode | undefined,
  options: MermaidImportOptions,
): NodeExtras | undefined {
  if (!node) return undefined;
  const known = options.nodeExtras?.(node.id);
  if (known || node.shape === 'diamond') return known;
  if (node.className === 'queue') return { type: 'queue' };
  if (node.className !== 'sticky-note' && stencilById(node.className)) {
    return { type: 'rectangle', stencil: node.className as StencilId };
  }
  const stencil = node.stencil ?? MERMAID_STENCILS[node.shape];
  return stencil ? { type: 'rectangle', stencil } : undefined;
}

/** Mermaid's own shapes drawn as the general shape they are. */
const MERMAID_STENCILS: Partial<Record<MermaidShape, StencilId>> = {
  stadium: 'pill',
  subroutine: 'subprocess',
  hexagon: 'hexagon',
  parallelogram: 'parallelogram',
  trapezoid: 'trapezoid',
};

/** The things on each level of a Mermaid map, and the links between them. */
function collectLevels(
  graph: MermaidGraph,
  options: MermaidImportOptions = {},
): {
  entitiesByLevel: Map<Level, Entity[]>;
  edgesByLevel: Map<Level, Map<string, LevelEdge>>;
} {
  const entitiesByLevel = new Map<Level, Entity[]>();
  const add = (level: Level, entity: Entity) => {
    const list = entitiesByLevel.get(level) ?? [];
    list.push(entity);
    entitiesByLevel.set(level, list);
  };
  for (const sg of graph.subgraphs.values()) {
    add(sg.parent, { key: `sg:${sg.id}`, label: sg.title, kind: 'portal', ...cardSize(sg.title) });
  }
  for (const node of graph.nodes.values()) {
    const extras = extrasOf(node, options);
    if (node.fields) {
      const table = databaseTable(node.label, node.fields);
      const { width, height } = table;
      add(node.subgraph, { key: node.id, label: node.label, kind: 'node', table, width, height });
      continue;
    }
    if (node.className === 'table') {
      const cells = node.label.split('\n').map((row) => row.split('|'));
      const wide = Math.max(...cells.map((row) => row.length));
      const words = cells.map((row) =>
        Array.from({ length: wide }, (_, i) => ({ text: (row[i] ?? '').trim() })),
      );
      const table = tableOf(words, { x: 0, y: 0 });
      const { width, height } = table;
      add(node.subgraph, { key: node.id, label: node.label, kind: 'node', table, width, height });
      continue;
    }
    add(node.subgraph, {
      key: node.id,
      label: node.label,
      kind: 'node',
      shape: node.shape,
      ...nodeSize(
        node,
        elementTypeOf(node, extras),
        /LR|RL/.test(
          (node.subgraph && graph.subgraphs.get(node.subgraph)?.direction) || graph.direction,
        ),
        extras?.stencil,
        extras?.icon ?? node.icon,
      ),
    });
  }

  // Edges, lifted to the lowest common level and de-duplicated
  const edgesByLevel = new Map<Level, Map<string, LevelEdge>>();
  for (const edge of graph.edges) {
    const a = endpointPath(graph, edge.from);
    const b = endpointPath(graph, edge.to);
    let depth = 0;
    while (depth < a.path.length && depth < b.path.length && a.path[depth] === b.path[depth]) depth++;
    const level: Level = depth === 0 ? null : a.path[depth - 1];
    const from = representative(a, depth);
    const to = representative(b, depth);
    // A link into its own container: nothing to draw here
    const own = from === edge.from && to === edge.to;
    if (from === to && !own) continue;

    const levelEdges = edgesByLevel.get(level) ?? new Map<string, LevelEdge>();
    // (Each relationship between two tables is one of its own)
    const key = `${from}→${to}${own && (edge.heads || edge.rows) ? `#${levelEdges.size}` : ''}`;
    const existing = levelEdges.get(key);
    if (existing) {
      if (edge.label && !existing.labels.includes(edge.label)) existing.labels.push(edge.label);
      // Drawn if any of the edges it stands for is
      if (!edge.layoutOnly) existing.layoutOnly = false;
    } else {
      levelEdges.set(key, {
        from,
        to,
        labels: edge.label ? [edge.label] : [],
        ...(edge.layoutOnly ? { layoutOnly: true } : {}),
        style: edge.style,
        arrowStart: edge.arrowStart,
        arrowEnd: edge.arrowEnd,
        ...(edge.heads ? { heads: edge.heads } : {}),
        ...(own && edge.rows ? { rows: edge.rows } : {}),
        ...(edge.runs ? { runs: edge.runs } : {}),
        ...(edge.tips ? { tips: edge.tips } : {}),
        ...(edge.look ? { look: edge.look } : {}),
      });
    }
    edgesByLevel.set(level, levelEdges);
  }
  return { entitiesByLevel, edgesByLevel };
}

/** Between two connectors on a box's side, so each can be followed. */
const LINK_PITCH = 22;
const TALLEST = 420;

/** Boxes that many connectors arrive at (or leave) are longer on that side, to tell them apart. */
function roomForLinks(
  entities: Entity[],
  edges: LevelEdge[],
  direction: LayoutDirection,
  typeOf: (key: string) => string,
): void {
  const across = direction === 'LR' || direction === 'RL';
  const [leaving, arriving] = [new Map<string, number>(), new Map<string, number>()];
  for (const { from, to, layoutOnly } of edges) {
    if (layoutOnly || from === to) continue;
    leaving.set(from, (leaving.get(from) ?? 0) + 1);
    arriving.set(to, (arriving.get(to) ?? 0) + 1);
  }
  for (const entity of entities) {
    if (entity.table || (entity.kind === 'node' && typeOf(entity.key) !== 'rectangle')) continue;
    const most = Math.max(leaving.get(entity.key) ?? 0, arriving.get(entity.key) ?? 0);
    if (most < 3) continue;
    const wanted = Math.min(TALLEST, (most + 1) * LINK_PITCH);
    if (across) entity.height = Math.max(entity.height, wanted);
    else entity.width = Math.max(entity.width, wanted);
  }
}

/**
 * One level's shapes, labels and connectors, laid out (nothing is added to
 * the store). `portalFor` gives a subgraph's portal its id and the diagram
 * it opens; `at`, when given, centres the level on it.
 */
async function buildLevel(
  graph: MermaidGraph,
  level: Level,
  entities: Entity[],
  levelEdges: LevelEdge[],
  diagramId: string,
  portalFor: (subgraphId: string) => { id: string; targetDiagramId: string },
  at: Point | null,
  options: MermaidImportOptions,
): Promise<{ created: MavisElement[]; elementFor: Map<string, MavisElement> }> {
  const store = useElementsStore.getState();
  const direction: LayoutDirection =
    (level ? graph.subgraphs.get(level)?.direction : null) ?? graph.direction;
  roomForLinks(entities, levelEdges, direction, (key) => {
    const node = graph.nodes.get(key);
    return elementTypeOf(node ?? {}, extrasOf(node, options));
  });
  const positions = await computeLayout(
    entities.map((e) => ({ id: e.key, width: e.width, height: e.height })),
    levelEdges.map((e) => ({
      from: e.from,
      to: e.to,
      labelled: e.labels.length > 0,
      // Room for the label between the shapes, so it never hides its arrow
      label: e.labels.length > 0 ? labelRoom(e.labels.join(', '), !!e.heads) : undefined,
    })),
    direction,
  );

  let offsetX = 0;
  let offsetY = 0;
  if (at) {
    let maxX = 0;
    let maxY = 0;
    for (const e of entities) {
      const p = positions.get(e.key)!;
      maxX = Math.max(maxX, p.x + e.width);
      maxY = Math.max(maxY, p.y + e.height);
    }
    offsetX = at.x - maxX / 2;
    offsetY = at.y - maxY / 2;
  }

  const created: MavisElement[] = [];
  const elementFor = new Map<string, MavisElement>();
  for (const entity of entities) {
    const p = positions.get(entity.key)!;
    const x = Math.round(p.x + offsetX);
    const y = Math.round(p.y + offsetY);

    if (entity.kind === 'portal') {
      const sgId = entity.key.slice(3);
      const target = portalFor(sgId);
      const card: PortalElement = {
        ...(store.createElement('portal', diagramId, x, y, entity.width, entity.height) as PortalElement),
        ...options.portalExtras?.(sgId),
        id: target.id,
        label: entity.label,
        targetDiagramId: target.targetDiagramId,
      };
      colourNewShape(card, { type: 'portal' });
      const { style: look, runs } = graph.subgraphs.get(sgId) ?? {};
      paint(card, look && { ...look, stroke: look.stroke ?? look.color });
      const named = { ...card, ...nameRead(card, { text: entity.label, runs }) } as PortalElement;
      const inked = look?.color ? nameChange(named, { strokeColor: look.color }) : {};
      const portal = { ...named, ...inked } as PortalElement;
      elementFor.set(entity.key, portal);
      created.push(portal);
      continue;
    }

    if (entity.table) {
      const link = graph.nodes.get(entity.key)?.link;
      const table = { ...entity.table, diagramId, x, y, ...(link ? { link } : {}) };
      elementFor.set(entity.key, table);
      created.push(table);
      continue;
    }
    const node = graph.nodes.get(entity.key);
    const extras = extrasOf(node, options);
    const type = elementTypeOf(entity, extras) as
      | 'rectangle'
      | 'ellipse'
      | 'diamond'
      | 'triangle'
      | 'cylinder'
      | 'queue'
      | 'text';
    if (type === 'text') {
      // A note: free text where the layout put it, not a component
      const base = store.createElement('text', diagramId, x, y, entity.width, entity.height);
      const note: TextElement = {
        ...(base as TextElement),
        text: entity.label,
        ...(node?.runs ? { runs: node.runs } : {}),
        ...(node?.style?.color ? { strokeColor: node.style.color } : {}),
        fontSize: NOTE_FONT,
        textAlign: 'left',
        verticalAlign: 'top',
        containerId: null,
      };
      elementFor.set(entity.key, note);
      created.push(note);
      continue;
    }
    const shape = store.createElement(type, diagramId, x, y, entity.width, entity.height);
    const icon = extras?.icon ?? node?.icon;
    if (icon) shape.icon = icon;
    if (node?.link) shape.link = node.link;
    if (extras?.opens) shape.link = diagramLink(portalFor(extras.opens).targetDiagramId);
    if (extras?.componentId) shape.componentId = extras.componentId;
    // Databases, topics and outside systems in their colours
    if (extras?.part && type === 'rectangle' && !extras.stencil) {
      // The level's own, as its card is; the rest of the map, in grey
      colourNewShape(
        shape,
        extras.part === 'neighbour' ? { kind: 'external' } : { type: 'portal' },
      );
      if (extras.part === 'self') shape.strokeWidth = 2.5;
    } else if (extras) colourNewShape(shape, { type, stencil: extras.stencil });
    else colourDrawnShape(shape);
    if (type === 'rectangle') {
      const rounded = entity.shape === 'round' || entity.shape === 'stadium';
      (shape as RectangleElement).roundness = rounded ? 20 : BOX_CORNER;
      if (extras?.stencil) (shape as RectangleElement).stencil = extras.stencil;
    }
    if (entity.shape === 'start' || entity.shape === 'bar') paint(shape, { fill: INK });
    if (entity.shape === 'stop') shape.strokeWidth = 6;
    if (entity.shape === 'bar') (shape as RectangleElement).roundness = 0;
    paint(shape, node?.style);
    elementFor.set(entity.key, shape);
    created.push(shape);
    if (!entity.label) continue;
    const runs = extras?.part === 'self' ? [{ text: entity.label, bold: true }] : node?.runs;
    const label = makeLabel(diagramId, shape, entity.label, LABEL_FONT, runs);
    if (node?.style?.color) label.strokeColor = node.style.color;
    shape.boundElements = [{ id: label.id, type: 'text' }];
    created.push(label);
  }

  // Connectors at right angles (as Tidy up and an imported map's): between
  // the sides that face each other, several on one side spread along it
  const drawn = levelEdges.filter(
    (e) => !e.layoutOnly && elementFor.has(e.from) && elementFor.has(e.to),
  );
  const rowOf = (key: string, name: string | null | undefined, axis?: 'row') => {
    const table = elementFor.get(key);
    return (name && isTable(table) && trackNamed(table, name, axis)) || undefined;
  };
  const tracks = drawn.map((e) => {
    const axis = e.heads && 'row';
    return [rowOf(e.from, e.rows?.[0], axis), rowOf(e.to, e.rows?.[1], axis)];
  });
  const ends = rightAngleEnds(
    Array.from(elementFor.values()).map((el) => ({
      id: el.id,
      x: el.x,
      y: el.y,
      width: el.width,
      height: el.height,
      ...(isTable(el) ? { table: el } : {}),
    })),
    drawn.map((e, i) => ({
      from: elementFor.get(e.from)!.id,
      to: elementFor.get(e.to)!.id,
      fromTrack: tracks[i][0],
      toTrack: tracks[i][1],
      label: e.labels.length > 0 ? labelRoom(e.labels.join(', '), !!e.heads) : undefined,
    })),
    direction,
  );
  const arrows: string[] = [];
  /** The sides of each shape that connectors to others are on, for those to itself. */
  const taken = new Map<string, ConnectionSide[]>();
  drawn.forEach((edge, i) => {
    const sides = [
      [edge.from, ends[i].fromSide],
      [edge.to, ends[i].toSide],
    ] as const;
    if (edge.from === edge.to) return;
    for (const [key, side] of sides) taken.set(key, [...(taken.get(key) ?? []), side]);
  });
  drawn.forEach((edge, i) => {
    const arrow = connectElements(
      diagramId,
      elementFor.get(edge.from)!,
      elementFor.get(edge.to)!,
      edge,
    );
    arrow.routingMode = 'elbow';
    // Its own choice of straight or around would undo the right angles
    arrow.autoRoute = false;
    const { startAnchor, endAnchor, turns } = ends[i];
    if (turns) arrow.elbowTurns = turns;
    const [fromTrack, toTrack] = tracks[i];
    // (How many there are is said right at the table)
    const gap = edge.heads ? { gap: 0 } : {};
    let start: Pin = startAnchor && {
      anchor: startAnchor,
      ...(fromTrack && { track: fromTrack }),
    };
    let end: Pin = endAnchor && { anchor: endAnchor, ...(toTrack && { track: toTrack }) };
    if (edge.from === edge.to && !(fromTrack && toTrack)) {
      const sides = taken.get(edge.from) ?? [];
      taken.set(edge.from, sides);
      [start, end] = loopEnds(elementFor.get(edge.from)!, edge.labels.join(', '), sides);
    }
    arrow.startBinding = { ...arrow.startBinding!, ...gap, ...start };
    arrow.endBinding = { ...arrow.endBinding!, ...gap, ...end };
    const heads = edge.heads ?? edge.tips;
    if (heads) [arrow.startArrowhead, arrow.endArrowhead] = heads;
    // (A line's fill is for the room under its curve: nothing here)
    paint(arrow, { ...edge.look, fill: undefined }, edge.style === 'thick' ? arrow.strokeWidth : 0);
    arrows.push(arrow.id);
    created.push(arrow);
    if (edge.labels.length > 0) {
      const runs = edge.labels.length === 1 ? edge.runs : undefined;
      const label = makeLabel(diagramId, arrow, edge.labels.join(', '), 16, runs);
      if (edge.look?.color) label.strokeColor = edge.look.color;
      arrow.boundElements = [{ id: label.id, type: 'text' }];
      created.push(label);
    }
  });
  // Each end onto its shape's side, now that every shape is there
  const byId = new Map(created.map((el) => [el.id, el]));
  for (const id of arrows) reglueArrowEndpoints(byId, id);
  const spots = labelSpots(
    arrows.map((id) => byId.get(id) as LinearElement),
    byId,
  );
  for (const [id, labelPosition] of spots) {
    const slid = { ...(byId.get(id) as LinearElement), labelPosition };
    byId.set(id, slid);
    // (and where its words are kept, so nothing's left to put right later)
    for (const { id: words } of slid.boundElements) {
      const label = byId.get(words);
      if (label?.type === 'text') byId.set(words, { ...label, ...boundTextBox(slid, label) });
    }
  }
  return {
    created: created.map((el) => byId.get(el.id)!),
    elementFor: new Map(Array.from(elementFor, ([key, el]) => [key, byId.get(el.id)!])),
  };
}

/**
 * The room an arrow's label takes in the layout (its text, and a margin).
 * `heads`: and its ends say how many there are, which it's not to cover.
 */
function labelRoom(text: string, heads: boolean): { width: number; height: number } {
  const size = measureText(text, 16, preferredFont(), 1.25);
  const beside = heads ? Math.min(100, size.width + 20) : 0;
  return { width: size.width + 26 + beside, height: size.height + 10 };
}

/** Where an end is held to its shape, when it's not just wherever faces the other. */
type Pin = Pick<ConnectorBinding, 'anchor' | 'track' | 'fixed'> | undefined;

/** The sides a connector from a shape to itself may be on: its label has most room below. */
const LOOP_SIDES = ['bottom', 'top', 'right', 'left'] as const;
/** Between where one leaves and comes back, as far as the shape's side allows. */
const LOOP = 70;

/**
 * Where a connector from a shape to itself leaves it and comes back: both on
 * the side with the fewest others (`taken`: the sides those are on).
 */
function loopEnds(shape: MavisElement, label: string, taken: ConnectionSide[]): [Pin, Pin] {
  const others = (side: ConnectionSide) => taken.filter((t) => t === side).length;
  const side = LOOP_SIDES.reduce((best, s) => (others(s) < others(best) ? s : best));
  taken.push(side);
  const across = side === 'top' || side === 'bottom';
  const words = across && label ? labelRoom(label, false).width : 0;
  const half = Math.min(0.4, Math.max(LOOP, words) / 2 / (across ? shape.width : shape.height));
  const far = side === 'bottom' || side === 'right' ? 1 : 0;
  const at = (along: number): Pin => ({
    anchor: across ? [along, far] : [far, along],
    fixed: true,
  });
  return [at(0.5 - half), at(0.5 + half)];
}

/**
 * The top level of a Mermaid map, laid out as an import would lay it out,
 * without adding anything anywhere: a template's thumbnail.
 */
export async function previewMermaidGraph(
  graph: MermaidGraph,
  options: Pick<MermaidImportOptions, 'nodeExtras'> = {},
): Promise<{ elements: MavisElement[]; contentsOf: (diagramId: string) => string[] }> {
  const { entitiesByLevel, edgesByLevel } = collectLevels(graph, options);
  const { created } = await buildLevel(
    graph,
    null,
    entitiesByLevel.get(null) ?? [],
    Array.from(edgesByLevel.get(null)?.values() ?? []),
    'preview',
    // Portals open nothing in a preview, but their cards say what's inside
    (sgId) => ({ id: `preview-${sgId}`, targetDiagramId: sgId }),
    null,
    options,
  );
  return {
    elements: created,
    contentsOf: (sgId) => (entitiesByLevel.get(sgId) ?? []).map((entity) => entity.label),
  };
}

export async function importMermaidGraph(
  graph: MermaidGraph,
  at: Point,
  options: MermaidImportOptions = {},
): Promise<MermaidImportResult> {
  const diagramStore = useDiagramStore.getState();
  const store = useElementsStore.getState();
  const rootDiagramId = diagramStore.activeDiagramId;
  const { entitiesByLevel, edgesByLevel } = collectLevels(graph, options);

  // ── Diagrams: one child per subgraph, parents first ───────────────
  const diagramFor = new Map<Level, string>([[null, rootDiagramId]]);
  const portalIdFor = new Map<string, string>(); // subgraph id → portal element id
  const createdDiagrams: Diagram[] = [];
  for (const sg of graph.subgraphs.values()) {
    const parentDiagramId = diagramFor.get(sg.parent)!;
    const portalId = store.createElement('portal', parentDiagramId, 0, 0, 1, 1).id;
    portalIdFor.set(sg.id, portalId);
    const diagram = useDiagramStore.getState().createDiagram(parentDiagramId, portalId, sg.title);
    diagramFor.set(sg.id, diagram.id);
    createdDiagrams.push(diagram);
  }

  // ── Build elements level by level ─────────────────────────────────
  // Root content lands centred on the cursor; nested levels start at the origin
  const created: MavisElement[] = [];
  const rootIds: string[] = [];
  for (const [level, entities] of entitiesByLevel) {
    const built = await buildLevel(
      graph,
      level,
      entities,
      Array.from(edgesByLevel.get(level)?.values() ?? []),
      diagramFor.get(level)!,
      (sgId) => ({ id: portalIdFor.get(sgId)!, targetDiagramId: diagramFor.get(sgId)! }),
      level === null ? at : null,
      options,
    );
    created.push(...built.created);
    if (level === null) {
      for (const el of built.elementFor.values()) rootIds.push(el.id);
    }
  }

  // ── Commit as one undo step ──────────────────────────────────────
  store.pushHistory();
  useElementsStore.setState((prev) => {
    const next = new Map(prev.elements);
    for (const el of created) next.set(el.id, el);
    return { elements: next };
  });
  for (const diagram of createdDiagrams) {
    registerNewDiagram(useDiagramStore.getState().diagrams.get(diagram.id) ?? diagram);
  }
  useSelectionStore.getState().selectMultiple(rootIds);
  // Levels made in bulk (a map from code, a template) are saved now, not
  // after the usual pause: the open level syncs live, the rest wait for it
  flushPendingSaves().catch(() => {});

  return { elements: created.length, diagrams: createdDiagrams.length, portals: new Map(portalIdFor) };
}
