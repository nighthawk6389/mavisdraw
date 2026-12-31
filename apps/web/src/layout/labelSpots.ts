import type { LinearElement, MavisElement, Point, TextElement } from '@mavisdraw/types';
import {
  LABEL_BESIDE,
  connectorLabelRoom,
  headReach,
  pointAlongPolyline,
  segmentCrossesRect,
} from '@mavisdraw/math';
import {
  computeElbowPoints,
  connectorLabelBackdrop,
  connectorLabelPoint,
} from '../components/canvas/HitTesting';
import { wrappedTextSize } from '../utils/textLayout';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where along a connector its label may go, nearest the middle first. */
const SPOTS = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82];

/** Those, and along each of its stretches that's long enough to hold it: nearest the middle first. */
function spotsOn(route: Point[], label: { width: number; height: number }): number[] {
  const lengths = route.slice(1).map((p, k) => Math.hypot(p.x - route[k].x, p.y - route[k].y));
  const total = lengths.reduce((sum, l) => sum + l, 0);
  if (total === 0) return SPOTS;
  const spots: number[] = [];
  let before = 0;
  lengths.forEach((length, k) => {
    const [p, q] = [route[k], route[k + 1]];
    const along = Math.abs(q.x - p.x) >= Math.abs(q.y - p.y) ? label.width : label.height;
    const spare = length - along;
    if (spare > 4) {
      // (not far apart: what's in its way may leave room for it and no more)
      const steps = Math.min(8, Math.max(2, Math.round(spare / 30)));
      for (let s = 1; s < steps; s++) {
        spots.push((before + along / 2 + (spare * s) / steps) / total);
      }
    }
    before += length;
  });
  return [...SPOTS, ...spots.sort((a, b) => Math.abs(a - 0.5) - Math.abs(b - 0.5))];
}

/** How large a label's words are drawn, with the room its connector gives it. */
function sizeOf(label: TextElement, connector: Parameters<typeof connectorLabelRoom>[0]) {
  const { text, fontSize, fontFamily, lineHeight, runs } = label;
  const room = connectorLabelRoom(connector);
  return wrappedTextSize(text, room, fontSize, fontFamily, lineHeight, runs);
}

/** The paper round a label's words, which hides any line behind it. */
const PAPER = { x: 6, y: 2 };

/** What being off its line is worth: rather on it, unless that's on something else's too. */
const OFF_LINE = 6;

/** Where a connector's label goes: along it (the usual place when unset), and how far off it. */
export type LabelSpot = Pick<LinearElement, 'labelPosition' | 'labelOffset'>;

/** A spot looked at: the room its label has there, and what's against it. */
interface Spot {
  at: LabelSpot;
  box: Box;
  cost: number;
}

/** Right beside a line there, on either side: by which way it goes at that point. */
function besideAt(route: Point[], t: number, label: TextElement, wraps: boolean): LabelSpot[] {
  const points = route.map(({ x, y }): [number, number] => [x, y]);
  const on = pointAlongPolyline(points, t);
  const leg = route.slice(1).findIndex((q, k) => {
    const p = route[k];
    const within = (a: number, b: number, v: number) =>
      v >= Math.min(a, b) - 0.5 && v <= Math.max(a, b) + 0.5;
    return within(p.x, q.x, on[0]) && within(p.y, q.y, on[1]);
  });
  if (leg < 0) return [];
  const [p, q] = [route[leg], route[leg + 1]];
  const down = Math.abs(q.y - p.y) > Math.abs(q.x - p.x);
  // (Above or below it, it may get more room and fewer lines: not the size it is)
  if (!down && wraps) return [];
  const by = (down ? label.width : label.height) / 2 + LABEL_BESIDE;
  return [-by, by].map((off) => ({ labelPosition: t, labelOffset: down ? [off, 0] : [0, off] }));
}

/** How many times over labels make room for each other, at most. */
const PASSES = 4;

