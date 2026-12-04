import { facingSides, routeElbow, sideMidpoint, type ConnectionSide } from '@mavisdraw/math';

interface Point {
  x: number;
  y: number;
}

/** A shape's box, with its id (what right-angle routing needs to know of it). */
export interface LaidBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where each connector between laid-out shapes attaches for right-angle
 * (elbow) routing: the sides of its two shapes that face each other, and,
 * where several connectors share a side, a fixed point along it for each
 * (spread over its middle, in the order of where they go) so they don't
 * share a stub or stack their labels. One alone on a side has no fixed
 * point: it meets the middle, as the editor glues it. Used by the import
 * layout and by the editor's Tidy up.
 */
export function rightAngleEnds(
  boxes: LaidBox[],
  connectors: Array<{ from: string; to: string }>,
): Array<{
  fromSide: ConnectionSide;
  toSide: ConnectionSide;
  startAnchor?: [number, number];
  endAnchor?: [number, number];
}> {
  const byId = new Map(boxes.map((b) => [b.id, b] as const));
  const centre = (b: LaidBox) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
  const sides = connectors.map((c) => {
    const [fromSide, toSide] = facingSides(byId.get(c.from)!, byId.get(c.to)!);
    return { fromSide, toSide };
  });
  const onSide = new Map<string, Array<{ index: number; end: 'start' | 'end'; toward: Point }>>();
  connectors.forEach((c, index) => {
    const from = byId.get(c.from)!;
    const to = byId.get(c.to)!;
    // Where each end's route really comes from: past its first turn (a
    // route around something in the way can come from the other side)
    const { fromSide, toSide } = sides[index];
    const others = boxes.filter((b) => b.id !== from.id && b.id !== to.id);
    const route = routeElbow(
      sideMidpoint(from, fromSide),
      sideMidpoint(to, toSide),
      from,
      to,
      others,
    );
    const approach = (points: [number, number][], side: ConnectionSide, fallback: Point) => {
      const across = side === 'top' || side === 'bottom';
      const [x0, y0] = points[0];
      const turn = points.find(([x, y]) =>
        across ? Math.abs(x - x0) > 0.5 : Math.abs(y - y0) > 0.5,
      );
      return turn ? { x: turn[0], y: turn[1] } : fallback;
    };
    const starts = approach(route, fromSide, centre(to));
    const ends = approach([...route].reverse(), toSide, centre(from));
    for (const [shape, side, end, toward] of [
      [from, fromSide, 'start', starts],
      [to, toSide, 'end', ends],
    ] as const) {
      const key = `${shape.id}\u0000${side}`;
      onSide.set(key, [...(onSide.get(key) ?? []), { index, end, toward }]);
    }
  });
  const result = sides.map((s) => ({ ...s }) as ReturnType<typeof rightAngleEnds>[number]);
  for (const [key, list] of onSide) {
    if (list.length < 2) continue;
    const side = key.slice(key.indexOf('\u0000') + 1) as ConnectionSide;
    const across = side === 'top' || side === 'bottom';
    list.sort((p, q) => (across ? p.toward.x - q.toward.x : p.toward.y - q.toward.y));
    list.forEach((entry, k) => {
      // Kept off the corners: spread over the middle of the side
      const f = 0.2 + (0.6 * (k + 1)) / (list.length + 1);
      const anchor: [number, number] =
        side === 'top' ? [f, 0] : side === 'bottom' ? [f, 1] : side === 'left' ? [0, f] : [1, f];
      if (entry.end === 'start') result[entry.index].startAnchor = anchor;
      else result[entry.index].endAnchor = anchor;
    });
  }
  return result;
}
