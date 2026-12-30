import type { ConnectorBinding, LinearElement, MavisElement } from '@mavisdraw/types';
import {
  isDotAnchor,
  nearestOnOutline,
  outlineExit,
  outlineOf,
  turnAbout,
  type Polygon,
} from '@mavisdraw/export/library';
import type { XY } from './cells';
import { mapArrowhead, mapOpacity } from './mapping';
import { quartersOf } from './outlines';
import { blank, boxOf, hand, type Box } from './shapes';
import { numberOf, paint, type Style } from './style';
import type { DrawioCell } from './types';

/**
 * draw.io's edges as connectors that run where they do there: from the same
 * spots, by the same bends. One it finds its own way for finds it here too.
 */

/** A shape an edge ends at: as it is here, and as it was there. */
export interface Joined {
  el: MavisElement;
  cell: DrawioCell;
  style: Style;
}

export interface Ends {
  from?: Joined;
  to?: Joined;
}

const middleOf = (b: Box): XY => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const within = (b: Box, p: XY) =>
  p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;

// ── Where an end is on its shape ─────────────────────────────

const outlines = new WeakMap<MavisElement, Polygon[]>();

/** A shape's outline where it is on the page, turned as it is. */
function outlineAt(el: MavisElement): Polygon[] {
  let polys = outlines.get(el);
  if (!polys) {
    polys = outlineOf(el).map((poly) =>
      poly.map(([x, y]): [number, number] => {
        const p = turnAbout(el, { x, y });
        return [p.x, p.y];
      }),
    );
    outlines.set(el, polys);
  }
  return polys;
}

