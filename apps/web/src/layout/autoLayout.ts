import type { LinearElement, MavisElement, Point, TextElement } from '@mavisdraw/types';
import { rightAngleEnds, type LaidBox } from '@mavisdraw/export/right-angle';
import { CONNECTOR_LABEL_WIDTH, frameOfEach, isFrame, isTable, tableOfEach } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import { labelSpots } from './labelSpots';
import { packRows } from './packRows';
import { wrappedTextSize } from '../utils/textLayout';
import { isNote } from '../editor/notes';

export type LayoutDirection = 'TB' | 'BT' | 'LR' | 'RL';

export interface LayoutNode {
  id: string;
  width: number;
  height: number;
}

export interface LayoutEdge {
  from: string;
  to: string;
  /** Labelled edges get more room between ranks. */
  labelled?: boolean;
  /** The label's size, when known: the layout leaves that much room for it. */
  label?: { width: number; height: number };
}

/**
 * Layered (Sugiyama) layout via dagre, loaded on first use so it never
 * weighs down the editor bundle. Returns top-left positions with the
 * layout's bounding box starting at (0, 0).
 */
export async function computeLayout(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  direction: LayoutDirection = 'TB',
): Promise<Map<string, Point>> {
  const result = new Map<string, Point>();
  if (nodes.length === 0) return result;

  const dagreModule = await import('@dagrejs/dagre');
  const dagre = (dagreModule as unknown as { default?: typeof dagreModule }).default ?? dagreModule;

  // Labels whose size is known get their own room (dagre places them on a
  // rank of their own between the nodes); otherwise ranks are just further apart
  const sized = edges.some((e) => e.label);
  const anyLabels = edges.some((e) => e.labelled);
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({
    rankdir: direction,
    nodesep: 60,
    ranksep: sized ? 70 : anyLabels ? 110 : 80,
    edgesep: 30,
    marginx: 0,
    marginy: 0,
  });
  g.setDefaultEdgeLabel(() => ({}));

  const ids = new Set(nodes.map((n) => n.id));
  for (const n of nodes) g.setNode(n.id, { width: n.width, height: n.height });
  edges.forEach((e, i) => {
    if (!ids.has(e.from) || !ids.has(e.to) || e.from === e.to) return;
    g.setEdge(
      e.from,
      e.to,
      e.label ? { width: e.label.width, height: e.label.height, labelpos: 'c' } : {},
      `e${i}`,
    );
  });

  dagre.layout(g);

  for (const n of nodes) {
    const laid = g.node(n.id) as { x: number; y: number };
    result.set(n.id, { x: laid.x - n.width / 2, y: laid.y - n.height / 2 });
  }

  // Groups not joined to one another come out side by side across the flow:
  // many make a strip too long to see, so those go in rows
  const labels = g.edges().map((e) => ({ v: e.v, ...(g.edge(e) as Partial<Placed>) }));
  const groups = dagre.graphlib.alg.components(g).map((ids) => {
    const within = new Set(ids);
    const boxes = [
      ...nodes.filter((n) => within.has(n.id)).map((n) => ({ ...n, ...result.get(n.id)! })),
      // (A label can be wider than the shapes it's between)
      ...labels.flatMap(({ v, x, y, width = 0, height = 0 }) =>
        within.has(v) && x !== undefined && y !== undefined
          ? [{ x: x - width / 2, y: y - height / 2, width, height }]
          : [],
      ),
    ];
    return { ids, ...boundsOf(boxes) };
  });
  const whole = boundsOf(groups);
  const rows = packRows(groups, whole);
  groups.forEach((group, i) => {
    const to = rows ? rows[i] : { x: group.x - whole.x, y: group.y - whole.y };
    for (const id of group.ids) {
      const p = result.get(id)!;
      result.set(id, { x: p.x - group.x + to.x, y: p.y - group.y + to.y });
    }
  });

  // From (0, 0), as far as the shapes go
  const minX = Math.min(...Array.from(result.values(), (p) => p.x));
  const minY = Math.min(...Array.from(result.values(), (p) => p.y));
  for (const [id, p] of result) result.set(id, { x: p.x - minX, y: p.y - minY });
  return result;
}

