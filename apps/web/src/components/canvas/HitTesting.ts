import type {
  MavisElement,
  Point,
  Bounds,
  FrameElement,
  LinearElement,
  RectangleElement,
  TableElement,
  TrackBinding,
} from '@mavisdraw/types';
import { turnAbout } from '../../stores/shapeOutline';
import { frameTitleBox } from './frameTitle';
import { MIN_ZOOM } from './ViewportManager';
import {
  labelSideOf,
  outlineExit,
  pointInOutline,
  stencilOutline,
} from '@mavisdraw/export/library';
import {
  FRAME_TITLE,
  ELBOW_OBSTACLE_REACH,
  canTurn,
  elbowLane,
  isFreeText,
  labelWidth,
  elbowLabelPoint,
  hiddenByLabel,
  labelBesideShort,
  LABEL_BESIDE,
  fractionAlongPolyline,
  curveSegments,
  type CurveSegment,
  cubicPoint,
  pointAlongPolyline,
  getSegmentOrientation,
  isElbowObstacle,
  isTable,
  routeElbow,
  trackAnchor,
  trackAtSide,
  type ElbowBox,
} from '@mavisdraw/math';
import { routeFor } from './elbowBudget';

const HANDLE_SIZE = 8;
/** How close to a line or an outline still counts as on it, in screen pixels. */
const HIT_TOLERANCE_PX = 5;
/** …for a finger, which covers what it points at. */
const COARSE_HIT_TOLERANCE_PX = 14;
let HIT_TOLERANCE = HIT_TOLERANCE_PX;
let hitZoom = 1;

/**
 * The view's zoom, so lines and outlines answer at the same distance on
 * screen whatever the zoom (5 canvas units was 1px at 23%, 20px at 400%).
 * Set by the canvas before it hit-tests a pointer event.
 */
export function setHitTestZoom(zoom: number, coarse = false): void {
  hitZoom = zoom;
  const reach = coarse ? COARSE_HIT_TOLERANCE_PX : HIT_TOLERANCE_PX;
  HIT_TOLERANCE = reach / Math.max(MIN_ZOOM, zoom);
}

export type ResizeHandle =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export interface HitResult {
  elementId: string;
  type: 'body' | 'resize-handle' | 'rotation-handle';
  handle?: ResizeHandle;
}

/**
 * Get the element bounds considering its position and size.
 */
function getElementBounds(element: MavisElement): Bounds {
  return {
    x: element.x,
    y: element.y,
    width: element.width,
    height: element.height,
  };
}

/**
 * Transform a point into the element's local coordinate system
 * (accounting for rotation around the element center).
 */
function toLocalCoords(point: Point, element: MavisElement): Point {
  if (element.angle === 0) {
    return { x: point.x - element.x, y: point.y - element.y };
  }
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const cos = Math.cos(-element.angle);
  const sin = Math.sin(-element.angle);
  const dx = point.x - cx;
  const dy = point.y - cy;
  return {
    x: dx * cos - dy * sin + element.width / 2,
    y: dx * sin + dy * cos + element.height / 2,
  };
}

/**
 * Test if a point hits a rectangle element.
 */
function hitTestRectangle(local: Point, element: MavisElement): boolean {
  const tolerance = HIT_TOLERANCE + element.strokeWidth / 2;
  return (
    local.x >= -tolerance &&
    local.x <= element.width + tolerance &&
    local.y >= -tolerance &&
    local.y <= element.height + tolerance
  );
}

/**
 * Test if a point hits an ellipse element.
 */
function hitTestEllipse(local: Point, element: MavisElement): boolean {
  const rx = element.width / 2;
  const ry = element.height / 2;
  const dx = local.x - rx;
  const dy = local.y - ry;
  const tolerance = HIT_TOLERANCE + element.strokeWidth / 2;
  const outerRx = rx + tolerance;
  const outerRy = ry + tolerance;
  return (dx * dx) / (outerRx * outerRx) + (dy * dy) / (outerRy * outerRy) <= 1;
}

/**
 * Test if a point hits a diamond element.
 */
function hitTestDiamond(local: Point, element: MavisElement): boolean {
  const hw = element.width / 2;
  const hh = element.height / 2;
  const dx = Math.abs(local.x - hw);
  const dy = Math.abs(local.y - hh);
  const tolerance = HIT_TOLERANCE + element.strokeWidth / 2;
  return dx / (hw + tolerance) + dy / (hh + tolerance) <= 1;
}

/**
 * Test if a point is near a polyline defined by points.
 */
function hitTestPolyline(
  canvasPoint: Point,
  element: MavisElement,
  elementsMap?: Map<string, MavisElement>,
  extra = 0,
): boolean {
  const linear = element as LinearElement;
  if (!linear.points || linear.points.length < 2) return false;

  const tolerance = HIT_TOLERANCE + element.strokeWidth / 2 + extra;

  if (linear.routingMode === 'curved') {
    return hitTestCurvedLine(canvasPoint, linear, tolerance, elementsMap);
  }

  if (linear.routingMode === 'elbow') {
    return hitTestElbowLine(canvasPoint, linear, tolerance, elementsMap);
  }

  for (let i = 0; i < linear.points.length - 1; i++) {
    const [x1, y1] = linear.points[i];
    const [x2, y2] = linear.points[i + 1];
    const ax = element.x + x1;
    const ay = element.y + y1;
    const bx = element.x + x2;
    const by = element.y + y2;
    const dist = distanceToSegment(canvasPoint, { x: ax, y: ay }, { x: bx, y: by });
    if (dist <= tolerance) return true;
  }
  return false;
}

function hitTestCurvedLine(
  canvasPoint: Point,
  linear: LinearElement,
  tolerance: number,
  elementsMap?: Map<string, MavisElement>,
): boolean {
  const local = { x: canvasPoint.x - linear.x, y: canvasPoint.y - linear.y };
  const SAMPLES = 20;
  let [x, y] = linear.points[0];
  for (const { cp1, cp2, end } of curveOf(linear, elementsMap)) {
    const from = { x, y };
    let before = from;
    for (let i = 1; i <= SAMPLES; i++) {
      const p = cubicPoint(from, cp1, cp2, end, i / SAMPLES);
      if (distanceToSegment(local, before, p) <= tolerance) return true;
      before = p;
    }
    ({ x, y } = end);
  }
  return false;
}

function hitTestElbowLine(
  canvasPoint: Point,
  linear: LinearElement,
  tolerance: number,
  elementsMap?: Map<string, MavisElement>,
): boolean {
  // The same route the canvas draws
  const route = computeElbowPoints(linear, elementsMap);
  for (let i = 0; i < route.length - 1; i++) {
    const a = { x: linear.x + route[i][0], y: linear.y + route[i][1] };
    const b = { x: linear.x + route[i + 1][0], y: linear.y + route[i + 1][1] };
    if (distanceToSegment(canvasPoint, a, b) <= tolerance) return true;
  }
  return false;
}

// ─── Elbow segment interaction ───────────────────────────────

export interface ElbowSegmentHit {
  segmentIndex: number;
  orientation: 'horizontal' | 'vertical';
}

/** A cached route: kept while the connector, the shapes it joins and those near it stay. */
interface ElbowRoute {
  map: Map<string, MavisElement> | undefined;
  /** What it was let run through (see `passThrough`) */
  passing: string | null;
  start: MavisElement | undefined;
  end: MavisElement | undefined;
  /** How wide its label was. */
  label: number;
  near: MavisElement[];
  /** Drawn the way it went before, for now (see `elbowBudget.ts`). */
  behind: boolean;
  points: [number, number][];
}
const elbowRoutes = new WeakMap<LinearElement, ElbowRoute>();

/**
 * The shapes connectors route around, by diagram, for one elements map
 * (maps are built afresh when elements change, so one pass per map).
 */
const obstaclesByMap = new WeakMap<Map<string, MavisElement>, Map<string, MavisElement[]>>();
function obstaclesOn(map: Map<string, MavisElement>, diagramId: string): MavisElement[] {
  let byDiagram = obstaclesByMap.get(map);
  if (!byDiagram) {
    byDiagram = new Map();
    for (const el of map.values()) {
      if (!isElbowObstacle(el)) continue;
      const list = byDiagram.get(el.diagramId);
      if (list) list.push(el);
      else byDiagram.set(el.diagramId, [el]);
    }
    obstaclesByMap.set(map, byDiagram);
  }
  return byDiagram.get(diagramId) ?? [];
}

const boxOf = (shape: MavisElement): ElbowBox => (shape.angle ? getVisualBounds(shape) : shape);