const meet = (a: Box, b: Box, gap: number) =>
  a.x < b.x + b.width + gap &&
  a.x + a.width + gap > b.x &&
  a.y < b.y + b.height + gap &&
  a.y + a.height + gap > b.y;

/** How much of a line is within a box. */
function lengthIn(a: Point, b: Point, box: Box): number {
  let [from, to] = [0, 1];
  for (const [p, q, low, high] of [
    [a.x, b.x, box.x, box.x + box.width],
    [a.y, b.y, box.y, box.y + box.height],
  ]) {
    if (p === q) {
      if (p <= low || p >= high) return 0;
      continue;
    }
    const [s, t] = [(low - p) / (q - p), (high - p) / (q - p)];
    from = Math.max(from, Math.min(s, t));
    to = Math.min(to, Math.max(s, t));
  }
  return to > from ? Math.hypot(b.x - a.x, b.y - a.y) * (to - from) : 0;
}

/** How much of an end with no arrowhead is to be seen, to tell which shape it's from. */
const TAIL = 12;

/**
 * The part of a route at each of its ends that's to be seen, from its tip to
 * so far along its first leg, and what covering it costs: an arrowhead, or
 * enough of the line to see where it's from.
 */
function endsOf(connector: LinearElement, route: Point[]): Array<[Point, Point, number]> {
  const { startArrowhead, endArrowhead, strokeWidth } = connector;
  const along = (tip: Point, next: Point, reach: number): [Point, Point] => {
    const length = Math.hypot(next.x - tip.x, next.y - tip.y) || 1;
    const t = Math.min(1, reach / length);
    return [tip, { x: tip.x + (next.x - tip.x) * t, y: tip.y + (next.y - tip.y) * t }];
  };
  const last = route.length - 1;
  return [
    [startArrowhead, route[0], route[1]] as const,
    [endArrowhead, route[last], route[last - 1]] as const,
  ].map(([head, tip, next]) => {
    const reach = headReach(head, strokeWidth);
    return [...along(tip, next, reach || TAIL), reach ? 20 : 7];
  });
}

/**
 * Where laid-out connectors' labels go so each can be read as its own: off
 * the shapes, off each other, off its own arrowheads and other connectors'
 * lines, and not on a step of its own line too small for it, where there's a
 * spot that is; beside its line, where there's none on it. Returns where, for
 * those that need it said (the rest are best where they'd be drawn anyway).
 */
