import * as dagreNs from '@dagrejs/dagre';
import type {
  LinearElement,
  MavisDrawScene,
  MavisElement,
  PortalElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import { cylinderPaths, queuePaths } from './library.js';
import {
  outlineExit,
  patternColors,
  stencilById,
  stencilInsets,
  stencilOutline,
} from './stencils.js';

const dagre = (dagreNs as unknown as { default?: typeof dagreNs }).default ?? dagreNs;

export type LayoutDirection = 'TB' | 'BT' | 'LR' | 'RL';

export interface LayoutSceneOptions {
  /**
   * Which way the layers run: top to bottom or left to right; `auto` (the
   * default) tries both, with each of dagre's rankers, and keeps whichever
   * crosses fewest connectors, then is shortest, then fits a screen best.
   */
  direction?: LayoutDirection | 'auto';
  /** Top-left corner of each level's drawing. */
  origin?: { x: number; y: number };
}

type Point = { x: number; y: number };

/** Shapes a level is laid out with (not text, not connectors). */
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
/** Room between a label and its shape's edge (as in the editor). */
const LABEL_PADDING = 10;
/** The widest a shape grows for its name before the name wraps. */
const MAX_NODE_WIDTH = 240;
/** Gap between a connector's end and the outline it's joined to. */
const END_GAP = 4;

/** Roughly how wide text is: what's laid out has to leave room for it. */
export function estimateTextWidth(text: string, fontSize: number): number {
  return Math.max(...text.split('\n').map((l) => l.length)) * fontSize * 0.56;
}

function wrappedLines(text: string, width: number, fontSize: number): number {
  const perLine = Math.max(1, Math.floor(width / (fontSize * 0.56)));
  let lines = 0;
  for (const paragraph of text.split('\n')) {
    let line = 0;
    lines += 1;
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (line > 0 && line + 1 + word.length > perLine) {
        lines += 1;
        line = word.length;
      } else {
        line += (line > 0 ? 1 : 0) + word.length;
      }
    }
  }
  return lines;
}

const isPlain = (el: MavisElement) =>
  el.strokeColor.toLowerCase() === '#1e1e1e' && el.backgroundColor === 'transparent';
const stencilOf = (el: MavisElement) =>
  el.type === 'rectangle' ? ((el as RectangleElement).stencil ?? null) : null;

/** The share of a shape's box (each way) its label can use, and the label's padding. */
function labelArea(type: string): { k: number; pad: number } {
  if (type === 'ellipse') return { k: Math.SQRT1_2, pad: LABEL_PADDING / 2 };
  if (type === 'diamond') return { k: 0.5, pad: LABEL_PADDING / 2 };
  return { k: 1, pad: LABEL_PADDING };
}

function insetsOf(el: MavisElement): { top: number; right: number; bottom: number; left: number } {
  const stencil = stencilOf(el);
  if (stencil) return stencilInsets(stencil, el.width, el.height);
  if (el.type === 'cylinder') {
    const { ry } = cylinderPaths(el.width, el.height);
    return { top: ry * 2, right: 0, bottom: ry, left: 0 };
  }
  if (el.type === 'queue') {
    const { rx } = queuePaths(el.width, el.height);
    return { top: 0, right: rx * 2, bottom: 0, left: rx };
  }
  return { top: 0, right: 0, bottom: 0, left: 0 };
}

/** Where a shape's label goes: the part of it that holds words (as the editor places it). */
export function labelBox(el: MavisElement): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const { k, pad } = labelArea(el.type);
  const caps = insetsOf(el);
  return {
    x: el.x + (el.width * (1 - k)) / 2 + caps.left + pad,
    y: el.y + (el.height * (1 - k)) / 2 + caps.top + pad,
    width: Math.max(20, el.width * k - caps.left - caps.right - pad * 2),
    height: Math.max(20, el.height * k - caps.top - caps.bottom - pad * 2),
  };
}