/**
 * A shape elbow connectors don't go around for now: it's being put down on
 * one, to become a step of it (null: they go around everything).
 */
let passing: string | null = null;
export function passThrough(id: string | null): void {
  passing = id;
}

/**
 * An elbow connector's route (element-local points): its own points when
 * someone has shaped it by hand; otherwise around the shapes it joins and
 * any others on its diagram in the way (`routeElbow`). Cached per connector
 * object, the shape objects it's bound to and the shapes near it: drawing,
 * arrowheads, the label and hit testing each ask for it every frame. Treat
 * the result as read-only.
 */
export function computeElbowPoints(
  element: LinearElement,
  elementsMap?: Map<string, MavisElement>,
): [number, number][] {
  if (element.elbowManualRoute && element.points.length > 2) {
    return element.points.map((p) => [...p] as [number, number]);
  }

  const pts = element.points;
  const start: [number, number] = [element.x + pts[0][0], element.y + pts[0][1]];
  const last = pts[pts.length - 1];
  const end: [number, number] = [element.x + last[0], element.y + last[1]];
  const live = (id: string | undefined) => {
    const shape = id ? elementsMap?.get(id) : undefined;
    return shape && !shape.isDeleted ? shape : undefined;
  };
  const startShape = live(element.startBinding?.elementId);
  const endShape = live(element.endBinding?.elementId);
  const label = labelWidth(element, elementsMap);
  const cached = elbowRoutes.get(element);
  const same = (c: ElbowRoute) =>
    c.start === startShape && c.end === endShape && c.label === label;
  // Same map: nothing on the diagram has changed since
  if (cached && cached.map === elementsMap && cached.passing === passing && same(cached)) {
    return cached.points;
  }

  // Other shapes near the straight line between the ends (the router
  // looks closer); a new map with the same ones nearby keeps the route
  const near: MavisElement[] = [];
  if (elementsMap) {
    const reach = ELBOW_OBSTACLE_REACH + 40;
    const x0 = Math.min(start[0], end[0]) - reach;
    const x1 = Math.max(start[0], end[0]) + reach;
    const y0 = Math.min(start[1], end[1]) - reach;
    const y1 = Math.max(start[1], end[1]) + reach;
    for (const el of obstaclesOn(elementsMap, element.diagramId)) {
      if (el === startShape || el === endShape || el.id === passing) continue;
      const b = boxOf(el);
      if (b.x > x1 || b.x + b.width < x0 || b.y > y1 || b.y + b.height < y0) continue;
      near.push(el);
    }
  }
  if (
    cached &&
    !cached.behind &&
    same(cached) &&
    cached.near.length === near.length &&
    cached.near.every((el, i) => el === near[i])
  ) {
    cached.map = elementsMap;
    cached.passing = passing;
    return cached.points;
  }

  // Around the shapes, leaving and arriving through the joined ones' sides
  // (in its lane, beside others joining the same two shapes)
  const { x: ox, y: oy, elbowTurns: turns } = element;
  const startBox = startShape ? boxOf(startShape) : null;
  const endBox = endShape ? boxOf(endShape) : null;
  const boxes = near.map(boxOf);
  const lane = elbowLane(element, start, end, startShape, endShape);
  const seen = [start[0] - ox, start[1] - oy, end[0] - ox, end[1] - oy, lane, label];
  for (const b of [startBox, endBox, ...boxes]) {
    if (b) seen.push(b.x - ox, b.y - oy, b.width, b.height);
    else seen.push(Infinity);
  }
  const from = canTurn(turns) ? [...seen, ...turns] : seen;
  const { points, behind } = routeFor(element.id, [ox, oy], from, () =>
    routeElbow(start, end, startBox, endBox, boxes, lane, label, turns).map(
      ([x, y]) => [x - ox, y - oy] as [number, number],
    ),
  );
  elbowRoutes.set(element, {
    map: elementsMap,
    passing,
    start: startShape,
    end: endShape,
    label,
    near,
    behind,
    points,
  });
  return points;
}

/** A curved connector's stretches (local coordinates), as drawn. */
function curveOf(el: LinearElement, elementsMap?: Map<string, MavisElement>): CurveSegment[] {
  return curveSegments(el, (id) => elementsMap?.get(id));
}

/** The way a curve without bends goes: from `points[0]`, at 0–1. */
function onArc(el: LinearElement, elementsMap?: Map<string, MavisElement>): (t: number) => Point {
  const [x, y] = el.points[0];
  const [{ cp1, cp2, end }] = curveOf(el, elementsMap);
  return (t) => cubicPoint({ x, y }, cp1, cp2, end, t);
}

/** The way a connector goes as drawn, as an SVG path in canvas coordinates. */
export function connectorPath(el: LinearElement, elementsMap?: Map<string, MavisElement>): string {
  if (el.points.length === 0) return '';
  const at = (x: number, y: number) => `${el.x + x} ${el.y + y}`;
  if (el.routingMode === 'curved' && el.points.length > 1) {
    const stretches = curveOf(el, elementsMap).map(
      ({ cp1, cp2, end }) => `C${at(cp1.x, cp1.y)} ${at(cp2.x, cp2.y)} ${at(end.x, end.y)}`,
    );
    return `M${at(...el.points[0])}${stretches.join('')}`;
  }
  const route = el.routingMode === 'elbow' ? computeElbowPoints(el, elementsMap) : el.points;
  return `M${route.map(([x, y]) => at(x, y)).join('L')}`;
}

/** The way a connector goes as drawn, as points in canvas coordinates (a curve in short stretches). */
export function drawnRoute(el: LinearElement, elementsMap?: Map<string, MavisElement>): Point[] {
  const at = (x: number, y: number): Point => ({ x: el.x + x, y: el.y + y });
  if (el.routingMode === 'curved' && el.points.length > 1) {
    let from: Point = { x: el.points[0][0], y: el.points[0][1] };
    const route = [at(from.x, from.y)];
    for (const { cp1, cp2, end } of curveOf(el, elementsMap)) {
      for (let i = 1; i <= 12; i++) {
        const p = cubicPoint(from, cp1, cp2, end, i / 12);
        route.push(at(p.x, p.y));
      }
      from = end;
    }
    return route;
  }
  const route = el.routingMode === 'elbow' ? computeElbowPoints(el, elementsMap) : el.points;
  return route.map(([x, y]) => at(x, y));
}

/**
 * Where a connector's label is drawn: `labelPosition` (the middle when
 * unset) of the way along it as drawn: an elbow connector's route, a
 * two-point curve's arc, otherwise through its points. Beside it, when it's
 * too short to hold the label and still look like an arrow; as far off it as
 * it was dragged, when it was (`labelOffset`).
 */
export function connectorLabelPoint(
  el: LinearElement,
  elementsMap?: Map<string, MavisElement>,
): Point {
  const t = el.labelPosition ?? 0.5;
  if (el.points.length === 0) return { x: el.x, y: el.y };
  const off = el.labelOffset;
  const placed = (route: [number, number][], on: readonly [number, number]): Point => {
    if (off) return { x: el.x + on[0] + off[0], y: el.y + on[1] + off[1] };
    const label = elementsMap ? labelOf(el, elementsMap) : null;
    const [x, y] = labelBesideShort(route, on, label);
    return { x: el.x + x, y: el.y + y };
  };
  if (el.routingMode === 'curved' && el.points.length === 2) {
    const arc = onArc(el, elementsMap);
    const at = arc(t);
    const drawn = Array.from({ length: 13 }, (_, i): [number, number] => {
      const p = arc(i / 12);
      return [p.x, p.y];
    });
    return placed(drawn, [at.x, at.y]);
  }
  const route = el.routingMode === 'elbow' ? computeElbowPoints(el, elementsMap) : el.points;
  // An elbow one in a fan-out or fan-in: on its own leg, not the shared trunk
  if (el.routingMode === 'elbow' && el.labelPosition === undefined && !off && elementsMap) {
    const own = elbowLabelPoint(
      route,
      connectorsOn(elementsMap, el.startBinding?.elementId),
      connectorsOn(elementsMap, el.endBinding?.elementId),
      labelOf(el, elementsMap),
    );
    if (own) return { x: el.x + own[0], y: el.y + own[1] };
  }
  return placed(route, pointAlongPolyline(route, t));
}

/**
 * A connector's label as large as its words are drawn, and what it hides of
 * its line and of others.
 */
