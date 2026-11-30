import type {
  Diagram,
  LinearElement,
  MavisElement,
  Point,
  PortalElement,
  RectangleElement,
  StencilId,
  TextElement,
} from '@mavisdraw/types';
import { stencilById } from '@mavisdraw/export/library';
import type { MermaidGraph, MermaidNode, MermaidShape } from '@mavisdraw/compat';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { registerNewDiagram } from '../services/diagramSync';
import { flushPendingSaves } from '../services/saveTracker';
import { layoutGraph, type LayoutDirection } from '../layout/autoLayout';
import { makeLabel, connectElements } from '../editor/elementFactory';
import { measureText } from '../utils/fonts';
import { getBindingEdgePoint, labelInsets } from '../stores/elementBindings';
import { segmentCrossesRect } from '@mavisdraw/math';
import { colourNewShape } from '../editor/patternStyle';

/**
 * Turn a Mermaid flowchart into MavisDraw content inside the active diagram.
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
  width: number;
  height: number;
}

interface LevelEdge {
  from: string;
  to: string;
  labels: string[];
  /** For the layout only (a note beside what it's about): not drawn. */
  layoutOnly?: boolean;
  style: 'solid' | 'dotted' | 'thick';
  arrowStart: boolean;
  arrowEnd: boolean;
}

const PORTAL_SIZE = { width: 220, height: 130 };
const LABEL_FONT = 20;
/** Notes (free text beside what they're about) are smaller than labels. */
const NOTE_FONT = 16;

/** The element a node becomes: its own shape, or the one `nodeExtras` gives it. */
function elementTypeOf(node: { shape?: MermaidShape }, extras?: { type?: string }): string {
  return (
    extras?.type ??
    (node.shape === 'circle'
      ? 'ellipse'
      : node.shape === 'diamond'
        ? 'diamond'
        : node.shape === 'cylinder'
          ? 'cylinder'
          : 'rectangle')
  );
}

