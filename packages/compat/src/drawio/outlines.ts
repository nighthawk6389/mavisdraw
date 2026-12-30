import type { OutlineId } from '@mavisdraw/types';
import { outlineOfCorners } from '@mavisdraw/export/library';
import { numberOf, type Style } from './style';

/**
 * draw.io's shapes that have no name here, by their corners (0–1 across
 * their box): drawn as it draws them, sizes, directions and flips included.
 */

type Corner = [number, number];
type Draw = (w: number, h: number, style: Style) => Corner[];

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** Points along a curve to `to`, pulled towards `by`. */
function curve(from: Corner, by: Corner, to: Corner, steps = 10): Corner[] {
  return Array.from({ length: steps }, (_, i): Corner => {
    const t = (i + 1) / steps;
    const at = (k: 0 | 1) => (1 - t) ** 2 * from[k] + 2 * t * (1 - t) * by[k] + t * t * to[k];
    return [at(0), at(1)];
  });
}

/** Corners in pixels, as shares of the box. */
const shares = (w: number, h: number, corners: Corner[]): Corner[] =>
  corners.map(([x, y]) => [clamp(x / w, 0, 1), clamp(y / h, 0, 1)]);

/** A size in the style: a share of the side it's along (or pixels, when it's fixed). */
const sizeOf = (style: Style, usual: number, along: number, pixels: number): number => {
  if (style.get('fixedSize') === '1') return clamp(numberOf(style, 'size', pixels), 0, along);
  const size = numberOf(style, 'size', usual);
  return size > 1 ? clamp(size, 0, along) : clamp(size, 0, 1) * along;
};