export function connectorLabelBackdrop(
  el: LinearElement,
  size: { width: number; height: number },
  at: Point,
  elementsMap?: Map<string, MavisElement>,
): ElbowBox {
  const route = drawnRoute(el, elementsMap).map(({ x, y }): [number, number] => [x, y]);
  const bends = el.routingMode === 'curved' ? [] : route;
  const line = { route, bends, strokeWidth: el.strokeWidth };
  return hiddenByLabel(line, [at.x, at.y], size);
}

/** A connector's label, for its size. */
function labelOf(el: LinearElement, elementsMap: Map<string, MavisElement>): MavisElement | null {
  for (const bound of el.boundElements) {
    const label = bound.type === 'text' ? elementsMap.get(bound.id) : undefined;
    if (label && !label.isDeleted) return label;
  }
  return null;
}

/** How many connectors a shape has (0 for none, or no shape). */
function connectorsOn(elementsMap: Map<string, MavisElement>, id: string | undefined): number {
  const shape = id ? elementsMap.get(id) : undefined;
  if (!shape) return 0;
  let n = 0;
  for (const b of shape.boundElements ?? []) {
    if (b.type !== 'arrow' && b.type !== 'line') continue;
    const c = elementsMap.get(b.id);
    if (c && !c.isDeleted) n++;
  }
  return n;
}

/**
 * How far along a connector as drawn (0–1) the point on it nearest to `p`
 * is: where its label goes when slid to `p`.
 */
export function connectorFractionNear(
  el: LinearElement,
  p: Point,
  elementsMap?: Map<string, MavisElement>,
): number {
  const local = { x: p.x - el.x, y: p.y - el.y };
  if (el.routingMode === 'curved' && el.points.length === 2) {
    // Along the arc as its label is placed on it (by its parameter)
    const arc = onArc(el, elementsMap);
    let best = Infinity;
    let at = 0.5;
    for (let i = 0; i <= 64; i++) {
      const q = arc(i / 64);
      const d = Math.hypot(q.x - local.x, q.y - local.y);
      if (d < best) {
        best = d;
        at = i / 64;
      }
    }
    return at;
  }
  const route = el.routingMode === 'elbow' ? computeElbowPoints(el, elementsMap) : el.points;
  return fractionAlongPolyline(route, local);
}

/** A label dragged this near its line (on screen) is on it. */
const LABEL_STICKS = 12;
/** …and one dragged this near to right beside it is right beside it. */
const LABEL_SNAPS = 8;

/**
 * Where a connector's label is once its middle is dragged to `p`: that far
 * along it, and off it unless it's all but on it. Beside the line it stops
 * where it just clears it.
 */
export function labelDraggedTo(
  el: LinearElement,
  p: Point,
  zoom: number,
  elementsMap: Map<string, MavisElement>,
): Pick<LinearElement, 'labelPosition' | 'labelOffset'> {
  // Kept clear of the ends, where the arrowheads are
  const labelPosition = Math.min(0.95, Math.max(0.05, connectorFractionNear(el, p, elementsMap)));
  const on = connectorLabelPoint({ ...el, labelPosition, labelOffset: [0, 0] }, elementsMap);
  const [dx, dy] = [p.x - on.x, p.y - on.y];
  const away = Math.hypot(dx, dy);
  if (away * zoom <= LABEL_STICKS) return { labelPosition, labelOffset: undefined };
  const label = labelOf(el, elementsMap);
  const clear = label
    ? (Math.abs(dx / away) * label.width + Math.abs(dy / away) * label.height) / 2 + LABEL_BESIDE
    : away;
  const by = Math.abs(away - clear) * zoom <= LABEL_SNAPS ? clear / away : 1;
  const tenth = (n: number) => Math.round(n * 10) / 10;
  return { labelPosition, labelOffset: [tenth(dx * by), tenth(dy * by)] };
}

/**
 * Hit test whether a canvas point hits a specific inner segment of an elbow arrow.
 * Returns the segment index and orientation, or null if no segment was hit.
 * Skips the first and last segments (departure/approach to bindings).
 */
export function hitTestElbowSegment(
  canvasPoint: Point,
  element: LinearElement,
  elementsMap?: Map<string, MavisElement>,
  tolerance: number = 8,
): ElbowSegmentHit | null {
  const elbowPoints = computeElbowPoints(element, elementsMap);
  if (elbowPoints.length < 3) return null;

  // Skip first (index 0) and last segment — those connect to bindings
  const startIdx = 1;
  const endIdx = elbowPoints.length - 2;

  for (let i = startIdx; i < endIdx; i++) {
    const ax = element.x + elbowPoints[i][0];
    const ay = element.y + elbowPoints[i][1];
    const bx = element.x + elbowPoints[i + 1][0];
    const by = element.y + elbowPoints[i + 1][1];

    const dist = distanceToSegment(canvasPoint, { x: ax, y: ay }, { x: bx, y: by });
    if (dist <= tolerance) {
      const orientation = getSegmentOrientation(elbowPoints[i], elbowPoints[i + 1]);
      if (orientation === 'diagonal') continue; // skip non-axis-aligned
      return { segmentIndex: i, orientation };
    }
  }

  return null;
}

/**
 * Distance from a point to a line segment.
 */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

/**
 * Test if a point hits a text element (simple bounding box).
 */
function hitTestText(local: Point, element: MavisElement): boolean {
  return (
    local.x >= 0 &&
    local.x <= element.width &&
    local.y >= 0 &&
    local.y <= element.height
  );
}

/** On a frame's name. */
function onFrameTitle(point: Point, frame: FrameElement, extra = 0): boolean {
  const title = frameTitleBox(frame, hitZoom);
  return !!title && pointInBounds(point.x, point.y, grown(title, extra));
}

const grown = (b: Bounds, by: number): Bounds => ({
  x: b.x - by,
  y: b.y - by,
  width: b.width + by * 2,
  height: b.height + by * 2,
});

/**
 * A frame answers on its outline and its name only: inside it, the canvas
 * is as open as anywhere (a drag there selects what's in it).
 */
function hitTestFrame(point: Point, frame: FrameElement): boolean {
  if (onFrameTitle(point, frame)) return true;
  const reach = HIT_TOLERANCE + frame.strokeWidth / 2;
  if (!pointInBounds(point.x, point.y, grown(frame, reach))) return false;
  return !(
    point.x > frame.x + reach &&
    point.x < frame.x + frame.width - reach &&
    point.y > frame.y + reach &&
    point.y < frame.y + frame.height - reach
  );
}

/**
 * Hit test a single element against a canvas-coordinate point.
 */
export function hitTestElement(canvasPoint: Point, element: MavisElement, elementsMap?: Map<string, MavisElement>): boolean {
  if (element.isDeleted) return false;

  // For linear elements, use polyline testing directly in canvas space
  if (element.type === 'line' || element.type === 'arrow' || element.type === 'freedraw') {
    return hitTestPolyline(canvasPoint, element, elementsMap);
  }

  if (element.type === 'frame') return hitTestFrame(canvasPoint, element);

  const local = toLocalCoords(canvasPoint, element);

  switch (element.type) {
    case 'rectangle': {
      // A pattern: its silhouette (beside a person's head is empty space)
      const polys = stencilOutline(
        (element as RectangleElement).stencil,
        element.width,
        element.height,
      );
      if (polys) {
        return pointInOutline(polys, local.x, local.y, HIT_TOLERANCE + element.strokeWidth / 2);
      }
      return hitTestRectangle(local, element);
    }
    case 'image':
    case 'portal':
      return hitTestRectangle(local, element);
    case 'ellipse':
      return hitTestEllipse(local, element);
    case 'diamond':
    case 'triangle':
      return hitTestDiamond(local, element);
    case 'text': {
      // (A connector's label is where its connector puts it)
      const on = element.containerId ? elementsMap?.get(element.containerId) : undefined;
      if (on?.type !== 'arrow' && on?.type !== 'line') return hitTestText(local, element);
      const { x, y } = connectorLabelPoint(on, elementsMap);
      const { width, height } = element;
      const at = { x: canvasPoint.x - x + width / 2, y: canvasPoint.y - y + height / 2 };
      return hitTestText(at, element);
    }
    default:
      return hitTestRectangle(local, element);
  }
}

/** Shapes whose inside is part of them even without a fill (cards, pictures). */
const SOLID_TYPES = new Set(['image', 'portal', 'text', 'table']);

/**
 * Does the eraser, at `point` with `radius` (canvas units), touch this
 * element? Lines and drawings where the trail crosses them; a shape on its
 * outline, or anywhere inside if it's filled (brushing through an empty
 * frame to reach what's in it doesn't erase the frame).
 */