/** A shape's size: its pattern's own, or its default, wide enough for its name and tall enough for it wrapped. */
function sizeFor(el: MavisElement, label: string): { width: number; height: number } {
  const stencil = stencilById(stencilOf(el));
  const base =
    stencil?.size ??
    (el.type === 'portal'
      ? { width: 200, height: 90 }
      : el.type === 'cylinder'
        ? { width: 160, height: 110 }
        : el.type === 'ellipse' || el.type === 'diamond'
          ? { width: 180, height: 100 }
          : { width: 180, height: 80 });
  if (!label || stencil) {
    return { width: base.width, height: Math.max(base.height, heightFor(el, base, label)) };
  }
  const { k, pad } = labelArea(el.type);
  const wanted = (estimateTextWidth(label, 16) + pad * 2 + 24) / k;
  const width = Math.round(
    Math.min(MAX_NODE_WIDTH / (k < 1 ? k : 1), Math.max(base.width, wanted)),
  );
  return {
    width,
    height: Math.max(base.height, heightFor(el, { width, height: base.height }, label)),
  };
}

/** How tall a shape this wide must be for its label, wrapped, to fit inside it. */
function heightFor(
  el: MavisElement,
  size: { width: number; height: number },
  label: string,
): number {
  if (!label) return 0;
  const probe = { ...el, ...size } as MavisElement;
  const box = labelBox(probe);
  const lines = wrappedLines(label, box.width, 16);
  const needed = lines * 16 * 1.25;
  const { k } = labelArea(el.type);
  const caps = insetsOf(probe);
  return Math.ceil((needed + LABEL_PADDING * 2) / k + caps.top + caps.bottom);
}

/** Where a line from a shape's middle toward `to` leaves its outline, `gap` beyond it. */
function exitPoint(el: MavisElement, to: Point, gap = END_GAP): Point {
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const dx = to.x - cx;
  const dy = to.y - cy;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  let t: number;
  const stencil = stencilOf(el);
  const polys = stencil ? stencilOutline(stencil, el.width, el.height) : null;
  const hit = polys
    ? outlineExit(polys, el.width / 2, el.height / 2, to.x - el.x, to.y - el.y)
    : null;
  if (hit) {
    return { x: el.x + hit[0] + ux * gap, y: el.y + hit[1] + uy * gap };
  }
  const hw = el.width / 2;
  const hh = el.height / 2;
  if (el.type === 'ellipse') {
    t = 1 / Math.sqrt((ux * ux) / (hw * hw) + (uy * uy) / (hh * hh));
  } else if (el.type === 'diamond') {
    t = 1 / (Math.abs(ux) / hw + Math.abs(uy) / hh);
  } else {
    t = Math.min(ux ? hw / Math.abs(ux) : Infinity, uy ? hh / Math.abs(uy) : Infinity);
  }
  return { x: cx + ux * (t + gap), y: cy + uy * (t + gap) };
}

function segmentCrossesBox(a: Point, b: Point, el: MavisElement, margin: number): boolean {
  const x0 = el.x - margin;
  const y0 = el.y - margin;
  const x1 = el.x + el.width + margin;
  const y1 = el.y + el.height + margin;
  // Sampled: short segments, small boxes; exact enough to decide on a bend
  const steps = Math.max(8, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6));
  for (let i = 1; i < steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps;
    const y = a.y + ((b.y - a.y) * i) / steps;
    if (x > x0 && x < x1 && y > y0 && y < y1) return true;
  }
  return false;
}

/** The point halfway along a path (by length). */
function midpointOf(path: Point[]): Point {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  }
  let left = total / 2;
  for (let i = 1; i < path.length; i++) {
    const seg = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    if (seg >= left && seg > 0) {
      const t = left / seg;
      return {
        x: path[i - 1].x + (path[i].x - path[i - 1].x) * t,
        y: path[i - 1].y + (path[i].y - path[i - 1].y) * t,
      };
    }
    left -= seg;
  }
  return path[0];
}

type Ranker = 'network-simplex' | 'tight-tree' | 'longest-path';
const RANKERS: Ranker[] = ['network-simplex', 'tight-tree', 'longest-path'];

