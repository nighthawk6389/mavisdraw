import type { LinearElement, MavisElement } from '@mavisdraw/types';
import { elbowLane, isElbowObstacle, labelWidth, routeElbow, type ElbowBox } from '@mavisdraw/math';

/**
 * The points a connector is drawn through (element-local): an auto-routed
 * elbow connector's route around the shapes it joins, as the editor draws
 * it; otherwise its own points.
 */
export function drawnRoute(el: LinearElement, byId: Map<string, MavisElement>): [number, number][] {
  const pts = el.points;
  if (el.routingMode !== 'elbow' || pts.length < 2 || (el.elbowManualRoute && pts.length > 2)) {
    return pts;
  }
  const shapeFor = (binding: LinearElement['startBinding']) => {
    const shape = binding ? byId.get(binding.elementId) : undefined;
    return shape && !shape.isDeleted ? shape : null;
  };
  const first = pts[0];
  const last = pts[pts.length - 1];
  const start = shapeFor(el.startBinding);
  const end = shapeFor(el.endBinding);
  // …and around the other shapes on its diagram, as the editor does
  const others: ElbowBox[] = [];
  for (const shape of byId.values()) {
    if (shape === start || shape === end || shape.diagramId !== el.diagramId) continue;
    if (isElbowObstacle(shape)) others.push(turnedBox(shape));
  }
  const from: [number, number] = [el.x + first[0], el.y + first[1]];
  const to: [number, number] = [el.x + last[0], el.y + last[1]];
  // In its lane, beside others joining the same two shapes
  const lane = elbowLane(el, from, to, start, end);
  const route = routeElbow(from, to, start, end, others, lane, labelWidth(el, byId), el.elbowTurns);
  return route.map(([x, y]) => [x - el.x, y - el.y] as [number, number]);
}

/** A shape's box, grown to hold it when it's turned. */
function turnedBox(el: MavisElement): ElbowBox {
  if (!el.angle) return el;
  const cos = Math.abs(Math.cos(el.angle));
  const sin = Math.abs(Math.sin(el.angle));
  const width = el.width * cos + el.height * sin;
  const height = el.width * sin + el.height * cos;
  return {
    x: el.x + el.width / 2 - width / 2,
    y: el.y + el.height / 2 - height / 2,
    width,
    height,
  };
}