export function hitTestEraser(
  point: Point,
  element: MavisElement,
  elementsMap: Map<string, MavisElement> | undefined,
  radius: number,
): boolean {
  if (element.isDeleted) return false;
  if (element.type === 'line' || element.type === 'arrow' || element.type === 'freedraw') {
    return hitTestPolyline(point, element, elementsMap, radius);
  }
  // A frame only by its name: rubbing out what's in it, or by its edge, leaves it
  if (element.type === 'frame') return onFrameTitle(point, element, radius);
  const filled = SOLID_TYPES.has(element.type) || element.backgroundColor !== 'transparent';
  const local = toLocalCoords(point, element);
  const reach = HIT_TOLERANCE + element.strokeWidth / 2 + radius;
  const { width: w, height: h } = element;
  switch (element.type) {
    case 'ellipse': {
      const rx = w / 2;
      const ry = h / 2;
      const dx = local.x - rx;
      const dy = local.y - ry;
      const inside = (ox: number, oy: number) =>
        ox > 0 && oy > 0 && (dx * dx) / (ox * ox) + (dy * dy) / (oy * oy) <= 1;
      if (!inside(rx + reach, ry + reach)) return false;
      return filled || !inside(rx - reach, ry - reach);
    }
    case 'diamond':
    case 'triangle': {
      const hw = w / 2;
      const hh = h / 2;
      const d = (ox: number, oy: number) =>
        ox > 0 && oy > 0 && Math.abs(local.x - hw) / ox + Math.abs(local.y - hh) / oy <= 1;
      if (!d(hw + reach, hh + reach)) return false;
      return filled || !d(hw - reach, hh - reach);
    }
    default: {
      const inOuter =
        local.x >= -reach && local.x <= w + reach && local.y >= -reach && local.y <= h + reach;
      if (!inOuter) return false;
      if (filled) return true;
      const inInner =
        local.x > reach && local.x < w - reach && local.y > reach && local.y < h - reach;
      return !inInner;
    }
  }
}

/** Ray casting: is the point inside the polygon (closed implicitly)? */
export function pointInPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** Points that outline an element: a line's points, or a (turned) shape's corners. */
function outlinePoints(element: MavisElement): Point[] {
  if (element.type === 'line' || element.type === 'arrow' || element.type === 'freedraw') {
    const linear = element as LinearElement;
    return (linear.points ?? []).map(([x, y]) => ({ x: element.x + x, y: element.y + y }));
  }
  const { x, y, width: w, height: h, angle } = element;
  const corners = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
  if (!angle) return corners;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return corners.map((p) => ({
    x: cx + (p.x - cx) * cos - (p.y - cy) * sin,
    y: cy + (p.x - cx) * sin + (p.y - cy) * cos,
  }));
}

/**
 * Elements a lasso encloses: all of their outline inside the drawn loop.
 * Labels come with their shapes, as with box selection.
 */
export function hitTestLasso(polygon: Point[], elements: MavisElement[]): MavisElement[] {
  if (polygon.length < 3) return [];
  // Anything with a point outside the lasso's box can't be inside the lasso:
  // that rules most shapes out without testing them against every lasso point
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of polygon) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return elements.filter((el) => {
    if (el.isDeleted) return false;
    if (el.type === 'text' && el.containerId) return false;
    const points = outlinePoints(el);
    if (points.length === 0) return false;
    for (const p of points) {
      if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) return false;
    }
    return points.every((p) => pointInPolygon(p, polygon));
  });
}

/**
 * Find the topmost element hit at a canvas-coordinate point.
 * Elements are ordered by layerIndex (last = top).
 */
export function hitTestElements(
  canvasPoint: Point,
  elements: MavisElement[],
): MavisElement | null {
  // Build map for elbow routing lookups
  const map = new Map<string, MavisElement>();
  for (const el of elements) map.set(el.id, el);

  // Iterate in reverse to find topmost element first
  for (let i = elements.length - 1; i >= 0; i--) {
    if (hitTestElement(canvasPoint, elements[i], map)) {
      return resolveLabelToContainer(elements[i], map);
    }
  }
  return null;
}

/**
 * A label is part of its shape: clicking it selects (and drags) the shape.
 * Editing the label happens through a double-click on the shape.
 */
function resolveLabelToContainer(
  el: MavisElement,
  map: Map<string, MavisElement>,
): MavisElement {
  if (el.type === 'text' && el.containerId) {
    const container = map.get(el.containerId);
    if (container && !container.isDeleted) return container;
  }
  return el;
}

/**
 * Elements picked by a selection rectangle (canvas coordinates).
 *
 * - `intersect` (default, like tldraw and Figma): anything the rectangle
 *   touches. Connectors count only if the rectangle crosses the line itself,
 *   not just its bounding box, so a long diagonal arrow isn't grabbed by
 *   accident.
 * - `contain` (Ctrl/Cmd held, Excalidraw's default): only elements entirely
 *   inside the rectangle.
 */
export function hitTestSelectionBox(
  selectionBounds: Bounds,
  elements: MavisElement[],
  mode: 'intersect' | 'contain' = 'intersect',
): MavisElement[] {
  return elements.filter((element) => {
    if (element.isDeleted) return false;
    // Labels come along with their shape, never on their own
    if (element.type === 'text' && element.containerId) return false;
    const visual = getVisualBounds(element);
    // A frame is where the box is drawn, not one of the things in it, unless it's all inside
    if (mode === 'contain' || element.type === 'frame') {
      return boundsContain(selectionBounds, visual);
    }
    if (!boundsOverlap(selectionBounds, visual)) return false;
    if (
      (element.type === 'line' || element.type === 'arrow' || element.type === 'freedraw') &&
      element.points.length > 1
    ) {
      return polylineTouchesRect(element.x, element.y, element.points, selectionBounds);
    }
    return true;
  });
}

function boundsContain(outer: Bounds, inner: Bounds): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

function pointInBounds(x: number, y: number, b: Bounds): boolean {
  return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
}

/** Proper crossing of segments AB and CD. */
function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = (d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x);
  const d2 = (d.x - c.x) * (b.y - c.y) - (d.y - c.y) * (b.x - c.x);
  const d3 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d4 = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** True if any point of a polyline lies inside the rectangle or a segment crosses it. */
function polylineTouchesRect(
  originX: number,
  originY: number,
  points: [number, number][],
  rect: Bounds,
): boolean {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  const corners: Point[] = [
    { x: rect.x, y: rect.y },
    { x: right, y: rect.y },
    { x: right, y: bottom },
    { x: rect.x, y: bottom },
  ];
  let prev: Point | null = null;
  for (const [px, py] of points) {
    const p = { x: originX + px, y: originY + py };
    if (pointInBounds(p.x, p.y, rect)) return true;
    if (prev) {
      for (let i = 0; i < 4; i++) {
        if (segmentsCross(prev, p, corners[i], corners[(i + 1) % 4])) return true;
      }
    }
    prev = p;
  }
  return false;
}

/**
 * The part of the canvas a diagram's elements take, to frame them in the
 * view: connectors along the way they're drawn (the corners kept in a file
 * may be from before its shapes moved), a frame with its name above it.
 */
export function contentBounds(
  elements: MavisElement[],
  elementsMap: Map<string, MavisElement>,
): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    const drawn =
      isPointBased(el) &&
      (el as LinearElement).routingMode === 'elbow' &&
      (el as LinearElement).points.length > 1
        ? { ...el, points: computeElbowPoints(el as LinearElement, elementsMap) }
        : el;
    const b = getVisualBounds(drawn as MavisElement);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, el.type === 'frame' ? b.y - FRAME_TITLE.height - FRAME_TITLE.gap : b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Union of the visual bounds of `elements` (null when empty). */
export function unionVisualBounds(elements: MavisElement[]): Bounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    const b = getVisualBounds(el);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * The box drawn around a selection, with its resize handles. Connectors have
 * their own endpoint handles, so when shapes are selected too the frame wraps
 * the shapes only. The renderer and the handle hit-test both use this, so a
 * handle is clickable exactly where it's drawn. Null when only connectors
 * are selected.
 */
export function selectionFrameBounds(selected: MavisElement[]): Bounds | null {
  const live = selected.filter((e) => !e.isDeleted);
  const shapes = live.filter((e) => e.type !== 'arrow' && e.type !== 'line');
  if (shapes.length === 0) return null;
  return unionVisualBounds(shapes.length === live.length ? live : shapes);
}