/** One level's shapes placed in layers and its connectors drawn between them (mutates them). */
function layoutLevel(
  nodes: MavisElement[],
  arrows: LinearElement[],
  labelOf: (id: string) => TextElement | undefined,
  direction: LayoutDirection,
  ranker: Ranker,
  origin: Point,
): void {
  const byId = new Map(nodes.map((n) => [n.id, n] as const));
  const labelled = arrows.map((a) => labelOf(a.id)?.text ?? '');
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({
    rankdir: direction,
    ranker,
    nodesep: 60,
    ranksep: labelled.some(Boolean) ? 70 : 80,
    edgesep: 30,
    marginx: 0,
    marginy: 0,
  });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of nodes) g.setNode(n.id, { width: n.width, height: n.height });
  arrows.forEach((a, i) => {
    const text = labelled[i];
    g.setEdge(
      a.startBinding!.elementId,
      a.endBinding!.elementId,
      text
        ? { width: estimateTextWidth(text, 14) + 26, height: 14 * 1.25 + 10, labelpos: 'c' }
        : {},
      `e${i}`,
    );
  });
  dagre.layout(g);

  let minX = Infinity;
  let minY = Infinity;
  for (const n of nodes) {
    const laid = g.node(n.id) as { x: number; y: number };
    minX = Math.min(minX, laid.x - n.width / 2);
    minY = Math.min(minY, laid.y - n.height / 2);
  }
  const shift = (p: Point) => ({ x: p.x - minX + origin.x, y: p.y - minY + origin.y });
  for (const n of nodes) {
    const laid = g.node(n.id) as { x: number; y: number };
    const at = shift({ x: laid.x - n.width / 2, y: laid.y - n.height / 2 });
    n.x = Math.round(at.x);
    n.y = Math.round(at.y);
    const label = labelOf(n.id);
    if (label) Object.assign(label, labelBox(n));
  }

  // Each connector's path: the layout's route around what's between (it
  // keeps crossings down), or straight where that's clear
  const centre = (el: MavisElement) => ({ x: el.x + el.width / 2, y: el.y + el.height / 2 });
  const straight: Point[][] = [];
  const routed: Array<Point[] | null> = [];
  arrows.forEach((a, i) => {
    const from = byId.get(a.startBinding!.elementId)!;
    const to = byId.get(a.endBinding!.elementId)!;
    const laid = g.edge({ v: from.id, w: to.id, name: `e${i}` }) as
      | { points?: Point[] }
      | undefined;
    const bends = (laid?.points ?? []).map(shift).slice(1, -1);
    straight.push([exitPoint(from, centre(to)), exitPoint(to, centre(from))]);
    routed.push(
      bends.length > 0
        ? [exitPoint(from, bends[0]), ...bends, exitPoint(to, bends[bends.length - 1])]
        : null,
    );
  });
  const paths: Point[][] = arrows.map((_, i) => routed[i] ?? straight[i]);
  const crossingsOf = (i: number, path: Point[]) =>
    paths.reduce((n, other, j) => (j !== i && pathsCross(path, other) ? n + 1 : n), 0);
  // Where a label would sit on a path (its middle), and whether it'd land on
  // a shape or another label there
  const labelAt = (i: number, path: Point[]) => {
    const mid = midpointOf(path);
    const width = estimateTextWidth(labelled[i], 14) + 10;
    const height = 14 * 1.25;
    return { x: mid.x - width / 2, y: mid.y - height / 2, width, height };
  };
  const overlaps = (
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number },
  ) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  arrows.forEach((a, i) => {
    if (!routed[i]) return;
    const from = a.startBinding!.elementId;
    const to = a.endBinding!.elementId;
    const [start, end] = straight[i];
    // Kept on its route when a straight line would cut through a shape, put
    // its label on something, or cross more connectors
    const blocked = nodes.some(
      (n) => n.id !== from && n.id !== to && segmentCrossesBox(start, end, n, 8),
    );
    let crowdedLabel = false;
    if (labelled[i]) {
      const box = labelAt(i, straight[i]);
      crowdedLabel =
        nodes.some((n) => n.id !== from && n.id !== to && overlaps(box, n)) ||
        arrows.some((_, j) => j !== i && !!labelled[j] && overlaps(box, labelAt(j, paths[j])));
    }
    if (!blocked && !crowdedLabel && crossingsOf(i, straight[i]) <= crossingsOf(i, routed[i]!)) {
      paths[i] = straight[i];
    }
  });

  arrows.forEach((a, i) => {
    const path = paths[i];
    a.routingMode = path.length > 2 ? 'curved' : 'straight';
    a.x = path[0].x;
    a.y = path[0].y;
    a.points = path.map((p) => [p.x - path[0].x, p.y - path[0].y] as [number, number]);
    const xs = a.points.map((p) => p[0]);
    const ys = a.points.map((p) => p[1]);
    a.width = Math.max(...xs) - Math.min(...xs);
    a.height = Math.max(...ys) - Math.min(...ys);
    a.elbowManualRoute = false;
    a.startBinding = { ...a.startBinding!, gap: END_GAP };
    a.endBinding = { ...a.endBinding!, gap: END_GAP };

    const label = labelOf(a.id);
    if (label) {
      const mid = midpointOf(path);
      const width = Math.min(200, estimateTextWidth(label.text, label.fontSize) + 10);
      const height = wrappedLines(label.text, width, label.fontSize) * label.fontSize * 1.25;
      Object.assign(label, { x: mid.x - width / 2, y: mid.y - height / 2, width, height });
    }
  });
}