function nodeSize(
  node: MermaidNode,
  type: string,
  stencil?: StencilId,
): { width: number; height: number } {
  if (type === 'text') {
    const note = measureText(node.label, NOTE_FONT, 'hand-drawn', 1.25);
    return { width: Math.ceil(note.width) + 8, height: Math.ceil(note.height) + 8 };
  }
  const text = measureText(node.label, LABEL_FONT, 'hand-drawn', 1.25);
  let width = Math.min(300, Math.max(140, text.width + 48));
  let height = Math.max(70, text.height + 36);
  if (type === 'diamond') {
    width *= 1.45;
    height *= 1.45;
  } else if (type === 'ellipse') {
    const d = Math.max(width, height);
    width = d;
    height = d;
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
  nodeExtras?: (nodeId: string) =>
    | {
        type?: 'rectangle' | 'cylinder' | 'queue' | 'text';
        stencil?: StencilId;
        icon?: string;
        componentId?: string;
      }
    | undefined;
}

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
    add(sg.parent, { key: `sg:${sg.id}`, label: sg.title, kind: 'portal', ...PORTAL_SIZE });
  }
  for (const node of graph.nodes.values()) {
    const extras = options.nodeExtras?.(node.id);
    add(node.subgraph, {
      key: node.id,
      label: node.label,
      kind: 'node',
      shape: node.shape,
      ...nodeSize(node, elementTypeOf(node, extras), extras?.stencil),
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
    if (from === to) continue; // a link into its own container: nothing to draw here

    const levelEdges = edgesByLevel.get(level) ?? new Map<string, LevelEdge>();
    const key = `${from}→${to}`;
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
      });
    }
    edgesByLevel.set(level, levelEdges);
  }
  return { entitiesByLevel, edgesByLevel };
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
  const { positions, routes } = await layoutGraph(
    entities.map((e) => ({ id: e.key, width: e.width, height: e.height })),
    levelEdges.map((e) => ({
      from: e.from,
      to: e.to,
      labelled: e.labels.length > 0,
      // Room for the label between the shapes, so it never hides its arrow
      label: e.labels.length > 0 ? labelRoom(e.labels.join(', ')) : undefined,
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
      const portal: PortalElement = {
        ...(store.createElement('portal', diagramId, x, y, entity.width, entity.height) as PortalElement),
        ...options.portalExtras?.(sgId),
        id: target.id,
        label: entity.label,
        targetDiagramId: target.targetDiagramId,
      };
      elementFor.set(entity.key, portal);
      created.push(portal);
      continue;
    }

    const extras = options.nodeExtras?.(entity.key);
    if (extras?.type === 'text') {
      // A note: free text where the layout put it, not a component
      const base = store.createElement('text', diagramId, x, y, entity.width, entity.height);
      const note: TextElement = {
        ...(base as TextElement),
        text: entity.label,
        fontSize: NOTE_FONT,
        textAlign: 'left',
        verticalAlign: 'top',
        containerId: null,
      };
      elementFor.set(entity.key, note);
      created.push(note);
      continue;
    }
    const type = elementTypeOf(entity, extras) as
      | 'rectangle'
      | 'ellipse'
      | 'diamond'
      | 'cylinder'
      | 'queue';
    const shape = store.createElement(type, diagramId, x, y, entity.width, entity.height);
    if (extras?.icon) shape.icon = extras.icon;
    if (extras?.componentId) shape.componentId = extras.componentId;
    // A map's datastores, topics and outside systems in their colours
    if (extras) colourNewShape(shape, { type, stencil: extras.stencil });
    if (type === 'rectangle') {
      const rounded = entity.shape === 'round' || entity.shape === 'stadium';
      (shape as RectangleElement).roundness = rounded ? 16 : 0;
      if (extras?.stencil) (shape as RectangleElement).stencil = extras.stencil;
    }
    const label = makeLabel(diagramId, shape, entity.label, LABEL_FONT);
    shape.boundElements = [{ id: label.id, type: 'text' }];
    elementFor.set(entity.key, shape);
    created.push(shape, label);
  }

  const shapes = Array.from(elementFor.values());
  for (const [i, edge] of levelEdges.entries()) {
    if (edge.layoutOnly) continue;
    const from = elementFor.get(edge.from);
    const to = elementFor.get(edge.to);
    if (!from || !to) continue;
    const arrow = connectElements(diagramId, from, to, edge);
    const route = routes[i];
    if (route) {
      const others = shapes.filter((s) => s.id !== from.id && s.id !== to.id);
      bendAround(
        arrow,
        from,
        to,
        route.map((p) => ({ x: p.x + offsetX, y: p.y + offsetY })),
        others,
        edge.labels.length > 0,
      );
    }
    created.push(arrow);
    if (edge.labels.length > 0) {
      const label = makeLabel(diagramId, arrow, edge.labels.join(', '), 16);
      arrow.boundElements = [{ id: label.id, type: 'text' }];
      created.push(label);
    }
  }
  return { created, elementFor };
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** The room an arrow's label takes in the layout (its text, and a margin). */
function labelRoom(text: string): { width: number; height: number } {
  const size = measureText(text, 16, 'hand-drawn', 1.25);
  return { width: size.width + 26, height: size.height + 10 };
}

/**
 * A connector that spans more than one rank, or whose straight line would cut
 * through other shapes, follows the layout's route instead: around the shapes
 * in between, and through the room the layout kept for its label (on a
 * straight line the label would land on another's). A smooth curve through
 * its bends, each end leaving its shape towards the first bend (as a bent
 * connector does). A connector between neighbours stays straight.
 */
function bendAround(
  arrow: LinearElement,
  from: MavisElement,
  to: MavisElement,
  route: Point[],
  others: MavisElement[],
  labelled: boolean,
): void {
  const first = arrow.points[0];
  const last = arrow.points[arrow.points.length - 1];
  const start = { x: arrow.x + first[0], y: arrow.y + first[1] };
  const end = { x: arrow.x + last[0], y: arrow.y + last[1] };
  const crosses = (a: Point, b: Point) => others.some((s) => segmentCrossesRect(a, b, s, 8));
  const bends = route.slice(1, -1);
  // Neighbouring ranks: the start, the label's (or the middle's) point, the end
  const spansRanks = route.length > 3;
  // The room kept for its label is off the straight line: there, the label
  // would land where something else is
  const offLine = labelled && bends.some((p) => distanceToSegment(p, start, end) > 10);
  if (bends.length === 0 || (!spansRanks && !offLine && !crosses(start, end))) return;
  const s = getBindingEdgePoint(from, bends[0].x, bends[0].y, 4);
  const e = getBindingEdgePoint(to, bends[bends.length - 1].x, bends[bends.length - 1].y, 4);
  const path = [s, ...bends, e];
  arrow.x = s.x;
  arrow.y = s.y;
  arrow.points = path.map((p) => [p.x - s.x, p.y - s.y] as [number, number]);
  const xs = arrow.points.map((p) => p[0]);
  const ys = arrow.points.map((p) => p[1]);
  arrow.width = Math.max(...xs) - Math.min(...xs);
  arrow.height = Math.max(...ys) - Math.min(...ys);
  arrow.routingMode = 'curved';
}

/**
 * The top level of a Mermaid map, laid out as an import would lay it out,
 * without adding anything anywhere: a template's thumbnail.
 */
export async function previewMermaidGraph(
  graph: MermaidGraph,
  options: Pick<MermaidImportOptions, 'nodeExtras'> = {},
): Promise<MavisElement[]> {
  const { entitiesByLevel, edgesByLevel } = collectLevels(graph, options);
  const { created } = await buildLevel(
    graph,
    null,
    entitiesByLevel.get(null) ?? [],
    Array.from(edgesByLevel.get(null)?.values() ?? []),
    'preview',
    // Portals open nothing in a preview
    (sgId) => ({ id: `preview-${sgId}`, targetDiagramId: '' }),
    null,
    options,
  );
  return created;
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