const triangle: Draw = () => [
  [0, 0],
  [1, 0.5],
  [0, 1],
];
const loopLimit: Draw = (w, h, style) => {
  const s = clamp(numberOf(style, 'size', 20), 0, Math.min(w / 2, h));
  return shares(w, h, [
    [s, 0],
    [w - s, 0],
    [w, s * 0.8],
    [w, h],
    [0, h],
    [0, s * 0.8],
  ]);
};
const offPage: Draw = (_w, _h, style) => {
  const s = clamp(numberOf(style, 'size', 3 / 8), 0, 1);
  return [
    [0, 0],
    [1, 0],
    [1, 1 - s],
    [0.5, 1],
    [0, 1 - s],
  ];
};
const card: Draw = (w, h, style) => {
  const s = clamp(numberOf(style, 'size', 30), 0, Math.min(w, h));
  return shares(w, h, [
    [s, 0],
    [w, 0],
    [w, h],
    [0, h],
    [0, s],
  ]);
};
const delay: Draw = (w, h) => {
  const x = w - Math.min(w, h / 2);
  return shares(w, h, [
    [0, 0],
    [x, 0],
    ...curve([x, 0], [w, 0], [w, h / 2]),
    ...curve([w, h / 2], [w, h], [x, h]),
    [0, h],
  ]);
};
const display: Draw = (w, h, style) => {
  const s = clamp(numberOf(style, 'size', 0.25), 0, 1) * w;
  return shares(w, h, [
    [0, h / 2],
    [s, 0],
    [w - s, 0],
    ...curve([w - s, 0], [w, 0], [w, h / 2]),
    ...curve([w, h / 2], [w, h], [w - s, h]),
    [s, h],
  ]);
};
const dataStorage: Draw = (w, h, style) => {
  const s = sizeOf(style, 0.1, w, 20);
  // (Its left side bulges as far as its right one is hollow)
  return shares(w, h, [
    [s, 0],
    [w, 0],
    ...curve([w, 0], [w - s * 2, h / 2], [w, h]),
    [s, h],
    ...curve([s, h], [-s, h / 2], [s, 0]),
  ]);
};
const tape: Draw = (w, h, style) => {
  const s = sizeOf(style, 0.4, h, 20);
  const wave = (from: number, to: number, y: number): Corner[] => [
    ...curve([from, y], [from + (to - from) / 4, y + s * 0.7], [(from + to) / 2, y]),
    ...curve([(from + to) / 2, y], [to - (to - from) / 4, y - s * 0.7], [to, y]),
  ];
  const back = (y: number): Corner[] => [
    ...curve([w, y], [w - w / 4, y - s * 0.7], [w / 2, y]),
    ...curve([w / 2, y], [w / 4, y + s * 0.7], [0, y]),
  ];
  return shares(w, h, [[0, s / 2], ...wave(0, w, s / 2), [w, h - s / 2], ...back(h - s / 2)]);
};
const parallelogram: Draw = (w, h, style) => {
  const s = sizeOf(style, 0.2, w, 20);
  return shares(w, h, [
    [0, h],
    [s, 0],
    [w, 0],
    [w - s, h],
  ]);
};
const trapezoid: Draw = (w, h, style) => {
  const s = Math.min(w / 2, sizeOf(style, 0.2, w, 20));
  return shares(w, h, [
    [0, h],
    [s, 0],
    [w - s, 0],
    [w, h],
  ]);
};
const hexagon: Draw = (w, h, style) => {
  const s = Math.min(w / 2, sizeOf(style, 0.25, w, 20));
  return shares(w, h, [
    [s, 0],
    [w - s, 0],
    [w, h / 2],
    [w - s, h],
    [s, h],
    [0, h / 2],
  ]);
};
const step: Draw = (w, h, style) => {
  const s = sizeOf(style, 0.2, w, 20);
  return shares(w, h, [
    [0, 0],
    [w - s, 0],
    [w, h / 2],
    [w - s, h],
    [0, h],
    [s, h / 2],
  ]);
};
const manualInput: Draw = (w, h, style) => {
  const s = clamp(numberOf(style, 'size', 30), 0, h);
  return shares(w, h, [
    [0, h],
    [0, s],
    [w, 0],
    [w, h],
  ]);
};
/** `[[0,0],[1,0.5],…]`, as its freehand polygons keep their corners. */
const polygon: Draw = (_w, _h, style) => {
  let said: unknown;
  try {
    said = JSON.parse(style.get('polyCoords') ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(said)) return [];
  const corners = said.map((c): Corner =>
    Array.isArray(c) ? [Number(c[0]), Number(c[1])] : [2, 2],
  );
  return corners.every((c) => c.every((v) => v >= -0.01 && v <= 1.01))
    ? corners.map(([x, y]) => [clamp(x, 0, 1), clamp(y, 0, 1)])
    : [];
};

const DRAWN: Record<string, Draw> = {
  triangle,
  loopLimit,
  'mxgraph.flowchart.loop_limit': loopLimit,
  offPageConnector: offPage,
  'mxgraph.flowchart.off-page_reference': offPage,
  card,
  'mxgraph.flowchart.card': card,
  delay,
  or: delay,
  'mxgraph.flowchart.delay': delay,
  display,
  'mxgraph.flowchart.display': display,
  dataStorage,
  'mxgraph.flowchart.stored_data': dataStorage,
  tape,
  'mxgraph.flowchart.paper_tape': tape,
  'mxgraph.basic.polygon': polygon,
  'mxgraph.basic.orthogonal_triangle': () => [
    [0, 0],
    [1, 1],
    [0, 1],
  ],
  'mxgraph.basic.acute_triangle': (_w, _h, style) => [
    [clamp(numberOf(style, 'dx', 0.5), 0, 1), 0],
    [1, 1],
    [0, 1],
  ],
  'mxgraph.flowchart.merge_or_storage': () => [
    [0, 0],
    [1, 0],
    [0.5, 1],
  ],
  'mxgraph.flowchart.extract_or_measurement': () => [
    [0.5, 0],
    [1, 1],
    [0, 1],
  ],
};

/** What's one of our own shapes the right way up, by its corners when it isn't. */
const TURNED: Record<string, Draw> = {
  parallelogram,
  trapezoid,
  hexagon,
  step,
  manualInput,
  'mxgraph.flowchart.manual_operation': (w, h, style) =>
    trapezoid(w, h, style).map(([x, y]): Corner => [x, 1 - y]),
};

/** How many quarter turns a style's direction is (its shapes face east). */
const QUARTERS: Record<string, number> = { south: 1, west: 2, north: 3 };
export const quartersOf = (style: Style): number => QUARTERS[style.get('direction') ?? ''] ?? 0;

const flips = (style: Style) => [style.get('flipH') === '1', style.get('flipV') === '1'];

/**
 * The corners a cell is drawn with in a box that size, `more` quarter turns
 * further round; null for a shape that isn't one of these.
 */
export function cornersOf(style: Style, width: number, height: number, more = 0): Corner[] | null {
  const shape = style.get('shape') ?? '';
  const [across, down] = flips(style);
  const quarters = quartersOf(style);
  const own = Object.hasOwn(DRAWN, shape) ? DRAWN[shape] : undefined;
  const turned = Object.hasOwn(TURNED, shape) ? TURNED[shape] : undefined;
  const draw = own ?? (across || down || quarters || more ? turned : undefined);
  if (!draw || !(width > 0) || !(height > 0)) return null;
  // Its own box is the one it had before it was turned
  const all = (quarters + more) % 4;
  const [w, h] = quarters % 2 ? [height, width] : [width, height];
  let corners = draw(w, h, style);
  if (corners.length < 3) return null;
  corners = corners.map(([x, y]) => [across ? 1 - x : x, down ? 1 - y : y]);
  for (let i = 0; i < all; i++) corners = corners.map(([x, y]) => [1 - y, x]);
  return corners;
}

/** One of draw.io's shapes as an outline, or our own triangle when that's what it comes to. */
export function outlineFor(corners: Corner[]): OutlineId | 'triangle' {
  const said = corners.map(([x, y]) => `${Math.round(x * 100)},${Math.round(y * 100)}`);
  return said.length === 3 && ['50,0', '100,100', '0,100'].every((c) => said.includes(c))
    ? 'triangle'
    : outlineOfCorners(corners);
}

/** Corners that are only a line, not the edge of something. */
export const isOpen = (style: Style): boolean =>
  style.get('shape') === 'mxgraph.basic.polygon' && style.get('polyline') === '1';