/** How a laid-out level reads: crossings first, then total connector length, then fit on a 16:10 screen. */
function scoreLevel(nodes: MavisElement[], arrows: LinearElement[]): number {
  const paths = arrows.map((a) => a.points.map(([x, y]) => ({ x: a.x + x, y: a.y + y })));
  let crossings = 0;
  for (let i = 0; i < paths.length; i++) {
    for (let j = i + 1; j < paths.length; j++) {
      if (pathsCross(paths[i], paths[j])) crossings += 1;
    }
  }
  let length = 0;
  for (const p of paths) {
    for (let k = 1; k < p.length; k++)
      length += Math.hypot(p[k].x - p[k - 1].x, p[k].y - p[k - 1].y);
  }
  const xs = nodes.flatMap((n) => [n.x, n.x + n.width]);
  const ys = nodes.flatMap((n) => [n.y, n.y + n.height]);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const aspect = Math.abs(Math.log(w / Math.max(1, h) / 1.6));
  return crossings * 1e6 + length + aspect * 400;
}

function pathsCross(p: Point[], q: Point[]): boolean {
  for (let s = 1; s < p.length; s++) {
    for (let t = 1; t < q.length; t++) {
      if (segmentsCross(p[s - 1], p[s], q[t - 1], q[t])) return true;
    }
  }
  return false;
}

/**
 * A scene laid out as MavisDraw lays out a map it imports: each level on
 * its own, its shapes in layers along their connections (fewest crossings,
 * dagre), each pattern at its own size and in its colours, labels inside
 * their shapes, room kept between layers for connector labels, and a
 * connector that spans layers or would cut through a shape curving around
 * them through the room the layout kept for it. Positions the scene had
 * are replaced; nothing else changes.
 */
export function layoutScene(
  scene: MavisDrawScene,
  options: LayoutSceneOptions = {},
): MavisDrawScene {
  const direction = options.direction ?? 'auto';
  const origin = options.origin ?? { x: 100, y: 100 };
  const elements = scene.elements.map((el) => ({ ...el }) as MavisElement);
  const byId = new Map(elements.map((el) => [el.id, el] as const));
  const labelOf = new Map<string, TextElement>();
  for (const el of elements) {
    if (el.type === 'text' && (el as TextElement).containerId && !el.isDeleted) {
      labelOf.set((el as TextElement).containerId!, el as TextElement);
    }
  }
  const nameOf = (el: MavisElement) =>
    el.type === 'portal' ? (el as PortalElement).label : (labelOf.get(el.id)?.text ?? '');

  for (const diagram of scene.diagrams) {
    const nodes = elements.filter(
      (el) => el.diagramId === diagram.id && !el.isDeleted && NODE_TYPES.has(el.type),
    );
    if (nodes.length === 0) continue;
    const nodeIds = new Set(nodes.map((n) => n.id));
    const arrows = elements.filter(
      (el): el is LinearElement =>
        el.diagramId === diagram.id &&
        !el.isDeleted &&
        (el.type === 'arrow' || el.type === 'line') &&
        !!(el as LinearElement).startBinding &&
        !!(el as LinearElement).endBinding &&
        nodeIds.has((el as LinearElement).startBinding!.elementId) &&
        nodeIds.has((el as LinearElement).endBinding!.elementId) &&
        (el as LinearElement).startBinding!.elementId !==
          (el as LinearElement).endBinding!.elementId,
    );

    // Sizes and colours first: the layout makes room for each shape as it'll be
    for (const n of nodes) {
      const { width, height } = sizeFor(n, nameOf(n));
      n.width = width;
      n.height = height;
      const colors = isPlain(n) ? patternColors({ stencil: stencilOf(n), type: n.type }) : null;
      if (colors) {
        n.strokeColor = colors.strokeColor;
        n.backgroundColor = colors.backgroundColor;
        n.fillStyle = 'solid';
      }
    }

    const candidates: Array<{ direction: LayoutDirection; ranker: Ranker }> =
      direction === 'auto'
        ? (['TB', 'LR'] as const).flatMap((d) =>
            RANKERS.map((ranker) => ({ direction: d, ranker })),
          )
        : [{ direction, ranker: 'network-simplex' }];
    let best: { score: number; laid: Map<string, MavisElement> } | null = null;
    for (const c of candidates) {
      // Laid out on copies; the best one's positions are kept
      const copies = new Map<string, MavisElement>();
      for (const el of [...nodes, ...arrows]) copies.set(el.id, { ...el } as MavisElement);
      for (const el of [...nodes, ...arrows]) {
        const label = labelOf.get(el.id);
        if (label) copies.set(label.id, { ...label });
      }
      const copyNodes = nodes.map((n) => copies.get(n.id)!);
      const copyArrows = arrows.map((a) => copies.get(a.id) as LinearElement);
      const copyLabel = (id: string) => {
        const label = labelOf.get(id);
        return label ? (copies.get(label.id) as TextElement) : undefined;
      };
      layoutLevel(copyNodes, copyArrows, copyLabel, c.direction, c.ranker, origin);
      const score = scoreLevel(copyNodes, copyArrows);
      if (!best || score < best.score) best = { score, laid: copies };
    }
    for (const [id, laid] of best!.laid) Object.assign(byId.get(id)!, laid);
  }
  return { ...scene, elements };
}