/** A selection frame, turned with the shape when a single rotated shape is selected. */
export interface SelectionFrame {
  /** Unrotated box; drawn rotated by `angle` around its centre. */
  bounds: Bounds;
  angle: number;
  /** Can't be turned (a frame is among it): no rotation handle. */
  upright?: boolean;
  /** A label is below it: the rotation handle is off its top corner instead. */
  labelBelow?: boolean;
}

/**
 * Frame for the selection: a single rotated shape gets a frame turned with
 * it (Excalidraw, tldraw, Figma); anything else an axis-aligned box.
 */
export function selectionFrame(selected: MavisElement[]): SelectionFrame | null {
  const live = selected.filter((e) => !e.isDeleted);
  const below = live.some((el) => sideOfLabel(el) === 'bottom') && { labelBelow: true };
  if (live.length === 1 && live[0].angle && !isPointBased(live[0])) {
    return { bounds: getElementBounds(live[0]), angle: live[0].angle, ...below };
  }
  const bounds = selectionFrameBounds(live);
  if (!bounds) return null;
  return live.some((el) => el.type === 'frame')
    ? { bounds, angle: 0, upright: true }
    : { bounds, angle: 0, ...below };
}

/** Which side of a shape its label is beside it on, if it isn't inside. */
const sideOfLabel = (el: MavisElement) =>
  labelSideOf({ ...el, stencil: el.type === 'rectangle' ? el.stencil : undefined });

/** The labels of `shapes` that are beside them: part of how one looks, though not of its box. */
export function labelsBeside(
  shapes: readonly MavisElement[],
  get: (id: string) => MavisElement | undefined,
): MavisElement[] {
  return shapes.flatMap((el) =>
    sideOfLabel(el)
      ? el.boundElements.flatMap(({ id, type }) => {
          const label = type === 'text' ? get(id) : undefined;
          return label && !label.isDeleted ? [label] : [];
        })
      : [],
  );
}

function isPointBased(element: MavisElement): boolean {
  return element.type === 'line' || element.type === 'arrow' || element.type === 'freedraw';
}

/**
 * Bounds of what's actually drawn: linear elements are measured by their
 * points, rotated shapes by their turned corners.
 */
export function getVisualBounds(element: MavisElement): Bounds {
  if (isPointBased(element) && (element as LinearElement).points.length > 0) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [px, py] of (element as LinearElement).points) {
      minX = Math.min(minX, element.x + px);
      minY = Math.min(minY, element.y + py);
      maxX = Math.max(maxX, element.x + px);
      maxY = Math.max(maxY, element.y + py);
    }
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }
  if (element.angle) {
    const cx = element.x + element.width / 2;
    const cy = element.y + element.height / 2;
    const cos = Math.abs(Math.cos(element.angle));
    const sin = Math.abs(Math.sin(element.angle));
    const halfW = (element.width * cos + element.height * sin) / 2;
    const halfH = (element.width * sin + element.height * cos) / 2;
    return { x: cx - halfW, y: cy - halfH, width: halfW * 2, height: halfH * 2 };
  }
  return getElementBounds(element);
}

function boundsOverlap(a: Bounds, b: Bounds): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/**
 * Get the resize handle positions for a set of selected elements.
 */
export function getResizeHandles(bounds: Bounds): { handle: ResizeHandle; x: number; y: number }[] {
  const { x, y, width, height } = bounds;
  const hs = HANDLE_SIZE / 2;
  return [
    { handle: 'top-left', x: x - hs, y: y - hs },
    { handle: 'top-center', x: x + width / 2 - hs, y: y - hs },
    { handle: 'top-right', x: x + width - hs, y: y - hs },
    { handle: 'middle-left', x: x - hs, y: y + height / 2 - hs },
    { handle: 'middle-right', x: x + width - hs, y: y + height / 2 - hs },
    { handle: 'bottom-left', x: x - hs, y: y + height - hs },
    { handle: 'bottom-center', x: x + width / 2 - hs, y: y + height - hs },
    { handle: 'bottom-right', x: x + width - hs, y: y + height - hs },
  ];
}

/** Gap between the selection outline and the selected bounds, in screen pixels. */
export const SELECTION_PADDING_PX = 4;
/** Half the clickable size of a resize handle, in screen pixels (generous on purpose). */
const HANDLE_HIT_HALF_PX = 7;
/** Fingers and pens get bigger handles to hit (tldraw does the same for coarse pointers). */
const COARSE_HANDLE_HIT_HALF_PX = 12;
/**
 * How far out from the selection outline's bottom-left corner the rotation
 * handle is, each way, in screen pixels: off the sides, where the arrows to
 * the next shape are (Miro).
 */
export const ROTATION_HANDLE_OFFSET_PX = 16;
/** Drawn radius of the rotation handle, in screen pixels. */
export const ROTATION_HANDLE_RADIUS_PX = 9;
/** How far either side of the outline a side can be grabbed to resize (screen pixels). */
const SIDE_GRAB_OUT_PX = 6;
const SIDE_GRAB_IN_PX = 3;

/**
 * Test if a point hits a resize handle. Returns the handle if hit, null otherwise.
 * Uses the same geometry the renderer draws: handles centred on the corners and
 * edge midpoints of the selection outline, sized in screen pixels.
 */
/**
 * The resize handles a selection shows: all eight, except on something small
 * on screen, where side handles would crowd the corners: a side pair goes
 * when its corners are under 30 px apart, and a tiny selection keeps only
 * its bottom-right corner, so the shape itself stays visible (Excalidraw).
 */