function boundsOf(polys: Polygon[]): Box {
  const xs = polys.flat().map(([x]) => x);
  const ys = polys.flat().map(([, y]) => y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Where the line straight up and down (or across) through `p` meets an outline, on the side `p` is. */
function squareTo(polys: Polygon[], p: XY, upright: boolean): XY | null {
  const [along, across] = upright ? [p.x, p.y] : [p.y, p.x];
  const hits: number[] = [];
  for (const poly of polys) {
    poly.forEach((corner, i) => {
      const next = poly[(i + 1) % poly.length];
      const [a, b] = upright ? [corner, next] : [flip(corner), flip(next)];
      if (Math.min(a[0], b[0]) > along || Math.max(a[0], b[0]) < along || a[0] === b[0]) return;
      hits.push(a[1] + ((along - a[0]) / (b[0] - a[0])) * (b[1] - a[1]));
    });
  }
  if (hits.length === 0) return null;
  const at = hits.reduce((best, hit) =>
    Math.abs(hit - across) < Math.abs(best - across) ? hit : best,
  );
  return upright ? { x: along, y: at } : { x: at, y: along };
}
const flip = ([x, y]: readonly [number, number]): [number, number] => [y, x];

/** Where an end nothing pins meets its shape, going to `next`: square to its side if it can. */
function floating({ el }: Joined, next: XY, square: boolean): XY {
  const polys = outlineAt(el);
  const box = boundsOf(polys);
  if (square) {
    const over = next.x >= box.x && next.x <= box.x + box.width;
    const beside = next.y >= box.y && next.y <= box.y + box.height;
    const met =
      over !== beside ? squareTo(polys, next, over) : over ? squareTo(polys, next, false) : null;
    if (met) return met;
  }
  const { x, y } = middleOf(el);
  const hit = outlineExit(polys, x, y, next.x, next.y);
  return hit ? { x: hit[0], y: hit[1] } : { x, y };
}

/**
 * The spot an edge's end is pinned to (exitX/exitY, entryX/entryY: 0–1 across
 * its shape's box, turned and flipped with it), which it keeps whichever way
 * the edge goes. The middle of the shape is no spot: the end follows the
 * facing side.
 */
function pinOf(edge: Style, end: 'exit' | 'entry', { el, cell, style }: Joined): XY | null {
  const [x, y] = [`${end}X`, `${end}Y`].map((key) => parseFloat(edge.get(key) ?? ''));
  if (!(x >= -1 && x <= 2 && y >= -1 && y <= 2) || (x === 0.5 && y === 0.5)) return null;
  const box = boxOf(cell);
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  const quarters = quartersOf(style);
  // (Spots are named for the shape as it faced before it was turned)
  const [w, h] = quarters % 2 ? [box.height, box.width] : [box.width, box.height];
  let [dx, dy] = [
    (x - 0.5) * w + numberOf(edge, `${end}Dx`),
    (y - 0.5) * h + numberOf(edge, `${end}Dy`),
  ];
  if (style.get('flipH') === '1') dx = -dx;
  if (style.get('flipV') === '1') dy = -dy;
  for (let i = 0; i < quarters; i++) [dx, dy] = [-dy, dx];
  const angle = (numberOf(style, 'rotation') * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const at = { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  // Onto what's drawn: a spot on the box can be off the shape in it
  const polys = outlineAt(el);
  const on = nearestOnOutline(polys, at.x, at.y);
  if (on && on.distance < 0.01) return at;
  if (edge.get(`${end}Perimeter`) !== '0') {
    const hit = outlineExit(polys, cx, cy, at.x, at.y);
    if (hit) return { x: hit[0], y: hit[1] };
  }
  return on ? { x: on.x, y: on.y } : at;
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;

/** A point on a shape as something an end is pinned to, whichever way it goes. */
function heldAt(el: MavisElement, p: XY): Pick<ConnectorBinding, 'anchor' | 'fixed'> {
  if (!(el.width > 0) || !(el.height > 0)) return {};
  const own = turnAbout(el, p, true);
  const share = (n: number) => round(Math.min(1, Math.max(0, n)));
  const anchor: [number, number] = [
    share((own.x - el.x) / el.width),
    share((own.y - el.y) / el.height),
  ];
  return { anchor, ...(isDotAnchor(anchor) ? { fixed: true } : {}) };
}

// ── The way an edge goes ─────────────────────────────────────

interface Terminals {
  /** Where its ends are, when something fixes them there. */
  start: XY | null;
  end: XY | null;
  /** The boxes of the shapes they're at otherwise. */
  from: Box | null;
  to: Box | null;
}

/** draw.io's own rounding of a bend, and when two are the same. */
const tenth = (n: number) => Math.round(n * 10) / 10;

/**
 * The bends of an edge at right angles through the points it was given:
 * draw.io's own way of reading them (mxGraph's SegmentConnector), where each
 * point sets where the next stretch runs, in turn across and up and down.
 */
export function squareBends({ start, end, from, to }: Terminals, points: readonly XY[]): XY[] {
  if (points.length === 0) return [];
  const bends: XY[] = [];
  let last: XY | null = start;
  const push = (p: XY) => {
    const at = { x: tenth(p.x), y: tenth(p.y) };
    if (last && Math.abs(last.x - at.x) < 1 && Math.abs(last.y - at.y) < 1) return;
    bends.push(at);
    last = at;
  };
  /** In line with a fixed end it's all but in line with. */
  const aligned = (p: XY, fixed: XY | null): XY => ({
    x: fixed && Math.abs(p.x - fixed.x) < 1 ? fixed.x : p.x,
    y: fixed && Math.abs(p.y - fixed.y) < 1 ? fixed.y : p.y,
  });
  let hints = points.map((p) => ({ ...p }));
  hints[0] = aligned(hints[0], start);
  hints[hints.length - 1] = aligned(hints[hints.length - 1], end);
  const first = hints[0];
  let hint = first;

  // Which way it sets off: by where the first point is from its start, or
  // counted back from the last one if that doesn't tell
  let across = true;
  for (const at of ['start', 'end'] as const) {
    const [fixed, box] = at === 'start' ? [start, from] : [end, to];
    const p = at === 'start' ? hints[0] : hints[hints.length - 1];
    const sameX = !!fixed && fixed.x === p.x;
    const sameY = !!fixed && fixed.y === p.y;
    const level = sameY || (!fixed && !!box && p.y >= box.y && p.y <= box.y + box.height);
    const over = sameX || (!fixed && !!box && p.x >= box.x && p.x <= box.x + box.width);
    if (at === 'start' && level && over) {
      if (sameX && sameY) hints = hints.slice(1);
      if (hints.length === 0) return bends;
      continue;
    }
    if (level || over) {
      across = at === 'start' || points.length % 2 === 0 ? level : over;
      break;
    }
  }

  const pt = { ...(start ?? (from ? middleOf(from) : first)) };
  const off = (v: number, low: number, size: number) => v < low || v > low + size;
  if (across && (start ? start.y !== hint.y : from && off(hint.y, from.y, from.height))) {
    push({ x: pt.x, y: hint.y });
  } else if (!across && (start ? start.x !== hint.x : from && off(hint.x, from.x, from.width))) {
    push({ x: hint.x, y: pt.y });
  }
  if (across) pt.y = hint.y;
  else pt.x = hint.x;
  for (hint of hints) {
    across = !across;
    if (across) pt.y = hint.y;
    else pt.x = hint.x;
    push(pt);
  }

  const goal = end ?? (to ? middleOf(to) : hint);
  if (across && (end ? end.y !== hint.y : to && off(hint.y, to.y, to.height))) {
    push({ x: goal.x, y: hint.y });
  } else if (!across && (end ? end.x !== hint.x : to && off(hint.x, to.x, to.width))) {
    push({ x: hint.x, y: goal.y });
  }
  // Not inside the shapes it's between; nor where it ends
  if (!start && from) while (bends.length > 0 && within(from, bends[0])) bends.shift();
  if (!end && to) while (bends.length > 0 && within(to, bends[bends.length - 1])) bends.pop();
  const before = bends[bends.length - 1];
  if (end && before && Math.abs(end.x - before.x) <= 1 && Math.abs(end.y - before.y) <= 1) {
    bends.pop();
    const lined = bends[bends.length - 1];
    if (lined) bends[bends.length - 1] = aligned(lined, end);
  }
  return bends;
}

/** The two bends of an elbow edge, whose one point says where its middle stretch is. */
function elbowBends({ start, end, from, to }: Terminals, point: XY, style: Style): XY[] {
  const a = from ?? { ...start!, width: 0, height: 0 };
  const b = to ?? { ...end!, width: 0, height: 0 };
  const outside = (v: number, one: number, other: number, w: number, z: number) =>
    v < Math.min(one, other) || v > Math.max(one + w, other + z);
  const down = outside(point.y, a.y, b.y, a.height, b.height);
  const aside = outside(point.x, a.x, b.x, a.width, b.width);
  const [one, other] = [start ?? middleOf(a), end ?? middleOf(b)];
  if (!aside && (down || style.get('elbow') === 'vertical')) {
    const at = (box: Box, fixed: XY | null, p: XY) =>
      !fixed && point.x >= box.x && point.x <= box.x + box.width ? point.x : p.x;
    return [
      { x: at(a, start, one), y: point.y },
      { x: at(b, end, other), y: point.y },
    ];
  }
  const at = (box: Box, fixed: XY | null, p: XY) =>
    !fixed && point.y >= box.y && point.y <= box.y + box.height ? point.y : p.y;
  return [
    { x: point.x, y: at(a, start, one) },
    { x: point.x, y: at(b, end, other) },
  ];
}

/** A loop's two bends: beside its shape, or out to the point it was given. */
function loopBends(box: Box, given: XY | undefined, style: Style): XY[] {
  const seg = numberOf(style, 'segment', 10);
  const middle = middleOf(box);
  const point = given && !within(box, given) ? given : undefined;
  if (point && point.x >= box.x && point.x <= box.x + box.width) {
    const reach = Math.max(Math.abs(middle.x - point.x), seg);
    return [
      { x: middle.x - reach, y: point.y },
      { x: middle.x + reach, y: point.y },
    ];
  }
  const x = point?.x ?? box.x + box.width + 2 * seg;
  const reach = point ? Math.max(Math.abs(middle.y - point.y), seg) : seg;
  return [
    { x, y: middle.y - reach },
    { x, y: middle.y + reach },
  ];
}

/** How the way between an edge's points is drawn. */
type Way = 'elbow' | 'straight' | 'curved';

export interface Route {
  way: Way;
  /** From its start by its bends to its end, as draw.io has them. */
  path: XY[];
  /** It has bends that were put there, and keeps them. */
  bent: boolean;
  startPin: XY | null;
  endPin: XY | null;
}

export function routeOf(cell: DrawioCell, style: Style, { from, to }: Ends): Route {
  const geo = cell.geometry;
  const points = geo?.points ?? [];
  const startPin = from ? pinOf(style, 'exit', from) : null;
  const endPin = to ? pinOf(style, 'entry', to) : null;
  const loose = {
    start: from ? null : (geo?.sourcePoint ?? points[0] ?? { x: 0, y: 0 }),
    end: to ? null : (geo?.targetPoint ?? points[points.length - 1] ?? null),
  };
  // (An edge that ends nowhere is as long as a new one)
  if (!to && !loose.end) {
    const at = startPin ?? loose.start ?? middleOf(from!.el);
    loose.end = { x: at.x + 100, y: at.y };
  }
  const ends: Terminals = {
    start: startPin ?? loose.start,
    end: endPin ?? loose.end,
    from: from ? boxOf(from.cell) : null,
    to: to ? boxOf(to.cell) : null,
  };
  const kind = style.get('noEdgeStyle') === '1' ? 'none' : (style.get('edgeStyle') ?? 'none');
  const square = kind !== 'none' && kind !== 'isometricEdgeStyle';
  const loops = !!from && from.cell === to?.cell;
  const curved = style.get('curved') === '1';

  let bends: XY[] = points;
  if (loops && points.length < 2 && !(startPin && endPin)) {
    bends = loopBends(ends.from!, points[0], style);
  } else if (square && points.length > 0) {
    bends =
      kind === 'elbowEdgeStyle' ? elbowBends(ends, points[0], style) : squareBends(ends, points);
  }
  const right = square || loops;
  const start = ends.start ?? floating(from!, bends[0] ?? ends.end ?? middleOf(to!.el), right);
  const end = ends.end ?? floating(to!, bends[bends.length - 1] ?? start, right);
  // (With both ends floating, each faces the other's middle)
  const first =
    !ends.start && bends.length === 0 && to ? floating(from!, middleOf(to.el), right) : start;
  return {
    way: curved ? 'curved' : right ? 'elbow' : 'straight',
    path: [first, ...bends, end],
    bent: bends.length > 0,
    startPin,
    endPin,
  };
}

/** The points a curve here goes through, for one that draw.io pulls towards `path`'s bends. */
function curvePoints(path: XY[]): XY[] {
  const [start, ...rest] = path;
  const end = rest.pop()!;
  if (rest.length === 0) return path;
  if (rest.length === 1) {
    const by = rest[0];
    const at = (k: 'x' | 'y') => (start[k] + 2 * by[k] + end[k]) / 4;
    return [start, { x: at('x'), y: at('y') }, end];
  }
  const halfway = rest
    .slice(1)
    .map((p, i) => ({ x: (p.x + rest[i].x) / 2, y: (p.y + rest[i].y) / 2 }));
  return [start, ...halfway, end];
}

/** The stops in a line that it turns at. */
function withoutStraights(path: XY[]): XY[] {
  return path.filter((p, i) => {
    const [a, b] = [path[i - 1], path[i + 1]];
    if (!a || !b) return true;
    return Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) > 0.5;
  });
}

export function connectorFor(
  id: string,
  diagramId: string,
  style: Style,
  route: Route,
  { from, to }: Ends,
): LinearElement {
  const { way, path, bent, startPin, endPin } = route;
  const drawn =
    way === 'curved' ? curvePoints(path) : way === 'elbow' ? withoutStraights(path) : path;
  const [start] = drawn;
  const { strokeColor, strokeWidth, strokeStyle } = paint(style);
  const spacing = numberOf(style, 'perimeterSpacing');
  /** An end's shape; the spot there, for one that's pinned, or whose bends keep it there. */
  const binding = (
    joined: Joined | undefined,
    side: 'source' | 'target',
    pin: XY | null,
    at: XY,
  ): ConnectorBinding | null => {
    if (!joined) return null;
    const gap =
      spacing +
      numberOf(style, `${side}PerimeterSpacing`) +
      numberOf(joined.style, 'perimeterSpacing');
    const kept = pin ?? (bent && way !== 'straight' ? at : null);
    return {
      elementId: joined.el.id,
      gap: pin ? 0 : Math.min(40, Math.max(0, gap)),
      ...(kept ? heldAt(joined.el, kept) : {}),
    };
  };
  return {
    ...blank(id, diagramId),
    ...hand(style),
    type: 'arrow',
    x: start.x,
    y: start.y,
    width: 0,
    height: 0,
    points: drawn.map((p): [number, number] => [p.x - start.x, p.y - start.y]),
    strokeColor,
    strokeWidth: strokeWidth || 1,
    strokeStyle,
    // (An edge with no colour isn't there to see)
    opacity: strokeWidth > 0 ? mapOpacity(style as Map<string, string>) : 0,
    startBinding: binding(from, 'source', startPin, path[0]),
    endBinding: binding(to, 'target', endPin, path[path.length - 1]),
    routingMode: way,
    ...(way === 'elbow' && bent ? { elbowManualRoute: true } : {}),
    startArrowhead: mapArrowhead(style.get('startArrow'), style.get('startFill') !== '0'),
    endArrowhead: mapArrowhead(style.get('endArrow'), style.get('endFill') !== '0'),
  };
}