/** What a laid-out level looks like, to judge it by: where it'll read as tangled. */
export interface LevelReport {
  diagramId: string;
  title: string;
  shapes: number;
  connectors: number;
  /** Pairs of connectors whose lines cross. */
  crossings: Array<[string, string]>;
  /** Shapes with the most connectors, busiest first (more than 6 is a hub worth splitting). */
  busiest: Array<{ name: string; connectors: number }>;
  /** Shapes nothing connects to. */
  unconnected: string[];
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const cross = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** For each level of a laid-out scene: its size, crossing connectors, hubs and loose shapes. */
export function layoutReport(scene: MavisDrawScene): LevelReport[] {
  const labelOf = new Map<string, string>();
  for (const el of scene.elements) {
    if (el.type === 'text' && (el as TextElement).containerId && !el.isDeleted) {
      labelOf.set((el as TextElement).containerId!, (el as TextElement).text);
    }
  }
  const byId = new Map(scene.elements.map((el) => [el.id, el] as const));
  const nameOf = (id: string) => {
    const el = byId.get(id);
    return el?.type === 'portal' ? (el as PortalElement).label : (labelOf.get(id) ?? id);
  };
  return scene.diagrams.map((d) => {
    const shapes = scene.elements.filter(
      (el) => el.diagramId === d.id && !el.isDeleted && NODE_TYPES.has(el.type),
    );
    const arrows = scene.elements.filter(
      (el): el is LinearElement =>
        el.diagramId === d.id && !el.isDeleted && (el.type === 'arrow' || el.type === 'line'),
    );
    const paths = arrows.map((a) => a.points.map(([x, y]) => ({ x: a.x + x, y: a.y + y })));
    const crossings: Array<[string, string]> = [];
    const between = (a: LinearElement) =>
      `${nameOf(a.startBinding?.elementId ?? '')} → ${nameOf(a.endBinding?.elementId ?? '')}`;
    for (let i = 0; i < arrows.length; i++) {
      for (let j = i + 1; j < arrows.length; j++) {
        if (pathsCross(paths[i], paths[j]))
          crossings.push([between(arrows[i]), between(arrows[j])]);
      }
    }
    const degree = new Map<string, number>();
    for (const a of arrows) {
      for (const id of [a.startBinding?.elementId, a.endBinding?.elementId]) {
        if (id) degree.set(id, (degree.get(id) ?? 0) + 1);
      }
    }
    return {
      diagramId: d.id,
      title: d.title,
      shapes: shapes.length,
      connectors: arrows.length,
      crossings,
      busiest: shapes
        .map((s) => ({ name: nameOf(s.id), connectors: degree.get(s.id) ?? 0 }))
        .filter((s) => s.connectors > 0)
        .sort((p, q) => q.connectors - p.connectors)
        .slice(0, 3),
      unconnected: shapes.filter((s) => !degree.has(s.id)).map((s) => nameOf(s.id)),
    };
  });
}