export function shownResizeHandles(bounds: Bounds, zoom = 1): ResizeHandle[] {
  const pad = SELECTION_PADDING_PX * 2;
  const across = bounds.width * zoom + pad;
  const down = bounds.height * zoom + pad;
  if (across < 24 && down < 24) return ['bottom-right'];
  const shown: ResizeHandle[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
  if (across >= 30) shown.push('top-center', 'bottom-center');
  if (down >= 30) shown.push('middle-left', 'middle-right');
  return shown;
}

export function hitTestResizeHandle(
  canvasPoint: Point,
  selectionBounds: Bounds,
  zoom = 1,
  halfPx = HANDLE_HIT_HALF_PX,
): ResizeHandle | null {
  const pad = SELECTION_PADDING_PX / zoom;
  const half = halfPx / zoom;
  const x = selectionBounds.x - pad;
  const y = selectionBounds.y - pad;
  const w = selectionBounds.width + pad * 2;
  const h = selectionBounds.height + pad * 2;
  const corners: [ResizeHandle, number, number][] = [
    ['top-left', x, y],
    ['top-right', x + w, y],
    ['bottom-left', x, y + h],
    ['bottom-right', x + w, y + h],
  ];
  const shown = shownResizeHandles(selectionBounds, zoom);
  for (const [handle, cx, cy] of corners) {
    if (!shown.includes(handle)) continue;
    if (Math.abs(canvasPoint.x - cx) <= half && Math.abs(canvasPoint.y - cy) <= half) {
      return handle;
    }
  }
  // Anywhere along a side (Figma, Excalidraw), a finger with more room; just
  // inside the outline is the shape's own edge, which moves it
  const out = Math.max(SIDE_GRAB_OUT_PX, halfPx - 1) / zoom;
  const within = SIDE_GRAB_IN_PX / zoom;
  const { x: px, y: py } = canvasPoint;
  const near = (outside: number) => outside >= -within && outside <= out;
  const sides: [ResizeHandle, boolean][] = [
    ['top-center', near(y - py) && px >= x && px <= x + w],
    ['bottom-center', near(py - (y + h)) && px >= x && px <= x + w],
    ['middle-left', near(x - px) && py >= y && py <= y + h],
    ['middle-right', near(px - (x + w)) && py >= y && py <= y + h],
  ];
  return sides.find(([handle, hit]) => hit && shown.includes(handle))?.[0] ?? null;
}

/** Centre of the rotation handle (canvas coordinates), turned with the frame. */
export function rotationHandleCenter(frame: SelectionFrame, zoom = 1): Point {
  const b = frame.bounds;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const out = (SELECTION_PADDING_PX + ROTATION_HANDLE_OFFSET_PX) / zoom;
  const local = { x: b.x - out, y: frame.labelBelow ? b.y - out : b.y + b.height + out };
  if (!frame.angle) return local;
  const cos = Math.cos(frame.angle);
  const sin = Math.sin(frame.angle);
  const dx = local.x - cx;
  const dy = local.y - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

/**
 * Which transform handle of a selection frame is under the point: the
 * rotation handle off its corner, or a corner or side to resize by.
 * Works on rotated frames; `coarse` (touch, pen) enlarges the targets.
 */
export function hitTestTransformHandle(
  canvasPoint: Point,
  frame: SelectionFrame,
  zoom = 1,
  coarse = false,
): { kind: 'rotate' } | { kind: 'resize'; handle: ResizeHandle } | null {
  const halfPx = coarse ? COARSE_HANDLE_HIT_HALF_PX : HANDLE_HIT_HALF_PX;
  const rotation = rotationHandleCenter(frame, zoom);
  const turnPx = Math.max(halfPx, ROTATION_HANDLE_RADIUS_PX);
  if (
    !frame.upright &&
    Math.hypot(canvasPoint.x - rotation.x, canvasPoint.y - rotation.y) <= turnPx / zoom
  ) {
    return { kind: 'rotate' };
  }
  let local = canvasPoint;
  if (frame.angle) {
    const b = frame.bounds;
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    const cos = Math.cos(-frame.angle);
    const sin = Math.sin(-frame.angle);
    const dx = canvasPoint.x - cx;
    const dy = canvasPoint.y - cy;
    local = { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  }
  const handle = hitTestResizeHandle(local, frame.bounds, zoom, halfPx);
  return handle ? { kind: 'resize', handle } : null;
}

/** True if the point is inside the (possibly rotated) selection outline. */
export function frameContainsPoint(frame: SelectionFrame, point: Point, zoom = 1): boolean {
  const b = frame.bounds;
  const pad = SELECTION_PADDING_PX / zoom;
  let p = point;
  if (frame.angle) {
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    const cos = Math.cos(-frame.angle);
    const sin = Math.sin(-frame.angle);
    p = {
      x: cx + (point.x - cx) * cos - (point.y - cy) * sin,
      y: cy + (point.x - cx) * sin + (point.y - cy) * cos,
    };
  }
  return p.x >= b.x - pad && p.x <= b.x + b.width + pad && p.y >= b.y - pad && p.y <= b.y + b.height + pad;
}

// ─── Binding support ─────────────────────────────────────

const BINDING_THRESHOLD = 20;

/**
 * Shape types that can be arrow binding targets.
 */
const BINDABLE_TYPES = new Set([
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
 * Is it a shape connectors attach to, or a picture? (Words on their own hold
 * them too, but don't offer to: see `findBindingTarget`.)
 */
export function isBindable(element: MavisElement): boolean {
  return BINDABLE_TYPES.has(element.type);
}

/**
 * The shape an arrow endpoint here connects to, and how far outside its
 * outline the end sits (`gap`). Anywhere over a shape connects to it
 * (the topmost one, gap 0: the end goes onto the outline), as in Excalidraw
 * and tldraw; otherwise the nearest outline within `threshold`. Words on
 * their own hold one put on them, or right beside them with no shape as near:
 * those written on a shape are part of what it says.
 *
 * @param canvasX - X coordinate in canvas space
 * @param canvasY - Y coordinate in canvas space
 * @param elements - All visible elements, bottom to top
 * @param excludeIds - Element IDs to exclude (e.g., the arrow being drawn)
 * @param threshold - How far outside an outline still connects, in canvas units
 *   (callers pass a screen distance divided by the zoom)
 */
export function findBindingTarget(
  canvasX: number,
  canvasY: number,
  elements: MavisElement[],
  excludeIds: Set<string> = new Set(),
  threshold: number = BINDING_THRESHOLD,
): { element: MavisElement; gap: number } | null {
  const point: Point = { x: canvasX, y: canvasY };
  let best: { element: MavisElement; gap: number } | null = null;
  let bestDist = threshold;

  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.isDeleted || excludeIds.has(el.id) || !BINDABLE_TYPES.has(el.type)) {
      continue;
    }

    if (containsPoint(point, el)) return { element: el, gap: 0 };
    const dist = distanceToElementEdge(point, el);
    if (dist <= bestDist) {
      bestDist = dist;
      best = { element: el, gap: dist };
    }
  }

  const wordsWithin = (reach: number) => {
    for (let i = elements.length - 1; i >= 0; i--) {
      const el = elements[i];
      if (el.isDeleted || excludeIds.has(el.id) || !isFreeText(el)) continue;
      if (containsPoint(point, el) || distanceToElementEdge(point, el) <= reach) return el;
    }
    return null;
  };
  const words = wordsWithin(0) ?? (best ? null : wordsWithin(threshold / 2));
  return words ? { element: words, gap: 0 } : best;
}

/**
 * The frame a connector's end here joins, for all that's in it: on its name,
 * or near its edge (`outside` it, `inside` it). Its middle is as open as the
 * canvas. The innermost one, where they meet.
 */
export function findFrameTarget(
  point: Point,
  elements: MavisElement[],
  excludeIds: Set<string>,
  outside: number,
  inside: number,
): FrameElement | null {
  let best: FrameElement | null = null;
  for (const el of elements) {
    if (el.type !== 'frame' || el.isDeleted || excludeIds.has(el.id)) continue;
    if (best && best.width * best.height <= el.width * el.height) continue;
    const { x, y } = point;
    const isNear =
      pointInBounds(x, y, grown(el, outside)) && !pointInBounds(x, y, grown(el, -inside));
    if (isNear || onFrameTitle(point, el)) best = el;
  }
  return best;
}

/** Is the point on or inside the shape's outline (turned shapes included)? */
function containsPoint(point: Point, element: MavisElement): boolean {
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  let lx = point.x;
  let ly = point.y;
  if (element.angle) {
    const cos = Math.cos(-element.angle);
    const sin = Math.sin(-element.angle);
    const dx = point.x - cx;
    const dy = point.y - cy;
    lx = cx + dx * cos - dy * sin;
    ly = cy + dx * sin + dy * cos;
  }
  const hw = element.width / 2;
  const hh = element.height / 2;
  if (hw <= 0 || hh <= 0) return false;
  const dx = Math.abs(lx - cx);
  const dy = Math.abs(ly - cy);
  switch (element.type) {
    case 'ellipse':
      return (dx * dx) / (hw * hw) + (dy * dy) / (hh * hh) <= 1;
    case 'diamond':
      return dx / hw + dy / hh <= 1;
    default:
      return dx <= hw && dy <= hh;
  }
}

/**
 * Compute the approximate distance from a point to the nearest edge of an element.
 */
function distanceToElementEdge(point: Point, element: MavisElement): number {
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;

  // Transform to local coordinates if rotated
  let lx = point.x;
  let ly = point.y;
  if (element.angle !== 0) {
    const cos = Math.cos(-element.angle);
    const sin = Math.sin(-element.angle);
    const dx = point.x - cx;
    const dy = point.y - cy;
    lx = cx + dx * cos - dy * sin;
    ly = cy + dx * sin + dy * cos;
  }

  switch (element.type) {
    case 'ellipse': {
      const rx = element.width / 2;
      const ry = element.height / 2;
      if (rx === 0 || ry === 0) return Infinity;
      const dx = lx - cx;
      const dy = ly - cy;
      // Normalize to unit circle
      const norm = Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry));
      if (norm === 0) return Math.min(rx, ry);
      // Approximate distance along radial direction: |dist - dist/norm|
      const distToCenter = Math.sqrt(dx * dx + dy * dy);
      return Math.abs(distToCenter - distToCenter / norm);
    }

    case 'diamond': {
      const hw = element.width / 2;
      const hh = element.height / 2;
      const dx = Math.abs(lx - cx);
      const dy = Math.abs(ly - cy);
      if (hw === 0 || hh === 0) return Infinity;
      // Diamond edge distance
      const edgeVal = dx / hw + dy / hh;
      if (edgeVal === 0) return Math.min(hw, hh);
      // Project to edge
      const scale = 1 / edgeVal;
      const edgeX = dx * scale;
      const edgeY = dy * scale;
      return Math.sqrt((dx - edgeX) ** 2 + (dy - edgeY) ** 2);
    }

    default: {
      // Rectangle-like shapes: distance to nearest edge
      const left = element.x;
      const right = element.x + element.width;
      const top = element.y;
      const bottom = element.y + element.height;

      // Clamp point to rectangle
      const clampedX = Math.max(left, Math.min(right, lx));
      const clampedY = Math.max(top, Math.min(bottom, ly));

      if (lx >= left && lx <= right && ly >= top && ly <= bottom) {
        // Point is inside - distance to nearest edge
        return Math.min(
          lx - left,
          right - lx,
          ly - top,
          bottom - ly,
        );
      }

      return Math.sqrt((lx - clampedX) ** 2 + (ly - clampedY) ** 2);
    }
  }
}

/**
 * Get the point on the element's edge closest to a given direction from center.
 * Used to compute the arrow endpoint when bound to a shape.
 */
export function getBindingPoint(
  element: MavisElement,
  fromX: number,
  fromY: number,
  gap: number = 0,
): Point {
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const dx = fromX - cx;
  const dy = fromY - cy;
  const angle = Math.atan2(dy, dx);

  switch (element.type) {
    case 'ellipse': {
      const rx = element.width / 2 + gap;
      const ry = element.height / 2 + gap;
      return {
        x: cx + rx * Math.cos(angle),
        y: cy + ry * Math.sin(angle),
      };
    }

    case 'diamond': {
      const hw = element.width / 2 + gap;
      const hh = element.height / 2 + gap;
      // Diamond parametric: |x|/hw + |y|/hh = 1
      const cosA = Math.abs(Math.cos(angle));
      const sinA = Math.abs(Math.sin(angle));
      const denom = cosA / hw + sinA / hh;
      if (denom === 0) return { x: cx, y: cy };
      const r = 1 / denom;
      return {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
      };
    }

    default: {
      // Rectangle: find intersection of ray from center with rectangle edges
      const hw = element.width / 2 + gap;
      const hh = element.height / 2 + gap;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      // Avoid division by zero
      if (cosA === 0) {
        return { x: cx, y: cy + (sinA > 0 ? hh : -hh) };
      }
      if (sinA === 0) {
        return { x: cx + (cosA > 0 ? hw : -hw), y: cy };
      }

      const tx = hw / Math.abs(cosA);
      const ty = hh / Math.abs(sinA);
      const t = Math.min(tx, ty);

      return {
        x: cx + t * cosA,
        y: cy + t * sinA,
      };
    }
  }
}

/**
 * Hit test elements considering group membership.
 * If an element belongs to a group, return the outermost group's first element
 * so that clicking any member selects the whole group.
 *
 * @param canvasPoint - Point in canvas coordinates
 * @param elements - All visible elements
 * @param enteredGroupIds - Set of group IDs that have been "entered" (double-clicked)
 */
export function hitTestElementsWithGroups(
  canvasPoint: Point,
  elements: MavisElement[],
  enteredGroupIds: Set<string> = new Set(),
): MavisElement | null {
  const map = new Map<string, MavisElement>();
  for (const el of elements) map.set(el.id, el);

  for (let i = elements.length - 1; i >= 0; i--) {
    if (hitTestElement(canvasPoint, elements[i], map)) {
      const el = resolveLabelToContainer(elements[i], map);

      // If element has group IDs, find the outermost group that hasn't been entered
      if (el.groupIds.length > 0) {
        for (const gid of el.groupIds) {
          if (!enteredGroupIds.has(gid)) {
            // Return first element of this group (for selection purposes, the hit element itself)
            return el;
          }
        }
      }

      return el;
    }
  }
  return null;
}

/**
 * Get all element IDs that share a group with the given element,
 * considering the outermost non-entered group.
 */
export function getGroupElementIds(
  element: MavisElement,
  elements: MavisElement[],
  enteredGroupIds: Set<string> = new Set(),
): string[] {
  if (element.groupIds.length === 0) {
    return [element.id];
  }

  // Find the outermost group that hasn't been entered
  let targetGroupId: string | null = null;
  for (const gid of element.groupIds) {
    if (!enteredGroupIds.has(gid)) {
      targetGroupId = gid;
      break;
    }
  }

  if (!targetGroupId) {
    return [element.id];
  }

  // Find all elements that belong to this group
  const ids: string[] = [];
  for (const el of elements) {
    if (!el.isDeleted && el.groupIds.includes(targetGroupId)) {
      ids.push(el.id);
    }
  }

  return ids;
}

// ─── Anchor Points (Phase 3) ─────────────────────────────

/** Where a connection dot sits on a shape (one type for the app, in @mavisdraw/types). */
export type { AnchorPosition } from '@mavisdraw/types';
import type { AnchorPosition } from '@mavisdraw/types';

/** Where a connector can be joined to a shape. */
export interface AnchorSpot {
  position: AnchorPosition;
  x: number;
  y: number;
  /** The same spot, 0–1 across the shape's box: what a connector's end is pinned to. */
  at: [number, number];
  /** The row or column of a table it's in the middle of. */
  track?: TrackBinding;
}

const SIDE_MIDDLES: readonly [AnchorPosition, [number, number]][] = [
  ['top', [0.5, 0]],
  ['right', [1, 0.5]],
  ['bottom', [0.5, 1]],
  ['left', [0, 0.5]],
];

/** A table's: at the ends of the row and the column that `near` is in, or beside. */
function tableSpots(table: TableElement, near: Point): Omit<AnchorSpot, 'x' | 'y'>[] {
  const p = turnAbout(table, near, true);
  return SIDE_MIDDLES.flatMap(([position]) => {
    const along = position === 'left' || position === 'right' ? p.y - table.y : p.x - table.x;
    const found = trackAtSide(table, position, along);
    const track = found && { ...found, along: 0.5 };
    const at = track && trackAnchor(table, track, position);
    return at ? [{ position, at, track }] : [];
  });
}

/**
 * The spots on a shape's outline that connectors are drawn from and pulled
 * to: the middles of its four sides. A table's (with `near`, the pointer) are
 * those of the row and column there.
 */
export function getAnchorPoints(element: MavisElement, near?: Point): AnchorSpot[] {
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;

  const spots: Omit<AnchorSpot, 'x' | 'y'>[] =
    near && isTable(element)
      ? tableSpots(element, near)
      : SIDE_MIDDLES.map(([position, at]) => ({ position, at }));
  const anchors = spots.map(
    (spot): AnchorSpot => ({
      ...spot,
      x: element.x + element.width * spot.at[0],
      y: element.y + element.height * spot.at[1],
    }),
  );
  // A pattern's sit on its silhouette (a message bus's on its bar, not its taps)
  const polys =
    element.type === 'rectangle'
      ? stencilOutline((element as RectangleElement).stencil, element.width, element.height)
      : null;
  if (polys) {
    for (const a of anchors) {
      const hit = outlineExit(polys, element.width / 2, element.height / 2, a.x - element.x, a.y - element.y);
      if (hit) {
        a.x = element.x + hit[0];
        a.y = element.y + hit[1];
      }
    }
  }
  if (!element.angle) return anchors;
  // Rotated shapes: the anchors sit on the turned edges
  const cos = Math.cos(element.angle);
  const sin = Math.sin(element.angle);
  return anchors.map((a) => ({
    ...a,
    x: cx + (a.x - cx) * cos - (a.y - cy) * sin,
    y: cy + (a.x - cx) * sin + (a.y - cy) * cos,
  }));
}

/** The way straight out of a shape through one of its sides (turned with it). */
export function wayOut(element: MavisElement, side: AnchorPosition): Point {
  const [x, y] = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] }[side];
  const angle = element.angle ?? 0;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

/** How far outside the outline the connection dots sit (screen px). */
export const ANCHOR_DOT_OFFSET_PX = 14;

/**
 * Where the connection dots are drawn: `offset` straight out from each
 * anchor. Off the outline, grabbing a shape by its edge moves it instead of
 * starting a connector (Miro puts them outside too).
 */
export function getAnchorDots(element: MavisElement, offset: number, near?: Point): AnchorSpot[] {
  return getAnchorPoints(element, near).map((a) => {
    const out = wayOut(element, a.position);
    return { ...a, x: a.x + out.x * offset, y: a.y + out.y * offset };
  });
}

/** How far outside the outline the add-next arrows sit (screen px): clear of a selection's edge. */
export const QUICK_ADD_OFFSET_PX = 25;
/** How close to one of them a press counts (screen px). */
const QUICK_ADD_HIT_PX = 13;
/** The same for a finger: up to the shape they're beside. */
const QUICK_ADD_FINGER_PX = 22;
/** Shapes that offer them: the ones a flow step can follow (as Ctrl/Cmd+Arrow adds from). */
const QUICK_ADD_TYPES = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'portal',
]);
/** How far along its side one of them steps, off what's there already (screen px). */
const QUICK_ADD_STEP_PX = 26;