function boundsOf(boxes: Omit<Placed, 'id'>[]): Omit<Placed, 'id'> {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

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

/**
 * Guess the flow direction of an existing diagram from its connectors:
 * left to right unless most of them clearly run up or down.
 */
function inferDirection(
  nodes: Map<string, MavisElement>,
  arrows: LinearElement[],
): LayoutDirection {
  let horizontal = 0;
  let vertical = 0;
  for (const a of arrows) {
    const from = nodes.get(a.startBinding!.elementId)!;
    const to = nodes.get(a.endBinding!.elementId)!;
    const dx = to.x + to.width / 2 - (from.x + from.width / 2);
    const dy = to.y + to.height / 2 - (from.y + from.height / 2);
    // A diagonal one counts as across
    if (Math.abs(dx) >= Math.abs(dy)) horizontal += dx >= 0 ? 1 : -1;
    else vertical += dy >= 0 ? 1 : -1;
  }
  // Across unless it clearly runs up and down: a system's data moves across
  if (Math.abs(vertical) > 2 * Math.abs(horizontal)) return vertical >= 0 ? 'TB' : 'BT';
  return horizontal >= 0 ? 'LR' : 'RL';
}

/** Space between a connector's label and the shapes at its ends. */
const LABEL_MARGIN = 24;

/** How much room a connector's label takes as it's drawn (undefined without one). */
function labelSize(
  connector: LinearElement,
  elements: Map<string, MavisElement>,
): { width: number; height: number } | undefined {
  for (const bound of connector.boundElements) {
    const label = elements.get(bound.id) as TextElement | undefined;
    if (label?.type !== 'text' || label.isDeleted || !label.text.trim()) continue;
    const size = wrappedTextSize(
      label.text,
      CONNECTOR_LABEL_WIDTH,
      label.fontSize,
      label.fontFamily,
      label.lineHeight,
      label.runs,
    );
    return { width: size.width + LABEL_MARGIN, height: size.height + LABEL_MARGIN / 2 };
  }
  return undefined;
}

/** The sticky notes and tables no connector is attached to (nor to what's in their cells). */
function looseOnes(
  nodes: Map<string, MavisElement>,
  all: Map<string, MavisElement>,
  tableOf: Map<string, string>,
): MavisElement[] {
  const notes = Array.from(nodes.values()).filter((el) => isNote(el) || isTable(el));
  if (notes.length === 0) return notes;
  const joined = new Set<string>();
  for (const el of all.values()) {
    if (el.isDeleted || (el.type !== 'arrow' && el.type !== 'line')) continue;
    const ends = [el.startBinding, el.endBinding].flatMap((b) => (b ? [b.elementId] : []));
    const [from, to] = ends.map((id) => tableOf.get(id) ?? id);
    if (from !== to) for (const id of [from, to]) if (id) joined.add(id);
  }
  return notes.filter((n) => !joined.has(n.id));
}

/** Space left between the laid-out shapes and what's moved out of their way. */
const ASIDE_GAP = 60;

type Placed = Pick<LaidBox, 'id' | 'x' | 'y' | 'width' | 'height'>;

/** Moves the notes the new layout landed on below it, together, as they were arranged. */
function clearOf(
  laid: Placed[],
  notes: Placed[],
): { id: string; changes: { x: number; y: number } }[] {
  const covered = notes.filter((n) =>
    laid.some(
      (b) =>
        n.x < b.x + b.width && b.x < n.x + n.width && n.y < b.y + b.height && b.y < n.y + n.height,
    ),
  );
  if (covered.length === 0) return [];
  const left = Math.min(...laid.map((b) => b.x));
  const bottom = Math.max(
    ...laid.map((b) => b.y + b.height),
    // …and clear of the notes that stay
    ...notes.filter((n) => !covered.includes(n)).map((n) => n.y + n.height),
  );
  const dx = left - Math.min(...covered.map((n) => n.x));
  const dy = bottom + ASIDE_GAP - Math.min(...covered.map((n) => n.y));
  return covered.map((n) => ({ id: n.id, changes: { x: n.x + dx, y: n.y + dy } }));
}

/** Room between a frame's edge and what's laid out in it. */
const FRAME_PADDING = 40;

/**
 * Lays out nodes and, as one block each, the frames they're in: a frame's
 * own contents first, then the frame round them, then what it stands
 * beside. Positions come back relative to the top left of the whole.
 */
async function layoutInFrames(
  nodes: Map<string, MavisElement>,
  frames: Map<string, MavisElement>,
  /** What else is in a frame (text, loose notes): kept where it is in it. */
  loose: MavisElement[],
  parentOf: Map<string, string>,
  arrows: LinearElement[],
  all: Map<string, MavisElement>,
  direction: LayoutDirection,
): Promise<Placed[]> {
  const placed = new Map<string, Placed>();
  /** The item of `parent` that holds `id` (itself, or the frame it's somewhere in). */
  const itemIn = (id: string, parent: string | undefined): string | null => {
    let at: string | undefined = id;
    while (at !== undefined) {
      const up = parentOf.get(at);
      if (up === parent) return at;
      at = up;
    }
    return null;
  };
  const shift = (id: string, dx: number, dy: number) => {
    const box = placed.get(id)!;
    placed.set(id, { ...box, x: box.x + dx, y: box.y + dy });
    if (!frames.has(id)) return;
    for (const child of placed.keys()) if (parentOf.get(child) === id) shift(child, dx, dy);
  };

  const layout = async (parent: string | undefined): Promise<void> => {
    const items: LayoutNode[] = [];
    for (const [id, n] of nodes) {
      if (parentOf.get(id) !== parent) continue;
      placed.set(id, { id, x: 0, y: 0, width: n.width, height: n.height });
      items.push({ id, width: n.width, height: n.height });
    }
    for (const id of frames.keys()) {
      if (parentOf.get(id) !== parent) continue;
      await layout(id);
      const { width, height } = placed.get(id)!;
      items.push({ id, width, height });
    }
    const edges = arrows.flatMap((a): LayoutEdge[] => {
      const from = itemIn(a.startBinding!.elementId, parent);
      const to = itemIn(a.endBinding!.elementId, parent);
      return from && to && from !== to ? [{ from, to, label: labelSize(a, all) }] : [];
    });
    for (const [id, at] of await computeLayout(items, edges, direction)) shift(id, at.x, at.y);

    const frame = parent === undefined ? undefined : frames.get(parent);
    if (!frame) return;
    const others = loose
      .filter((el) => parentOf.get(el.id) === frame.id)
      .map(({ id, x, y, width, height }) => ({
        id,
        x: x - frame.x,
        y: y - frame.y,
        width,
        height,
      }));
    if (items.length === 0) {
      // Nothing to lay out in it: it goes as it is
      for (const el of others) placed.set(el.id, el);
      placed.set(frame.id, {
        id: frame.id,
        x: 0,
        y: 0,
        width: frame.width,
        height: frame.height,
      });
      return;
    }
    // Below what stays above it (a heading), and round everything
    const boxes = items.map((n) => placed.get(n.id)!);
    const firstNode = Math.min(
      ...[...nodes.values(), ...frames.values()]
        .filter((n) => parentOf.get(n.id) === frame.id)
        .map((n) => n.y - frame.y),
    );
    const top = Math.max(
      FRAME_PADDING,
      ...others.filter((o) => o.y + o.height <= firstNode).map((o) => o.y + o.height + 20),
    );
    for (const b of boxes) shift(b.id, FRAME_PADDING, top);
    const laid = items.map((n) => placed.get(n.id)!);
    const moved = new Map(clearOf(laid, others).map((m) => [m.id, m.changes]));
    for (const el of others) placed.set(el.id, { ...el, ...moved.get(el.id) });
    const inside = [...laid, ...others.map((el) => placed.get(el.id)!)];
    placed.set(frame.id, {
      id: frame.id,
      x: 0,
      y: 0,
      width: Math.max(...inside.map((b) => b.x + b.width)) + FRAME_PADDING,
      height: Math.max(...inside.map((b) => b.y + b.height)) + FRAME_PADDING,
    });
  };
  await layout(undefined);
  return Array.from(placed.values());
}

/**
 * "Tidy up": re-lay out the shapes of a diagram (or just `onlyIds`) along
 * their connections, as one undoable step, left to right unless it clearly
 * runs up and down. Labels follow their shapes; connectors become right
 * angled (elbow), routed afresh. Each frame is laid out within, fitted
 * round what's in it, and placed as one block.
 */
export async function tidyUpDiagram(
  diagramId: string,
  onlyIds?: Set<string>,
  direction?: LayoutDirection,
): Promise<boolean> {
  const all = useElementsStore.getState().elements;
  const nodes = new Map<string, MavisElement>();
  const frames = new Map<string, MavisElement>();
  const live = Array.from(all.values()).filter((el) => el.diagramId === diagramId && !el.isDeleted);
  const parentOf = frameOfEach(live);
  /** In a locked frame, at any depth: it stays as it is. */
  const held = (id: string): boolean => {
    const up = parentOf.get(id);
    return up !== undefined && (all.get(up)!.isLocked || held(up));
  };
  for (const el of live) {
    if (el.isLocked || (onlyIds && !onlyIds.has(el.id)) || held(el.id)) continue;
    if (isFrame(el)) frames.set(el.id, el);
    else if (NODE_TYPES.has(el.type)) nodes.set(el.id, el);
  }
  // What's in a table's cells goes along with the table (picked out without
  // it, it's what's being arranged)
  const tableOf = tableOfEach(live);
  const riding = new Map<string, string>();
  for (const [id, table] of tableOf) {
    let outer = table;
    while (tableOf.has(outer)) outer = tableOf.get(outer)!;
    if (nodes.has(outer) && !all.get(id)!.isLocked) riding.set(id, outer);
    else if (all.get(outer)!.isLocked) nodes.delete(id);
  }
  for (const id of riding.keys()) {
    nodes.delete(id);
    parentOf.delete(id);
  }
  // Only the frames being laid out hold anything here
  for (const [id, frame] of parentOf) if (!frames.has(frame)) parentOf.delete(id);
  // Sticky notes and tables nobody joined to anything aren't part of the flow:
  // they stay where they are (picked out on their own, they're what's being arranged)
  const notes = looseOnes(nodes, all, riding);
  if (notes.length < nodes.size) for (const n of notes) nodes.delete(n.id);
  if (nodes.size < 2) return false;
  const aside = notes.filter((n) => !parentOf.has(n.id));
  // What else sits in a frame goes along with it
  const loose = live.filter(
    (el) =>
      parentOf.has(el.id) &&
      !el.isLocked &&
      !nodes.has(el.id) &&
      !isFrame(el) &&
      el.type !== 'arrow' &&
      el.type !== 'line',
  );

  const arrows: LinearElement[] = [];
  const joins: LinearElement[] = [];
  for (const el of all.values()) {
    if (el.diagramId !== diagramId || el.isDeleted) continue;
    if (el.type !== 'arrow' && el.type !== 'line') continue;
    if (!el.startBinding || !el.endBinding) continue;
    const { startBinding: from, endBinding: to } = el;
    if (nodes.has(from.elementId) && nodes.has(to.elementId)) arrows.push(el);
    // One to a shape in a cell joins its table, as far as what goes where
    const [start, end] = [from, to].map((b) => riding.get(b.elementId) ?? b.elementId);
    if (start === end || !nodes.has(start) || !nodes.has(end)) continue;
    joins.push({
      ...el,
      startBinding: { ...from, elementId: start },
      endBinding: { ...to, elementId: end },
    });
  }

  const dir = direction ?? (joins.length > 0 ? inferDirection(nodes, joins) : 'LR');
  const positions = await layoutInFrames(nodes, frames, loose, parentOf, joins, all, dir);

  // Keep the layout where the content already was
  let originX = Infinity;
  let originY = Infinity;
  for (const n of [...nodes.values(), ...frames.values()]) {
    if (parentOf.has(n.id)) continue;
    originX = Math.min(originX, n.x);
    originY = Math.min(originY, n.y);
  }

  const updates: { id: string; changes: Partial<MavisElement> }[] = [];
  const laid: LaidBox[] = [];
  for (const p of positions) {
    const box = { ...p, x: originX + p.x, y: originY + p.y };
    const shape = nodes.get(p.id);
    if (shape) laid.push(isTable(shape) ? { ...box, table: shape } : box);
    updates.push({
      id: p.id,
      changes: frames.has(p.id)
        ? { x: box.x, y: box.y, width: box.width, height: box.height }
        : { x: box.x, y: box.y },
    });
  }
  const outermost = positions
    .filter((p) => !parentOf.has(p.id))
    .map((p) => ({ ...p, x: originX + p.x, y: originY + p.y }));
  updates.push(...clearOf(outermost, onlyIds ? [] : aside));
  const placedAt = new Map(updates.map((u) => [u.id, u.changes]));
  for (const [id, table] of riding) {
    const [el, was, now] = [all.get(id)!, all.get(table)!, placedAt.get(table)];
    if (now) updates.push({ id, changes: { x: el.x + now.x! - was.x, y: el.y + now.y! - was.y } });
  }
  // Connectors at right angles (elbow), as an imported map's: each between
  // the sides of its shapes that face each other, several on one side spread
  // along it and fixed there. The editor routes them around what's in the
  // way once every shape is in place (re-glued below).
  const ends = rightAngleEnds(
    laid,
    arrows.map((a) => ({
      from: a.startBinding!.elementId,
      to: a.endBinding!.elementId,
      fromTrack: a.startBinding!.track,
      toTrack: a.endBinding!.track,
    })),
  );
  arrows.forEach((a, i) => {
    const { startAnchor, endAnchor } = ends[i];
    const binding = (b: NonNullable<LinearElement['startBinding']>, anchor?: [number, number]) => {
      const { anchor: _old, fixed: _stay, ...rest } = b;
      void _old;
      return anchor ? { ...rest, anchor } : rest;
    };
    updates.push({
      id: a.id,
      changes: {
        routingMode: 'elbow',
        points: [a.points[0], a.points[a.points.length - 1]],
        elbowManualRoute: false,
        // Its own choice of straight or around would undo the right angles
        autoRoute: false,
        startBinding: binding(a.startBinding!, startAnchor),
        endBinding: binding(a.endBinding!, endAnchor),
      } as Partial<MavisElement>,
    });
  });
  useElementsStore.getState().updateElements(updates);
  // Once every shape is in place, each connector's ends again: one end is
  // glued facing where the other was, which may have moved after it
  useElementsStore.getState().updateElementsSilent(arrows.map((a) => ({ id: a.id, changes: {} })));
  // …then the labels, each where it can be read (one someone had moved along
  // its old route goes back to the middle first)
  const now = useElementsStore.getState().elements;
  const placed = arrows.map((a) => {
    const { labelPosition: _moved, ...rest } = now.get(a.id) as LinearElement;
    void _moved;
    return rest as LinearElement;
  });
  const spots = labelSpots(placed, now);
  const moves = arrows.flatMap((a) => {
    const at = spots.get(a.id) ?? (a.labelPosition === undefined ? undefined : 0.5);
    return at === undefined ? [] : [{ id: a.id, changes: { labelPosition: at } }];
  });
  if (moves.length > 0) useElementsStore.getState().updateElementsSilent(moves);
  return true;
}
