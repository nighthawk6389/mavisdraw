import type { LinearElement, MavisElement, Point, TextElement } from '@mavisdraw/types';
import { headReach, segmentCrossesRect } from '@mavisdraw/math';
import {
  computeElbowPoints,
  connectorLabelBackdrop,
  connectorLabelPoint,
} from '../components/canvas/HitTesting';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where along a connector its label may go, nearest the middle first. */
const SPOTS = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82];

const meet = (a: Box, b: Box, gap: number) =>
  a.x < b.x + b.width + gap &&
  a.x + a.width + gap > b.x &&
  a.y < b.y + b.height + gap &&
  a.y + a.height + gap > b.y;

/** The part of a route its arrowheads are drawn on: from each end to so far along its first leg. */
function headsOf(connector: LinearElement, route: Point[]): Array<[Point, Point]> {
  const { startArrowhead, endArrowhead, strokeWidth } = connector;
  const along = (tip: Point, next: Point, reach: number): [Point, Point] => {
    const length = Math.hypot(next.x - tip.x, next.y - tip.y) || 1;
    const t = Math.min(1, reach / length);
    return [tip, { x: tip.x + (next.x - tip.x) * t, y: tip.y + (next.y - tip.y) * t }];
  };
  const reach = [startArrowhead, endArrowhead].map((head) => headReach(head, strokeWidth));
  const last = route.length - 1;
  return [
    ...(reach[0] ? [along(route[0], route[1], reach[0])] : []),
    ...(reach[1] ? [along(route[last], route[last - 1], reach[1])] : []),
  ];
}

/**
 * Where laid-out connectors' labels go so each can be read as its own: off
 * the shapes, off each other, off its own arrowheads and other connectors'
 * lines, and not on a step of its own line too small for it, where there's a
 * spot that is. Returns the `labelPosition` for those that need one (the
 * rest are best where they'd be drawn anyway).
 */
export function labelSpots(
  connectors: LinearElement[],
  elements: Map<string, MavisElement>,
): Map<string, number> {
  const ids = new Set(connectors.map((c) => c.diagramId));
  const shapes: MavisElement[] = [];
  for (const el of elements.values()) {
    if (el.isDeleted || !ids.has(el.diagramId)) continue;
    if (el.type === 'text' ? !el.containerId : el.type !== 'arrow' && el.type !== 'line') {
      shapes.push(el);
    }
  }
  const routes = connectors.map((c) =>
    (c.routingMode === 'elbow' ? computeElbowPoints(c, elements) : c.points).map(([x, y]) => ({
      x: c.x + x,
      y: c.y + y,
    })),
  );
  const labels = connectors.map((c) =>
    c.boundElements
      .map((b) => elements.get(b.id))
      .find((l): l is TextElement => l?.type === 'text' && !l.isDeleted),
  );

  const result = new Map<string, number>();
  const placed: Box[] = [];
  connectors.forEach((connector, i) => {
    const label = labels[i];
    if (!label) return;
    const heads = headsOf(connector, routes[i]);
    const boxAt = (labelPosition: number | undefined): Box => {
      const at = connectorLabelPoint({ ...connector, labelPosition }, elements);
      const { width, height } = label;
      return { x: at.x - width / 2, y: at.y - height / 2, width, height };
    };
    const cost = (box: Box) => {
      let total = 0;
      for (const s of shapes) if (meet(box, s, 4)) total += 100;
      for (const other of placed) if (meet(box, other, 4)) total += 50;
      for (const [tip, back] of heads) if (segmentCrossesRect(tip, back, box)) total += 20;
      routes.forEach((route, j) => {
        if (j === i) return;
        for (let k = 1; k < route.length; k++) {
          if (segmentCrossesRect(route[k - 1], route[k], box)) {
            total += 10;
            break;
          }
        }
      });
      // Its own line running along its edge: hidden there, so better elsewhere
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const back = connectorLabelBackdrop(connector, box, at, elements);
      if (back.width > box.width + 13 || back.height > box.height + 5) total += 5;
      return total;
    };
    // Where it's drawn if nobody says: kept unless somewhere else is clearer
    let best: { at: number | undefined; box: Box; cost: number } | null = null;
    for (const at of [undefined, ...SPOTS]) {
      const box = boxAt(at);
      const c = cost(box);
      if (!best || c < best.cost) best = { at, box, cost: c };
      if (best.cost === 0) break;
    }
    placed.push(best!.box);
    if (best!.at !== undefined) result.set(connector.id, best!.at);
  });
  return result;
}