/**
 * Whether a hovered shape shows add-next arrows beside it, to click or drag a
 * connector out of (Miro, draw.io): one a flow step can follow, unlocked and unturned, big enough
 * on screen at `zoom` for the arrows to read as its own.
 */
export function offersQuickAdd(element: MavisElement, zoom: number): boolean {
  return (
    QUICK_ADD_TYPES.has(element.type) &&
    !element.isLocked &&
    !element.angle &&
    element.width * zoom >= 24 &&
    element.height * zoom >= 24
  );
}

const isNear = (p: Point, b: Bounds, room: number): boolean =>
  p.x > b.x - room && p.x < b.x + b.width + room && p.y > b.y - room && p.y < b.y + b.height + room;

const containerOf = (e: MavisElement): string | null =>
  e.type === 'text' ? ((e as { containerId?: string | null }).containerId ?? null) : null;

/**
 * Where a shape's add-next arrows are (canvas coordinates), one beside each
 * side. With `elements`, the others on its diagram: one steps along its side
 * off a connector or label that's there (those are to be clicked), one is past
 * the shape's own label beside it, and there is none where another shape is.
 */
export function getQuickAddPoints(
  element: MavisElement,
  zoom: number,
  elements: readonly MavisElement[] = [],
): AnchorSpot[] {
  const own = getVisualBounds(element);
  const words = labelsBeside([element], (id) => elements.find((e) => e.id === id));
  const spots = getAnchorDots(element, QUICK_ADD_OFFSET_PX / zoom).map((spot) => {
    if (words.length === 0 || spot.position !== sideOfLabel(element)) return spot;
    const [out, all] = [wayOut(element, spot.position), unionVisualBounds([element, ...words])!];
    const past = out.x * (out.x > 0 ? all.x + all.width - own.x - own.width : all.x - own.x);
    const over = out.y * (out.y > 0 ? all.y + all.height - own.y - own.height : all.y - own.y);
    return { ...spot, x: spot.x + out.x * past, y: spot.y + out.y * over };
  });
  const reach = (QUICK_ADD_OFFSET_PX + QUICK_ADD_HIT_PX) / zoom;
  const round = {
    x: own.x - reach,
    y: own.y - reach,
    width: own.width + 2 * reach,
    height: own.height + 2 * reach,
  };
  const near = elements.filter(
    (e) => e.id !== element.id && !e.isDeleted && boundsOverlap(getVisualBounds(e), round),
  );
  if (near.length === 0) return spots;
  const map = new Map(elements.map((e) => [e.id, e]));
  const isLine = (e?: MavisElement) => e?.type === 'arrow' || e?.type === 'line';
  const middle = { x: element.x + element.width / 2, y: element.y + element.height / 2 };
  const taken = near.filter(
    (e) =>
      e.type !== 'freedraw' &&
      e.type !== 'frame' &&
      !containerOf(e) &&
      // (What it's drawn on isn't in the way)
      (isLine(e) || !containsPoint(middle, e)),
  );
  const labels = near.filter((e) => {
    const holder = containerOf(e);
    return !!holder && isLine(map.get(holder));
  });
  const room = QUICK_ADD_HIT_PX / zoom;
  const free = (p: Point) =>
    !taken.some((e) =>
      isLine(e)
        ? hitTestPolyline(p, e, map, room - HIT_TOLERANCE)
        : isNear(p, getVisualBounds(e), room / 2),
    ) &&
    !labels.some((e) => isNear(p, e, room));
  return spots.flatMap((spot) => {
    const out = wayOut(element, spot.position);
    const side = out.x === 0 ? element.width : element.height;
    for (const steps of [0, 1, -1, 2, -2]) {
      const along = (steps * QUICK_ADD_STEP_PX) / zoom;
      if (Math.abs(along) > side / 2 + room) continue;
      const at = {
        ...spot,
        x: spot.x + Math.abs(out.y) * along,
        y: spot.y + Math.abs(out.x) * along,
      };
      if (free(at)) return [at];
    }
    return [];
  });
}

