import type { LinearElement, MavisElement, Point, TextElement } from '@mavisdraw/types';
import { rightAngleEnds, type LaidBox } from '@mavisdraw/export/right-angle';
import { CONNECTOR_LABEL_WIDTH } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import { labelSpots } from './labelSpots';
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

  let minX = Infinity;
  let minY = Infinity;
  for (const n of nodes) {
    const laid = g.node(n.id) as { x: number; y: number };
    const x = laid.x - n.width / 2;
    const y = laid.y - n.height / 2;
    result.set(n.id, { x, y });
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
  }
  for (const [id, p] of result) result.set(id, { x: p.x - minX, y: p.y - minY });
  return result;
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
    );
    return { width: size.width + LABEL_MARGIN, height: size.height + LABEL_MARGIN / 2 };
  }
  return undefined;
}

/** The sticky notes no connector is attached to. */
function looseNotes(
  nodes: Map<string, MavisElement>,
  all: Map<string, MavisElement>,
): MavisElement[] {
  const notes = Array.from(nodes.values()).filter(isNote);
  if (notes.length === 0) return notes;
  const joined = new Set<string>();
  for (const el of all.values()) {
    if (el.isDeleted || (el.type !== 'arrow' && el.type !== 'line')) continue;
    if (el.startBinding) joined.add(el.startBinding.elementId);
    if (el.endBinding) joined.add(el.endBinding.elementId);
  }
  return notes.filter((n) => !joined.has(n.id));
}

/** Space left between the laid-out shapes and what's moved out of their way. */
const ASIDE_GAP = 60;

/** Moves the notes the new layout landed on below it, together, as they were arranged. */
function clearOf(
  laid: LaidBox[],
  notes: MavisElement[],
): { id: string; changes: Partial<MavisElement> }[] {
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

/**
 * "Tidy up": re-lay out the shapes of a diagram (or just `onlyIds`) along
 * their connections, as one undoable step, left to right unless it clearly
 * runs up and down. Labels follow their shapes; connectors become right
 * angled (elbow), routed afresh.
 */
export async function tidyUpDiagram(
  diagramId: string,
  onlyIds?: Set<string>,
  direction?: LayoutDirection,
): Promise<boolean> {
  const all = useElementsStore.getState().elements;
  const nodes = new Map<string, MavisElement>();
  for (const el of all.values()) {
    if (el.diagramId !== diagramId || el.isDeleted || el.isLocked) continue;
    if (!NODE_TYPES.has(el.type)) continue;
    if (onlyIds && !onlyIds.has(el.id)) continue;
    nodes.set(el.id, el);
  }
  // Sticky notes nobody joined to anything aren't part of the flow: they stay
  // where they are (picked out on their own, they're what's being arranged)
  const aside = looseNotes(nodes, all);
  if (aside.length < nodes.size) for (const n of aside) nodes.delete(n.id);
  if (nodes.size < 2) return false;

  const arrows: LinearElement[] = [];
  for (const el of all.values()) {
    if (el.diagramId !== diagramId || el.isDeleted) continue;
    if (el.type !== 'arrow' && el.type !== 'line') continue;
    if (!el.startBinding || !el.endBinding) continue;
    if (!nodes.has(el.startBinding.elementId) || !nodes.has(el.endBinding.elementId)) continue;
    arrows.push(el);
  }

  const dir = direction ?? (arrows.length > 0 ? inferDirection(nodes, arrows) : 'LR');
  const positions = await computeLayout(
    Array.from(nodes.values()).map((n) => ({ id: n.id, width: n.width, height: n.height })),
    arrows.map((a) => ({
      from: a.startBinding!.elementId,
      to: a.endBinding!.elementId,
      label: labelSize(a, all),
    })),
    dir,
  );

  // Keep the layout where the content already was
  let originX = Infinity;
  let originY = Infinity;
  for (const n of nodes.values()) {
    originX = Math.min(originX, n.x);
    originY = Math.min(originY, n.y);
  }

  const updates: { id: string; changes: Partial<MavisElement> }[] = [];
  const laid: LaidBox[] = [];
  for (const [id, p] of positions) {
    updates.push({ id, changes: { x: originX + p.x, y: originY + p.y } });
    const n = nodes.get(id)!;
    laid.push({ id, x: originX + p.x, y: originY + p.y, width: n.width, height: n.height });
  }
  updates.push(...clearOf(laid, onlyIds ? [] : aside));
  // Connectors at right angles (elbow), as an imported map's: each between
  // the sides of its shapes that face each other, several on one side spread
  // along it and fixed there. The editor routes them around what's in the
  // way once every shape is in place (re-glued below).
  const ends = rightAngleEnds(
    laid,
    arrows.map((a) => ({ from: a.startBinding!.elementId, to: a.endBinding!.elementId })),
  );
  arrows.forEach((a, i) => {
    const { startAnchor, endAnchor } = ends[i];
    const binding = (b: NonNullable<LinearElement['startBinding']>, anchor?: [number, number]) => {
      const { anchor: _old, ...rest } = b;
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