export function labelSpots(
  connectors: LinearElement[],
  elements: Map<string, MavisElement>,
): Map<string, LabelSpot> {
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
  /** Each as large as its words are drawn (whatever size it was last known to be). */
  const labels = connectors.map((c) => {
    const label = c.boundElements
      .map((b) => elements.get(b.id))
      .find((l): l is TextElement => l?.type === 'text' && !l.isDeleted);
    return label && { ...label, ...sizeOf(label, { points: c.points }) };
  });

  /** What there is against a label being there, but for the other labels. */
  const against = (i: number, box: Box, { labelOffset }: LabelSpot): number => {
    let total = 0;
    const paper = {
      ...{ x: box.x - PAPER.x, y: box.y - PAPER.y },
      ...{ width: box.width + PAPER.x * 2, height: box.height + PAPER.y * 2 },
    };
    for (const s of shapes) if (meet(box, s, 4)) total += 100;
    for (const [tip, back, worth] of endsOf(connectors[i], routes[i])) {
      if (segmentCrossesRect(tip, back, box)) total += worth;
    }
    routes.forEach((route, j) => {
      // (its own line, too, when it's not on it)
      if (j === i && !labelOffset) return;
      const over = j === i ? box : paper;
      let hidden = 0;
      for (let k = 1; k < route.length; k++) hidden += lengthIn(route[k - 1], route[k], over);
      // (one just crossed is easier to follow behind it than one along it)
      if (hidden > 0) total += 10 + Math.min(10, hidden / 12);
    });
    if (labelOffset) return total + OFF_LINE;
    // Its own line running along its edge: hidden there, so better elsewhere
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const back = connectorLabelBackdrop(connectors[i], box, at, elements);
    if (back.width > box.width + 13 || back.height > box.height + 5) total += 5;
    return total;
  };
  /** The spots there are for each, on its line and beside it, each looked at once. */
  const spots = labels.map((label, i) => {
    if (!label) return null;
    const connector = connectors[i];
    const look = (all: LabelSpot[]) => {
      const seen: Spot[] = [];
      return function* (): Generator<Spot> {
        for (let k = 0; k < all.length; k++) {
          if (!seen[k]) {
            const at = connectorLabelPoint({ ...connector, ...all[k] }, elements);
            const { width, height } = label;
            const box = { x: at.x - width / 2, y: at.y - height / 2, width, height };
            seen[k] = { at: all[k], box, cost: against(i, box, all[k]) };
          }
          yield seen[k];
        }
      };
    };
    const along = spotsOn(routes[i], label);
    const above = sizeOf(label, { points: connector.points, labelOffset: [0, -1] });
    const wraps = Math.abs(above.height - label.height) > 1;
    return {
      // (first where it's drawn if nobody says: kept unless somewhere else is clearer)
      on: look([
        { labelPosition: undefined, labelOffset: undefined },
        ...along.map((labelPosition) => ({ labelPosition, labelOffset: undefined })),
      ]),
      beside: look(along.flatMap((t) => besideAt(routes[i], t, label, wraps))),
    };
  });

  type Placed = Map<number, Spot>;
  const costOf = (i: number, spot: Spot, placed: Placed): number => {
    let total = spot.cost;
    for (const [j, other] of placed) if (j !== i && meet(spot.box, other.box, 4)) total += 50;
    return total;
  };
  /** Puts one where it's clearest, amid those placed so far: whether that's somewhere else. */
  const place = (i: number, placed: Placed): boolean => {
    const was = placed.get(i);
    let best = was;
    let least = was ? costOf(i, was, placed) : Infinity;
    if (was && least <= (was.at.labelOffset ? OFF_LINE : 0)) return false;
    for (const [from, enough] of [
      [spots[i]!.on, 0],
      [spots[i]!.beside, OFF_LINE],
    ] as const) {
      for (const spot of from()) {
        const cost = costOf(i, spot, placed);
        if (cost < least) [best, least] = [spot, cost];
        if (least <= enough) break;
      }
      if (least <= OFF_LINE) break;
    }
    placed.set(i, best!);
    return best !== was;
  };
  /** Each in turn; then those in the way of others that came after make room, where they can. */
  const placeAll = (order: number[]): { placed: Placed; cost: number } => {
    const placed: Placed = new Map();
    for (const i of order) place(i, placed);
    for (let pass = 0; pass < PASSES; pass++) {
      if (order.filter((i) => place(i, placed)).length === 0) break;
    }
    const cost = [...placed].reduce((sum, [i, spot]) => sum + costOf(i, spot, placed), 0);
    return { placed, cost };
  };

  const said = connectors.map((_, i) => i).filter((i) => labels[i]);
  let best = placeAll(said);
  // Whoever's first has the pick of the spots: where they're scarce, it matters who that is
  if (best.cost > said.length * OFF_LINE) {
    const size = (i: number) => labels[i]!.width * labels[i]!.height;
    const others = [
      [...said].reverse(),
      [...said].sort((i, j) => size(j) - size(i)),
      [...said].sort((i, j) => size(i) - size(j)),
    ];
    for (const order of others) {
      const other = placeAll(order);
      if (other.cost < best.cost) best = other;
    }
  }

  const result = new Map<string, LabelSpot>();
  for (const [i, { at }] of best.placed) {
    if (at.labelPosition !== undefined) result.set(connectors[i].id, at);
  }
  return result;
}