/** Which of a shape's add-next arrows (`spots`) is under the point or finger, if any. */
export function hitTestQuickAdd(
  canvasPoint: Point,
  element: MavisElement,
  zoom: number,
  spots: readonly AnchorSpot[] = getQuickAddPoints(element, zoom),
  finger = false,
): AnchorPosition | null {
  if (!offersQuickAdd(element, zoom)) return null;
  let reach = (finger ? QUICK_ADD_FINGER_PX : QUICK_ADD_HIT_PX) / zoom;
  let hit: AnchorPosition | null = null;
  for (const p of spots) {
    const away = Math.hypot(canvasPoint.x - p.x, canvasPoint.y - p.y);
    if (away > reach) continue;
    reach = away;
    hit = p.position;
  }
  return hit;
}

/**
 * Hit test whether a canvas point is near one of an element's connection
 * dots (`offset` outside its anchors). Returns the anchor position if hit.
 */
export function hitTestAnchorPoint(
  canvasPoint: Point,
  element: MavisElement,
  threshold: number = 10,
  offset: number = 0,
): AnchorPosition | null {
  const anchors = getAnchorDots(element, offset, canvasPoint);
  for (const anchor of anchors) {
    const dist = Math.hypot(canvasPoint.x - anchor.x, canvasPoint.y - anchor.y);
    if (dist <= threshold) {
      return anchor.position;
    }
  }
  return null;
}

/**
 * Find if cursor is near any shape edge (within proximity) for showing anchor indicators.
 * Returns the element if within proximity of its edge, null otherwise.
 */
export function findNearbyShapeForAnchors(
  canvasX: number,
  canvasY: number,
  elements: MavisElement[],
  excludeIds: Set<string> = new Set(),
  proximity: number = 30,
): MavisElement | null {
  const point: Point = { x: canvasX, y: canvasY };
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.isDeleted || excludeIds.has(el.id) || !BINDABLE_TYPES.has(el.type)) continue;

    const dist = distanceToElementEdge(point, el);
    if (dist <= proximity) {
      return el;
    }
    // (Its label beside it is part of it, and an add-next arrow is past that)
    const words = labelsBeside([el], (id) => elements.find((e) => e.id === id));
    if (words.some((label) => isNear(point, label, proximity))) return el;
  }
  return null;
}

// ─── Endpoint Handles (Phase 4) ─────────────────────────────

/**
 * Get the canvas-space positions of a linear element's start and end points.
 */
export function getLinearEndpoints(element: LinearElement): { start: Point; end: Point } {
  const startPt = element.points[0];
  const endPt = element.points[element.points.length - 1];
  return {
    start: { x: element.x + startPt[0], y: element.y + startPt[1] },
    end: { x: element.x + endPt[0], y: element.y + endPt[1] },
  };
}

/**
 * Hit test whether a canvas point hits the start or end handle of a linear element.
 * Returns 'start', 'end', or null.
 */
export function hitTestEndpointHandle(
  canvasPoint: Point,
  element: LinearElement,
  handleRadius: number = 8,
): 'start' | 'end' | null {
  const { start, end } = getLinearEndpoints(element);
  if (Math.hypot(canvasPoint.x - end.x, canvasPoint.y - end.y) <= handleRadius) {
    return 'end';
  }
  if (Math.hypot(canvasPoint.x - start.x, canvasPoint.y - start.y) <= handleRadius) {
    return 'start';
  }
  return null;
}

// ─── Waypoint Handles (Phase 5) ─────────────────────────────

/**
 * Get the midpoints of each segment in a linear element (for showing + handles).
 */
export function getSegmentMidpoints(element: LinearElement): Point[] {
  const midpoints: Point[] = [];
  for (let i = 0; i < element.points.length - 1; i++) {
    const [x1, y1] = element.points[i];
    const [x2, y2] = element.points[i + 1];
    midpoints.push({
      x: element.x + (x1 + x2) / 2,
      y: element.y + (y1 + y2) / 2,
    });
  }
  return midpoints;
}

/**
 * Hit test whether a canvas point hits a segment midpoint (+ handle).
 * Returns the segment index if hit, -1 otherwise.
 */
export function hitTestMidpointHandle(
  canvasPoint: Point,
  element: LinearElement,
  handleRadius: number = 8,
): number {
  const midpoints = getSegmentMidpoints(element);
  for (let i = 0; i < midpoints.length; i++) {
    const dist = Math.hypot(canvasPoint.x - midpoints[i].x, canvasPoint.y - midpoints[i].y);
    if (dist <= handleRadius) {
      return i;
    }
  }
  return -1;
}

/**
 * Hit test whether a canvas point hits a waypoint (intermediate point, not start/end).
 * Returns the point index if hit, -1 otherwise.
 */
export function hitTestWaypoint(
  canvasPoint: Point,
  element: LinearElement,
  handleRadius: number = 8,
): number {
  for (let i = 1; i < element.points.length - 1; i++) {
    const px = element.x + element.points[i][0];
    const py = element.y + element.points[i][1];
    if (Math.hypot(canvasPoint.x - px, canvasPoint.y - py) <= handleRadius) {
      return i;
    }
  }
  return -1;
}
