import rough from 'roughjs';
import type {
  FrameElement,
  ImageElement,
  LinearElement,
  MavisElement,
  ModelLink,
  PortalElement,
  RectangleElement,
  TableElement,
  TextElement,
  TextRun,
} from '@mavisdraw/types';
import {
  badgeSpots,
  cellBox,
  cellFill,
  cellSpace,
  connectorLabelRoom,
  connectorBadge,
  fitRuns,
  FRAME_TITLE,
  LINK_BADGE,
  compareFrames,
  elbowLabelPoint,
  hiddenByLabel,
  labelBesideShort,
  formatOf,
  frameLinkRoom,
  isFrame,
  layoutLines,
  lineOffsets,
  linesWidth,
  measureRuns,
  nameText,
  plainText,
  sliceRuns,
  TABLE,
  hasEdge,
  tableFills,
  tableLayout,
  tableLines,
  textRuns,
  writtenCells,
  linkInk,
  linkName,
  parseLink,
  webLink,
  pointAlongPolyline,
  type ElementLink,
  type LineRoom,
  type Named,
  type TextFormat,
  curvePath,
  curveSegments,
  type CurveSegment,
  arrowheadParts,
  routeEnds,
  traceStroke,
} from '@mavisdraw/math';
import {
  CANVAS_BACKGROUND,
  CARD_SHADOW,
  castsShadow,
  dressElement,
  styleColor,
  type CanvasStyle,
} from './canvasStyle.js';
import { computeElementsBounds } from './utils/bounds.js';
import { drawnRoute } from './utils/route.js';
import { sansWidth } from './letterWidths.js';
import { LINK_ICON, LIST_ICON } from './linkIcons.js';

export { computeElementsBounds };
import {
  DETAIL_HAND,
  detailWidth,
  iconById,
  iconOf,
  iconPlacement,
  inkOn,
  onTile,
  PORTAL_ICON,
  PORTAL_PAPER,
  portalCard,
  portalLines,
  STEADY_HAND,
  shadeOf,
  shapePaths,
  tilePath,
  wordsBox,
  type Box,
  labelPaper,
  papersOf,
  type IconDefinition,
  type Papers,
  type StencilPaths,
  type Tile,
} from './library.js';
import { roundRect } from './paths.js';

/**
 * A diagram as an SVG string, without a DOM: used by the server for README
 * images and by the embed viewer in the browser, so both look the same.
 *
 * Everything that comes from the diagram (colors, numbers, text) is
 * validated or escaped before it's written: these SVGs are served publicly,
 * and an SVG is a document that could otherwise carry script.
 */

export type MeasureWords = (
  text: string,
  fontSize: number,
  family: string,
  format?: TextFormat,
) => number;

export interface SvgMarkupOptions {
  /** Space around the content, in diagram units (default 24). */
  padding?: number;
  /** Hand-drawn (rough.js) or clean shapes (default: clean). */
  renderMode?: 'clean' | 'sketchy';
  /** Ink on paper, or cards on a grey board, as the editor shows it (default: paper). */
  look?: CanvasStyle;
  /** Dark recolors default ink and the background for dark pages. */
  theme?: 'light' | 'dark';
  /** Paint a background behind the diagram (default true). */
  background?: boolean;
  /** Mark portals (data-portal / data-label) so a viewer can make them clickable. */
  portalHooks?: boolean;
  /** The names of what's in a nested diagram: its card lists them, as in the editor. */
  contentsOf?: (diagramId: string) => string[];
  /**
   * Put a badge on linked shapes that opens their link. Links to other
   * diagrams only with `portalHooks` (as data-diagram): a file has nowhere
   * to go for them.
   */
  links?: boolean;
  /**
   * With `links`: those of the component a shape shows (from its panel), by
   * the shape's id. A shape with several has a badge for each, or, with
   * `portalHooks`, one for a viewer to list them from (`g.links`).
   */
  linksOf?: (elementId: string) => ModelLink[];
  /** How wide words are, where there are fonts to tell (else an estimate): lines break there. */
  measure?: MeasureWords;
  /** Cap the width attribute (the drawing scales down; viewBox is unchanged). */
  maxWidth?: number;
}

// ── Sanitizing ───────────────────────────────────────────────

const NAMED_COLOR = /^[a-z]{3,20}$/i;
const HEX_COLOR = /^#[0-9a-f]{3,8}$/i;
const FUNC_COLOR = /^(rgb|rgba|hsl|hsla)\(\s*[\d.]+%?\s*(,\s*[\d.]+%?\s*){2,3}\)$/i;

/** A CSS color we're willing to write into an attribute, or the fallback. */
export function safeColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const v = value.trim();
  return HEX_COLOR.test(v) || FUNC_COLOR.test(v) || NAMED_COLOR.test(v) ? v : fallback;
}

/** A finite number for an attribute (NaN, strings and huge values become safe). */
export function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-1e7, Math.min(1e7, Math.round(n * 100) / 100));
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── Theme ────────────────────────────────────────────────────

interface Palette {
  background: string;
  portalFill: string;
  /** Dark default ink becomes light on dark pages; other colors stay. */
  ink: (color: string) => string;
}

function luminance(hex: string): number | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex.toLowerCase() === 'black' ? 0 : null;
  const full = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function palette(theme: 'light' | 'dark', background: string): Palette {
  if (theme === 'light') {
    return { background, portalFill: PORTAL_PAPER, ink: (c) => c };
  }
  return {
    background: '#0d1117',
    portalFill: '#1c2433',
    ink: (c) => {
      const l = luminance(c);
      return l !== null && l < 0.25 ? '#e6edf3' : c;
    },
  };
}

// ── Stacking ─────────────────────────────────────────────────

/** Bottom to top: frames, then zIndex, then insertion order; a label right above its container. */
function stacked(elements: MavisElement[]): MavisElement[] {
  const byId = new Map(elements.map((el) => [el.id, el]));
  const order = new Map(elements.map((el, i) => [el.id, i]));
  const key = (el: MavisElement): [number, number, number] => {
    const container =
      el.type === 'text' && (el as TextElement).containerId
        ? byId.get((el as TextElement).containerId!)
        : undefined;
    const anchor = container ?? el;
    return [anchor.zIndex ?? Number.NEGATIVE_INFINITY, order.get(anchor.id)!, container ? 1 : 0];
  };
  return [...elements].sort((a, b) => {
    const frames = compareFrames(a, b);
    if (frames !== 0) return frames;
    const [za, ia, la] = key(a);
    const [zb, ib, lb] = key(b);
    return za !== zb ? (za < zb ? -1 : 1) : ia !== ib ? ia - ib : la - lb;
  });
}

// ── Shapes ───────────────────────────────────────────────────

interface Ctx {
  pal: Palette;
  sketchy: boolean;
  gen: ReturnType<typeof rough.generator> | null;
  portalHooks: boolean;
  links: boolean;
  linksOf: (elementId: string) => ModelLink[];
  look: CanvasStyle;
  theme: 'light' | 'dark';
  /** What connectors' labels are written on. */
  papers: () => Papers;
  measure: MeasureWords;
  contentsOf: (diagramId: string) => string[];
  /** Every element by id: elbow connectors route around the shapes they join. */
  byId: Map<string, MavisElement>;
}

const routeOf = (el: LinearElement, ctx: Ctx) => drawnRoute(el, ctx.byId);

function strokeOf(el: MavisElement, ctx: Ctx) {
  return ctx.pal.ink(safeColor(el.strokeColor, '#1e1e1e'));
}

function fillOf(el: MavisElement): string | null {
  if (el.fillStyle === 'none') return null;
  const fill = safeColor(el.backgroundColor, 'transparent');
  return fill === 'transparent' ? null : fill;
}

/**
 * A shape's fill in the clean look: its colour, or for hachure and
 * cross-hatch lines of it across the shape, as the editor draws them (a
 * pattern, defined just before the shape).
 */
function cleanFill(el: MavisElement): { defs: string; attr: string } {
  const fill = fillOf(el);
  if (!fill) return { defs: '', attr: 'fill="none"' };
  if (el.fillStyle !== 'hachure' && el.fillStyle !== 'cross-hatch') {
    return { defs: '', attr: `fill="${fill}"` };
  }
  const cell = num(Math.max(6, num(el.strokeWidth) * 4) * Math.SQRT1_2);
  const width = num(Math.max(1, num(el.strokeWidth) / 2));
  const id = `hatch-${String(el.id).replace(/[^A-Za-z0-9_-]/g, '')}`;
  const line = (x2: number, y2: number) =>
    `<line x1="0" y1="0" x2="${x2}" y2="${y2}" stroke="${fill}" stroke-width="${width}" />`;
  const lines = line(0, cell) + (el.fillStyle === 'cross-hatch' ? line(cell, 0) : '');
  return {
    defs: `<defs><pattern id="${id}" patternUnits="userSpaceOnUse" width="${cell}" height="${cell}" patternTransform="rotate(45)">${lines}</pattern></defs>`,
    attr: `fill="url(#${id})"`,
  };
}

function dash(el: MavisElement): string {
  if (el.strokeStyle === 'dashed') return ' stroke-dasharray="8 4"';
  if (el.strokeStyle === 'dotted') return ' stroke-dasharray="2 4"';
  return '';
}

function strokeAttrs(el: MavisElement, ctx: Ctx): string {
  return `stroke="${strokeOf(el, ctx)}" stroke-width="${num(el.strokeWidth)}"${dash(el)}`;
}

/** A drawing's stroke as path data. */
function strokePath(points: [number, number][]): string {
  const parts: string[] = [];
  const put = (command: string, ...to: number[]) =>
    parts.push(command + to.map((v) => Math.round(v * 100) / 100).join(' '));
  traceStroke(points, {
    moveTo: (x, y) => put('M', x, y),
    quadraticCurveTo: (cx, cy, x, y) => put('Q', cx, cy, x, y),
    lineTo: (x, y) => put('L', x, y),
  });
  return parts.join('');
}

/** rough.js drawing → SVG paths (no DOM needed). */
function roughPaths(
  ctx: Ctx,
  draw: (gen: NonNullable<Ctx['gen']>, options: Record<string, unknown>) => unknown,
  el: MavisElement,
): string {
  const gen = ctx.gen!;
  const fill = fillOf(el);
  const options: Record<string, unknown> = {
    // No outline at all, not a hairline (a sticky note)
    stroke: num(el.strokeWidth) > 0 ? strokeOf(el, ctx) : 'none',
    strokeWidth: num(el.strokeWidth),
    roughness: Math.max(0, Math.min(5, num(el.roughness))),
    seed: Math.abs(Math.trunc(num(el.seed))) || 1,
    // Its lines wander between corners, and meet at them
    preserveVertices: true,
  };
  if (fill) {
    options.fill = fill;
    options.fillStyle = ['hachure', 'solid', 'zigzag', 'cross-hatch', 'dots'].includes(el.fillStyle)
      ? el.fillStyle
      : 'hachure';
  }
  if (el.strokeStyle === 'dashed') options.strokeLineDash = [8, 4];
  else if (el.strokeStyle === 'dotted') options.strokeLineDash = [2, 4];
  const drawable = draw(gen, options) as Parameters<typeof gen.toPaths>[0];
  return gen
    .toPaths(drawable)
    .map(
      (p) =>
        `<path d="${escapeXml(p.d)}" stroke="${safeColor(p.stroke, 'none')}" stroke-width="${num(p.strokeWidth)}" fill="${safeColor(p.fill, 'none')}"${dash(el)} />`,
    )
    .join('');
}

/**
 * A shape drawn from paths (patterns, databases, queues): its fill, the
 * faces a shade darker, its outline over them, then its inner lines,
 * lighter, and whole even when the outline is dashed.
 */
function pattern(el: MavisElement, ctx: Ctx, paths: StencilPaths): string {
  const { body, open, details, shade = [], solid = [] } = paths;
  const detail = {
    ...el,
    strokeStyle: 'solid',
    strokeWidth: detailWidth(num(el.strokeWidth)),
  } as MavisElement;
  const tone = shadeOf({
    backgroundColor: fillOf(el) ?? 'transparent',
    fillStyle: el.fillStyle,
    strokeColor: strokeOf(el, ctx),
  });
  if (ctx.sketchy) {
    const faces = shade
      .map((d) =>
        roughPaths(ctx, (g, o) => g.path(d, { ...o, stroke: 'none' }), {
          ...el,
          backgroundColor: tone.color,
          fillStyle: el.fillStyle === 'none' ? 'hachure' : el.fillStyle,
        }),
      )
      .join('');
    // (Its few strokes need more than a wash does)
    const wash = el.fillStyle === 'solid' ? tone.opacity : 0.45;
    return (
      (body ? roughPaths(ctx, (g, o) => g.path(body, o), el) : '') +
      (open ? roughPaths(ctx, (g, o) => g.path(open, o), { ...el, fillStyle: 'none' }) : '') +
      (faces && tone.opacity < 1 ? `<g opacity="${wash}">${faces}</g>` : faces) +
      solid.map((d) => roughSolid(d, el, ctx)).join('') +
      details
        .map((d) =>
          roughPaths(ctx, (g, o) => g.path(d, { ...o, fill: undefined }), {
            ...detail,
            fillStyle: 'none',
            roughness: Math.min(DETAIL_HAND, num(el.roughness)),
          }),
        )
        .join('') +
      onSolid(el, ctx, paths)
    );
  }
  const fill = cleanFill(el);
  const opacity = tone.opacity < 1 ? ` fill-opacity="${num(tone.opacity)}"` : '';
  return (
    (body && fillOf(el) ? `${fill.defs}<path d="${body}" ${fill.attr} stroke="none" />` : '') +
    shade.map((d) => `<path d="${d}" fill="${tone.color}"${opacity} stroke="none" />`).join('') +
    solid.map((d) => `<path d="${d}" fill="${strokeOf(el, ctx)}" stroke="none" />`).join('') +
    [body, open]
      .map((d) =>
        d ? `<path d="${d}" fill="none" ${strokeAttrs(el, ctx)} stroke-linejoin="round" />` : '',
      )
      .join('') +
    details
      .map((d) => `<path d="${d}" fill="none" ${strokeAttrs(detail, ctx)} ${ROUND_ENDS} />`)
      .join('') +
    onSolid(el, ctx, paths)
  );
}

const ROUND_ENDS = 'stroke-linecap="round" stroke-linejoin="round"';

/** Small solid faces (a tile, a dot) are drawn with care, or they'd be blots. */
const steady = (el: MavisElement) => Math.min(STEADY_HAND, num(el.roughness));

/** A solid face, sketched. */
const roughSolid = (d: string, el: MavisElement, ctx: Ctx): string =>
  roughPaths(ctx, (g, o) => g.path(d, { ...o, stroke: 'none' }), {
    ...el,
    backgroundColor: strokeOf(el, ctx),
    fillStyle: 'solid',
    roughness: steady(el),
  } as MavisElement);

/** What's drawn on a shape's solid faces: its glyph and spots, in what reads on them. */
function onSolid(el: MavisElement, ctx: Ctx, paths: StencilPaths): string {
  const { glyph = [], glyphWidth = 1.5, spots = [] } = paths;
  if (glyph.length + spots.length === 0) return '';
  const ink = inkOn(strokeOf(el, ctx));
  return (
    spots.map((d) => `<path d="${d}" fill="${ink}" stroke="none" />`).join('') +
    glyph
      .map(
        (d) =>
          `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${num(glyphWidth)}" ${ROUND_ENDS} />`,
      )
      .join('')
  );
}

function shape(el: MavisElement, ctx: Ctx): string {
  const w = num(el.width);
  const h = num(el.height);
  // (A pattern, a database, a diamond…)
  const paths = shapePaths({ ...(el as RectangleElement), width: w, height: h });
  if (paths) return pattern(el, ctx, paths);
  const { defs, attr: fillAttr } = cleanFill(el);
  switch (el.type) {
    case 'rectangle': {
      const r = num((el as RectangleElement).roundness);
      if (ctx.sketchy) {
        return roughPaths(
          ctx,
          (g, o) => (r > 0 ? g.path(roundRect(0, 0, w, h, r), o) : g.rectangle(0, 0, w, h, o)),
          el,
        );
      }
      return `${defs}<rect width="${w}" height="${h}"${r > 0 ? ` rx="${r}"` : ''} ${fillAttr} ${strokeAttrs(el, ctx)} />`;
    }
    case 'ellipse':
      if (ctx.sketchy) return roughPaths(ctx, (g, o) => g.ellipse(w / 2, h / 2, w, h, o), el);
      return `${defs}<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}" ${fillAttr} ${strokeAttrs(el, ctx)} />`;
    case 'line':
    case 'arrow':
      return linear(el as LinearElement, ctx);
    case 'freedraw': {
      const pts = (el as LinearElement).points.map(
        ([x, y]) => [num(x), num(y)] as [number, number],
      );
      if (pts.length < 2) return '';
      if (ctx.sketchy) {
        const drawn = { ...el, fillStyle: 'none' } as MavisElement;
        return roughPaths(
          ctx,
          (g, o) => (pts.length > 2 ? g.curve(pts, o) : g.linearPath(pts, o)),
          drawn,
        );
      }
      const d = strokePath(pts);
      return `<path d="${d}" fill="none" ${strokeAttrs(el, ctx)} stroke-linecap="round" stroke-linejoin="round" />`;
    }
    case 'text':
      return text(el as TextElement, ctx);
    case 'portal':
      return portal(el as PortalElement, ctx);
    case 'image':
      return image(el as ImageElement);
    case 'frame':
      return frame(el as FrameElement, ctx);
    case 'table':
      return table(el as TableElement, ctx);
    default:
      return '';
  }
}

/** Where a shape's words are, in its own coordinates: its icon keeps clear of them. */
function wordsIn(el: MavisElement, ctx: Ctx): Box | null {
  for (const { id, type } of el.boundElements) {
    const label = type === 'text' ? ctx.byId.get(id) : undefined;
    if (label?.type !== 'text' || label.isDeleted || !label.text) continue;
    const box = {
      x: num(label.x),
      y: num(label.y),
      width: num(label.width),
      height: num(label.height),
    };
    const size = num(label.fontSize) || 16;
    const { lines } = laidOut(label, size, box.width, ctx.measure);
    const drawn = {
      width: linesWidth(lines),
      height: lines.length * size * (num(label.lineHeight) || 1.25),
    };
    return wordsBox(el, { ...label, ...box }, drawn);
  }
  return null;
}

/** The shape's icon, if it has one we know, on its tile or in its stroke colour. */
function icon(el: MavisElement, ctx: Ctx): string {
  const def = iconById(iconOf(el as RectangleElement));
  const at =
    def &&
    iconPlacement(
      {
        type: el.type,
        width: num(el.width),
        height: num(el.height),
        stencil: (el as RectangleElement).stencil,
        icon: el.icon,
        labelSide: el.labelSide,
      },
      wordsIn(el, ctx),
    );
  if (!def || !at || el.type === 'portal') return '';
  return at.tile ? tiled(at.tile, def, el, ctx) : iconAt(at, def, strokeOf(el, ctx));
}

/** An icon on its tile. */
function tiled(tile: Tile, def: IconDefinition, el: MavisElement, ctx: Ctx): string {
  const accent = strokeOf(el, ctx);
  const d = tilePath(tile);
  return (
    (ctx.sketchy ? roughSolid(d, el, ctx) : `<path d="${d}" fill="${accent}" />`) +
    iconAt(onTile(tile), def, inkOn(accent))
  );
}

function iconAt(
  at: { x: number; y: number; size: number },
  def: IconDefinition,
  ink: string,
): string {
  return (
    `<g transform="translate(${num(at.x)} ${num(at.y)}) scale(${num(at.size / 24)})" fill="none" stroke="${ink}" ` +
    `stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
    def.paths.map((d) => `<path d="${escapeXml(d)}" />`).join('') +
    '</g>'
  );
}

/** Where a shape's links go, each as its `<a>` begins: its own, then its component's. */
function linkTargets(el: MavisElement, ctx: Ctx): string[] {
  if (!ctx.links) return [];
  const own = el.link ? parseLink(el.link) : null;
  const opens = own && linkAttributes(own, ctx);
  const theirs = ctx.linksOf(el.id).flatMap(({ label, url }) => {
    const goes = webLink(url);
    return goes && !(own?.kind === 'web' && own.url === goes) ? [webAttributes(goes, label)] : [];
  });
  return opens ? [opens, ...theirs] : theirs;
}

function linkAttributes(link: ElementLink, ctx: Ctx): string | null {
  if (!ctx.links) return null;
  if (link.kind === 'diagram') {
    if (!ctx.portalHooks) return null;
    const shape = link.shape ? ` data-shape="${escapeXml(link.shape)}"` : '';
    return `data-diagram="${escapeXml(link.id)}"${shape}`;
  }
  return webAttributes(link.url);
}

const webAttributes = (url: string, name?: string): string =>
  `href="${escapeXml(url)}" target="_blank" rel="noopener noreferrer" ` +
  `aria-label="${escapeXml(`Open ${name?.trim() || linkName(url)}`)}"`;

/** A badge round `[x, y]`, upright however its shape is turned. */
function badge(el: MavisElement, [x, y]: [number, number], icon: string, ctx: Ctx): string {
  const { size } = LINK_BADGE;
  const upright = num(el.angle) ? ` rotate(${num((-num(el.angle) * 180) / Math.PI)})` : '';
  const at = `translate(${num(x)} ${num(y)})${upright} translate(${-size / 2} ${-size / 2})`;
  return (
    `<g transform="${at}">` +
    `<rect width="${size}" height="${size}" rx="6" fill="${ctx.pal.portalFill}" stroke="#868e96" stroke-opacity="0.5" />` +
    `<path transform="translate(4 4) scale(0.5)" d="${icon}" fill="none" stroke="#6366f1" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />` +
    '</g>'
  );
}

/**
 * What opens a shape's links, above its top right corner as in the editor,
 * over everything else. Several: a badge each, named when it's pointed at;
 * for a viewer, one with the links in it, for it to list.
 */
function linkBadges(el: MavisElement, targets: string[], ctx: Ctx): string {
  const title = (target: string) => {
    const name = /aria-label="Open ([^"]*)"/.exec(target)?.[1];
    return name ? `<title>${name}</title>` : '';
  };
  const several = targets.length > 1 && ctx.portalHooks;
  const spots = several ? badgeSpots(1, 0) : badgeSpots(targets.length, num(el.width));
  const at = (i: number): [number, number] => {
    if (el.type !== 'line' && el.type !== 'arrow')
      return [num(el.width) + spots[i][0], spots[i][1]];
    const spot = connectorBadgeAt(el as LinearElement, ctx);
    return [spot[0] + spots[i][0] - spots[0][0], spot[1]];
  };
  const badges = several
    ? `<g class="links" data-count="${targets.length}">${badge(el, at(0), LIST_ICON, ctx)}` +
      `<g display="none">${targets.map((t) => `<a class="link" ${t} />`).join('')}</g></g>`
    : targets
        .map((t, i) => `<a class="link" ${t}>${title(t)}${badge(el, at(i), LINK_ICON, ctx)}</a>`)
        .join('');
  return `<g transform="${transform(el)}">${badges}</g>`;
}

/** Beside a connector's label, or where one would be, from the connector's own corner. */
function connectorBadgeAt(connector: LinearElement, ctx: Ctx): [number, number] {
  const [ox, oy] = [num(connector.x), num(connector.y)];
  const [mx, my] = connectorMidpoint(connector, ctx);
  const label = connector.boundElements
    ?.map((b) => ctx.byId.get(b.id))
    .find((t): t is TextElement => t?.type === 'text');
  const route = routeOf(connector, ctx).map(([px, py]) => [num(px), num(py)] as const);
  const at = connectorBadge(
    route,
    [mx - ox, my - oy],
    label ? labelSize(label, connector, ctx) : null,
  );
  return [at.x + at.dx, at.y + at.dy];
}

/** A curved connector's stretches, out of the sides its shapes have where they are. */
function curveOf(el: LinearElement, ctx: Ctx): CurveSegment[] {
  const points = el.points.map(([x, y]): [number, number] => [num(x), num(y)]);
  return curveSegments({ ...el, x: num(el.x), y: num(el.y), points }, (id) => ctx.byId.get(id));
}

function linear(el: LinearElement, ctx: Ctx): string {
  const pts = routeOf(el, ctx).map(([x, y]) => [num(x), num(y)] as [number, number]);
  if (pts.length < 2) return '';
  let body: string;
  if (el.routingMode === 'curved') {
    // As the canvas draws it
    const d = curvePath(pts[0], curveOf(el, ctx));
    body = ctx.sketchy
      ? roughPaths(ctx, (g, o) => g.path(d, o), el)
      : `<path d="${d}" fill="none" ${strokeAttrs(el, ctx)} />`;
  } else {
    body = ctx.sketchy
      ? roughPaths(ctx, (g, o) => g.linearPath(pts, o), el)
      : `<path d="M ${pts.map((p) => p.join(' ')).join(' L ')}" fill="none" ${strokeAttrs(el, ctx)} />`;
  }
  if (el.type !== 'arrow') return body;
  return body + arrowheads(el, pts, ctx);
}

/** The heads at a connector's ends, exactly as the canvas draws them. */
function arrowheads(el: LinearElement, route: [number, number][], ctx: Ctx): string {
  const ends = routeEnds(route, el.routingMode === 'curved' ? curveOf(el, ctx) : []);
  if (!ends) return '';
  const color = strokeOf(el, ctx);
  const width = num(el.strokeWidth);
  const fills = { ink: color, paper: ctx.pal.background };
  return (
    [
      [el.endArrowhead, ends.end],
      [el.startArrowhead, ends.start],
    ] as const
  )
    .flatMap(([kind, { tip, angle }]) => arrowheadParts(kind, tip, angle, width))
    .map(
      ({ d, fill }) =>
        `<path d="${d}" fill="${fill ? fills[fill] : 'none'}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" />`,
    )
    .join('');
}

/** Same stacks as the editor (apps/web/src/utils/fonts.ts). */
const FONTS: Record<string, string> = {
  'hand-drawn': "'Architects Daughter', 'Segoe Print', 'Comic Sans MS', cursive",
  serif: "Lora, Georgia, 'Times New Roman', serif",
  rounded: "Nunito, 'Arial Rounded MT Bold', Verdana, sans-serif",
  monospace: "'Cascadia Code', 'Fira Code', Menlo, Consolas, monospace",
};
const SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif";

/** Text width without a font engine: letter by letter in the usual font, else about right. */
function approxWidth(line: string, size: number, family: string, format?: TextFormat): number {
  if (!FONTS[family] && !format?.code) return sansWidth(line, size, !!format?.bold);
  const narrow = !['hand-drawn', 'monospace'].includes(family) && !format?.code;
  return line.length * size * (narrow ? 0.55 : 0.6) * (format?.bold ? 1.06 : 1);
}

/** A text's lines, wrapped to a width, and the runs they're cut from. */
function laidOut(label: TextElement, size: number, maxWidth: LineRoom, measure: MeasureWords) {
  const runs = textRuns({ text: String(label.text ?? ''), runs: label.runs });
  const lines = layoutLines(
    plainText(runs),
    maxWidth,
    measureRuns(runs, (s, format) => measure(s, size, label.fontFamily, format)),
  );
  return { runs, lines };
}

/**
 * Laid-out lines in a box `width` wide from `x`, the first one's baseline at
 * `y`. The viewer places each line by its middle or its end, as it's aligned
 * (the widths here are estimates); a list's from its left.
 */
function written(
  { runs, lines }: ReturnType<typeof laidOut>,
  at: {
    x: number;
    y: number;
    width: number;
    size: number;
    lineHeight: number;
    align: string;
    family: string;
    space: number;
    /** The text's colour as kept, not turned light for a dark page. */
    stored: string;
    /** How heavy words that aren't bold are (unsaid: as usual). */
    weight?: number;
  },
  ink: string,
  ctx: Ctx,
): string {
  const align = at.align === 'center' || at.align === 'right' ? at.align : 'left';
  const anchor = { left: 'start', center: 'middle', right: 'end' }[align];
  const edge = { left: 0, center: at.width / 2, right: at.width }[align];
  const offsets = lineOffsets(lines, at.width, align);
  // Spaces at a line's start, or several together, are only kept if it's said
  const all = plainText(runs);
  const spaced = lines.some((l) => /^\s|\s\s|\s$/.test(all.slice(l.from, l.to)));
  const font =
    `font-family="${FONTS[at.family] ?? SANS}" font-size="${at.size}"` +
    (at.weight ? ` font-weight="${at.weight}"` : '') +
    (spaced ? ' xml:space="preserve"' : '');
  const bands: string[] = [];
  const spans = lines
    .map((line, i) => {
      let words = sliceRuns(runs, line.from, line.to);
      let x = at.x + edge;
      let own = anchor;
      if (line.list !== null) {
        // Leading spaces, a nested item's, are in its x: as wide as here
        const all = plainText(words);
        const indent = all.length - all.trimStart().length;
        words = sliceRuns(words, indent);
        x = at.x + offsets[i] + indent * at.space;
        own = 'start';
      }
      const inner = words
        .map((r) => {
          const { bold, italic, underline, strike, code, color, highlight, link } = formatOf(r);
          const goes = link ? parseLink(link) : null;
          const drawn = [(goes || underline) && 'underline', strike && 'line-through']
            .filter(Boolean)
            .join(' ');
          // On a marker's colour, which stays light on a dark page, so do dark words
          const own = highlight ? (color ?? at.stored) : color ? ctx.pal.ink(color) : ink;
          const fill = goes ? linkInk(own) : own;
          const look =
            (bold ? ' font-weight="700"' : '') +
            (italic ? ' font-style="italic"' : '') +
            (code ? ` font-family="${FONTS.monospace}"` : '') +
            (fill !== ink ? ` fill="${fill}"` : '') +
            (drawn ? ` text-decoration="${drawn}"` : '');
          const words = look ? `<tspan${look}>${escapeXml(r.text)}</tspan>` : escapeXml(r.text);
          const target = goes && linkAttributes(goes, ctx);
          return target ? `<a class="link" ${target}>${words}</a>` : words;
        })
        .join('');
      const placed = own === anchor ? '' : ` text-anchor="${own}"`;
      const span = `<tspan x="${num(x)}" y="${num(at.y + i * at.lineHeight)}"${placed}>`;
      for (const band of bandsBehind(words)) {
        const line = { x, y: at.y + i * at.lineHeight, size: at.size, anchor: own };
        const { def, id } = bandFilter(line, plainText(words).length, band);
        bands.push(
          `${def}<text aria-hidden="true" pointer-events="none" ${font} fill="none" text-anchor="${anchor}" filter="url(#${id})">${span}${struck(words, band)}</tspan></text>`,
        );
      }
      return `${span}${inner}</tspan>`;
    })
    .join('');
  return `${bands.join('')}<text ${font} fill="${ink}" text-anchor="${anchor}">${spans}</text>`;
}

/** What's behind some of a line's words, in parts of their size, as the canvas has it. */
interface Band {
  under: (format: TextFormat) => boolean;
  color: string;
  opacity: number;
  /** From the baseline up to its top, and from there down. */
  rise: number;
  height: number;
  /** How far it goes past the words. */
  pad: number;
}

/** A line of each marker pen used, then the tint names from code are on. */
function bandsBehind(words: TextRun[]): Band[] {
  const formats = words.map(formatOf);
  const pens = new Set(formats.flatMap(({ highlight }) => highlight ?? []));
  return [
    ...Array.from(pens, (color) => ({
      under: (f: TextFormat) => f.highlight === color,
      color,
      opacity: 1,
      rise: 0.92,
      height: 1.2,
      pad: 0.04,
    })),
    ...(formats.some((f) => f.code)
      ? [
          {
            under: (f: TextFormat) => f.code,
            color: '#7f7f7f',
            opacity: 0.18,
            rise: 0.95,
            height: 1.25,
            pad: 0.1,
          },
        ]
      : []),
  ];
}

/**
 * Only whoever draws the words knows how wide they are, so what's behind
 * them can't be a box. So the words are drawn there once more, struck through: that goes
 * from end to end of them, spaces and all. This filter then stretches it up
 * and down, and cuts it straight.
 */
function bandFilter(
  { x, y, size, anchor }: { x: number; y: number; size: number; anchor: string },
  letters: number,
  { color, opacity, rise, height, pad }: Band,
): { def: string; id: string } {
  // (No line is wider than its letters set in their own height, bold and all)
  const width = (letters * 1.1 + 2) * size;
  const left = x - { start: size, middle: width / 2, end: width - size }[anchor]!;
  const box = [left, y - size * rise, width, size * height].map((n) => +num(n).toFixed(2));
  // Named by what it does: the same one twice does no harm
  const id = `band_${[...box, color.slice(1)].join('_')}`;
  const [bx, by, w, h] = box;
  return {
    id,
    def:
      `<filter id="${id}" filterUnits="userSpaceOnUse" x="${bx}" y="${by}" width="${w}" height="${h}" color-interpolation-filters="sRGB">` +
      `<feMorphology operator="dilate" radius="${+(size * pad).toFixed(2)} ${size}" />` +
      // (Solid, however thin the line was drawn)
      '<feComponentTransfer result="band"><feFuncA type="linear" slope="9" /></feComponentTransfer>' +
      `<feFlood flood-color="${color}"${opacity < 1 ? ` flood-opacity="${opacity}"` : ''} /><feComposite operator="in" in2="band" /></filter>`,
  };
}

/** A line's words for the band behind some of them: only those show, struck through. */
function struck(words: TextRun[], { under }: Band): string {
  return words
    .map((r) => {
      const format = formatOf(r);
      const { bold, italic, code } = format;
      const look =
        (bold ? ' font-weight="700"' : '') +
        (italic ? ' font-style="italic"' : '') +
        (code ? ` font-family="${FONTS.monospace}"` : '') +
        (under(format) ? ' fill="#000" text-decoration="line-through"' : '');
      return look ? `<tspan${look}>${escapeXml(r.text)}</tspan>` : escapeXml(r.text);
    })
    .join('');
}

/** Where a connector's label sits: `labelPosition` (the middle when unset) along its route as drawn. */
function connectorMidpoint(el: LinearElement, ctx: Ctx): [number, number] {
  const ox = num(el.x);
  const oy = num(el.y);
  if (el.points.length < 2) return [ox, oy];
  const t = Math.min(1, Math.max(0, el.labelPosition === undefined ? 0.5 : num(el.labelPosition)));
  const label = el.boundElements?.map((b) => ctx.byId.get(b.id)).find((l) => l?.type === 'text');
  // (Beside a line too short to hold it, as in the editor)
  const off = el.labelOffset;
  const placed = (route: [number, number][], on: [number, number]): [number, number] => {
    if (off) return [ox + on[0] + num(off[0]), oy + on[1] + num(off[1])];
    const size = label && { width: num(label.width), height: num(label.height) };
    const [x, y] = labelBesideShort(route, on, size);
    return [ox + x, oy + y];
  };
  if (el.routingMode === 'curved' && el.points.length === 2) {
    const [sx, sy] = [num(el.points[0][0]), num(el.points[0][1])];
    const [{ cp1: c1, cp2: c2, end }] = curveOf(el, ctx);
    // On the Bézier it's drawn as
    const at = (v: number): [number, number] => {
      const u = 1 - v;
      const along = (a: number, b: number, c: number, d: number) =>
        u * u * u * a + 3 * u * u * v * b + 3 * u * v * v * c + v * v * v * d;
      return [along(sx, c1.x, c2.x, end.x), along(sy, c1.y, c2.y, end.y)];
    };
    return placed(
      Array.from({ length: 13 }, (_, i) => at(i / 12)),
      at(t),
    );
  }
  const route = routeOf(el, ctx).map(([x, y]) => [num(x), num(y)] as [number, number]);
  // An elbow one in a fan-out or fan-in: on its own leg, as the editor puts it
  if (el.routingMode === 'elbow' && el.labelPosition === undefined && !off) {
    const connectors = (id: string | undefined) =>
      (ctx.byId.get(id ?? '')?.boundElements ?? []).filter(
        (b) => (b.type === 'arrow' || b.type === 'line') && ctx.byId.has(b.id),
      ).length;
    const own = elbowLabelPoint(
      route,
      connectors(el.startBinding?.elementId),
      connectors(el.endBinding?.elementId),
      label,
    );
    if (own) return [ox + own[0], oy + own[1]];
  }
  return placed(route, pointAlongPolyline(route, t));
}

/** How much room a connector's label takes, with its backdrop; null when it says nothing. */
function labelSize(
  label: TextElement,
  connector: LinearElement,
  ctx: Ctx,
): { width: number; height: number } | null {
  if (!String(label.text ?? '').trim()) return null;
  const size = num(label.fontSize) || 16;
  const { lines } = laidOut(label, size, connectorLabelRoom(connector), ctx.measure);
  const lineHeight = size * (num(label.lineHeight) || 1.25);
  return { width: linesWidth(lines) + 12, height: lines.length * lineHeight + 4 };
}

/** A connector's label, centred on its route, on a backdrop so the line doesn't cross it. */
function connectorLabel(label: TextElement, connector: LinearElement, ctx: Ctx): string {
  const size = num(label.fontSize) || 16;
  // Wrapped at the width the editor wraps it at
  const laid = laidOut(label, size, connectorLabelRoom(connector), ctx.measure);
  if (!String(label.text ?? '').trim()) return '';
  const lineHeight = size * (num(label.lineHeight) || 1.25);
  const [mx, my] = connectorMidpoint(connector, ctx);
  const width = linesWidth(laid.lines);
  const height = laid.lines.length * lineHeight;
  const ink = strokeOf(label, ctx);
  const place = {
    x: mx - width / 2,
    y: my - height / 2 + size,
    width,
    size,
    lineHeight,
    align: label.textAlign ?? 'center',
    family: label.fontFamily,
    stored: safeColor(label.strokeColor, '#1e1e1e'),
    space: approxWidth(' ', size, label.fontFamily),
  };
  const route = routeOnPage(connector, ctx);
  const bends = connector.routingMode === 'curved' ? [] : route;
  const back = hiddenByLabel({ route, bends, strokeWidth: num(connector.strokeWidth) }, [mx, my], {
    width,
    height,
  });
  // Of the colour it's on, not to show; none over the edge of a box, off its line
  const { color, torn } = labelPaper(ctx.papers(), connector.id, back);
  const patch = `<rect x="${num(back.x)}" y="${num(back.y)}" width="${num(back.width)}" height="${num(back.height)}"`;
  return (
    (torn && connector.labelOffset
      ? ''
      : `${patch} rx="4" fill="${safeColor(color, ctx.pal.background)}" />`) +
    written(laid, place, ink, ctx)
  );
}

/** The way a connector goes as drawn, on the page (a curve in short stretches). */
function routeOnPage(el: LinearElement, ctx: Ctx): [number, number][] {
  const at = (x: number, y: number): [number, number] => [num(el.x) + num(x), num(el.y) + num(y)];
  if (el.routingMode !== 'curved' || el.points.length < 2) {
    return routeOf(el, ctx).map(([x, y]) => at(x, y));
  }
  let from = { x: num(el.points[0][0]), y: num(el.points[0][1]) };
  const route = [at(from.x, from.y)];
  for (const { cp1, cp2, end } of curveOf(el, ctx)) {
    for (let i = 1; i <= 12; i++) {
      const [v, u] = [i / 12, 1 - i / 12];
      const along = (k: 'x' | 'y') =>
        u * u * u * from[k] + 3 * u * u * v * cp1[k] + 3 * u * v * v * cp2[k] + v * v * v * end[k];
      route.push(at(along('x'), along('y')));
    }
    from = end;
  }
  return route;
}

function text(el: TextElement, ctx: Ctx, behind?: string): string {
  const size = num(el.fontSize) || 16;
  const lineHeight = size * (num(el.lineHeight) || 1.25);
  const w = num(el.width);
  // A label in a shape, or free text given a width, wraps within it, as in the editor
  const wraps = !!el.containerId || el.autoResize === false;
  const h = num(el.height);
  let laid = laidOut(el, size, wraps ? w : Infinity, ctx.measure);
  // A table's row was made as high as its words need: more lines than fit in
  // it are words estimated too wide
  for (let by = 1; behind !== undefined && by < 1.4 && laid.lines.length * lineHeight > h + 1;) {
    by += 0.1;
    laid = laidOut(el, size, w * by, ctx.measure);
  }
  const total = laid.lines.length * lineHeight;
  const top =
    el.verticalAlign === 'middle' ? (h - total) / 2 : el.verticalAlign === 'bottom' ? h - total : 0;
  // Dark ink on a light fill (a sticky note) stays dark on a dark page
  const holder = el.containerId ? ctx.byId.get(el.containerId) : undefined;
  const paper = holder ? luminance(behind ?? fillOf(holder) ?? '') : null;
  const ink =
    paper !== null && paper > 0.5 ? safeColor(el.strokeColor, '#1e1e1e') : strokeOf(el, ctx);
  const place = {
    x: 0,
    y: top + size,
    width: w,
    size,
    lineHeight,
    align: el.textAlign,
    family: el.fontFamily,
    stored: safeColor(el.strokeColor, '#1e1e1e'),
    space: approxWidth(' ', size, el.fontFamily),
  };
  return written(laid, place, ink, ctx);
}

/** Text cut to about `width` (there's no canvas here to measure it with). */
function fitted(text: string, width: number, fontSize: number): string {
  const fits = Math.max(1, Math.floor(width / (fontSize * 0.54)));
  return text.length > fits ? `${text.slice(0, Math.max(1, fits - 1)).trimEnd()}…` : text;
}

/**
 * What a nested system or a frame is called, on one line `width` wide from
 * `x`, its middle at `y`: cut to fit.
 */
function title(
  el: Named,
  at: { x: number; y: number; width: number; align?: string; weight?: number },
  ctx: Ctx,
  /** What it's on, when that has a colour of its own. */
  on?: string,
): string {
  const { fontSize: size, fontFamily: family, strokeColor, ...name } = nameText(el);
  const runs = fitRuns(textRuns(name), at.width, (s, format) =>
    ctx.measure(s, size, family, format),
  );
  const to = plainText(runs).length;
  if (to === 0) return '';
  const stored = safeColor(strokeColor, isFrame(el) ? '#495057' : '#1e1e1e');
  return written(
    { runs, lines: [{ from: 0, to, hang: 0, width: 0, list: null }] },
    {
      ...at,
      // (Letters stand on the line: that far below the middle of them)
      y: at.y + size * 0.35,
      size,
      family,
      align: at.align ?? 'left',
      lineHeight: 0,
      space: 0,
      stored,
    },
    on ? inkOnCard(stored, on, ctx) : ctx.pal.ink(stored),
    ctx,
  );
}

/** A frame: its area, and its name above it, no wider than it is (never sketched). */
function frame(el: FrameElement, ctx: Ctx): string {
  const w = num(el.width);
  const h = num(el.height);
  const { defs, attr } = cleanFill(el);
  const { height, gap } = FRAME_TITLE;
  const name = title(
    el,
    { x: 0, y: -(gap + height / 2), width: w - frameLinkRoom(el), weight: 500 },
    ctx,
  );
  return `${defs}<rect width="${w}" height="${h}" rx="2" ${attr} ${strokeAttrs(el, ctx)} />${name}`;
}

/**
 * A table, as the editor draws it: what's behind its cells, the lines
 * between them and its edge, then its words. Hand-drawn, only its lines are.
 */
function table(given: TableElement, ctx: Ctx): string {
  // Nobody coloured it: on a dark page it's a dark card, like a nested system's
  const plain = safeColor(given.backgroundColor, 'transparent').toLowerCase() === TABLE.background;
  const el =
    ctx.theme === 'dark' && plain ? { ...given, backgroundColor: ctx.pal.portalFill } : given;
  const size = tableLayout(el);
  const [w, h] = [num(size.width), num(size.height)];
  const radius = ctx.sketchy ? 2 : TABLE.corner;
  const paper = safeColor(el.backgroundColor, 'transparent');
  const shown = (fill: string) => safeColor(styleColor(fill, 'fill', ctx.look), 'transparent');
  const fills = tableFills(el).flatMap(({ fill, ...cell }) => {
    const color = shown(fill);
    if (color === 'transparent' || color === paper) return [];
    return `<rect x="${num(cell.x)}" y="${num(cell.y)}" width="${num(cell.width)}" height="${num(cell.height)}" fill="${color}" />`;
  });
  const parts: string[] = [];
  if (paper !== 'transparent') {
    parts.push(`<rect width="${w}" height="${h}" rx="${radius}" fill="${paper}" />`);
  }
  if (fills.length > 0) {
    const id = `cells-${String(el.id).replace(/[^A-Za-z0-9_-]/g, '')}`;
    parts.push(
      `<clipPath id="${id}"><rect width="${w}" height="${h}" rx="${radius}" /></clipPath>`,
      `<g clip-path="url(#${id})">${fills.join('')}</g>`,
    );
  }

  if (num(el.strokeWidth) > 0) {
    const lines = tableLines(el).map(
      ({ x1, y1, x2, y2, nth }) => [num(x1), num(y1), num(x2), num(y2), nth] as const,
    );
    if (ctx.sketchy) {
      const line = (n: number) =>
        ({
          ...el,
          fillStyle: 'none',
          seed: num(el.seed) + n,
          // (A long straight line wanders far at a shape's roughness)
          roughness: Math.min(1, num(el.roughness)),
        }) as MavisElement;
      parts.push(
        hasEdge(el)
          ? roughPaths(ctx, (g, o) => g.rectangle(0, 0, w, h, { ...o, bowing: 0.5 }), line(0))
          : '',
        ...lines.map(([x1, y1, x2, y2, nth]) =>
          roughPaths(ctx, (g, o) => g.line(x1, y1, x2, y2, { ...o, bowing: 0.5 }), line(nth + 1)),
        ),
      );
    } else {
      const d = lines.map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join('');
      parts.push(
        d && `<path d="${d}" fill="none" ${strokeAttrs(el, ctx)} />`,
        hasEdge(el)
          ? `<rect width="${w}" height="${h}" rx="${radius}" fill="none" ${strokeAttrs(el, ctx)} />`
          : '',
      );
    }
  }

  const { padX, padY } = cellSpace(el);
  for (const { cell, text: words } of writtenCells(el)) {
    const box = cellBox(el, cell);
    if (!box) continue;
    const drawn = text(dressElement(words, ctx.look, ctx.theme), ctx, shown(cellFill(el, cell)));
    parts.push(`<g transform="translate(${num(box.x + padX)} ${num(box.y + padY)})">${drawn}</g>`);
  }
  return parts.join('');
}

function portal(el: PortalElement, ctx: Ctx): string {
  const card = portalCard({ ...el, width: num(el.width), height: num(el.height) });
  const given = safeColor(el.backgroundColor, 'transparent');
  const fill = given === 'transparent' ? ctx.pal.portalFill : given;
  const accent = strokeOf(el, ctx);
  const words = inkOnCard(nameText(el).strokeColor, fill, ctx);
  const edge = strokeAttrs(el, ctx);
  const { color: shade } = shadeOf({
    backgroundColor: fill,
    fillStyle: 'solid',
    strokeColor: accent,
  });
  const sheet = (d: string, color: string) =>
    ctx.sketchy
      ? roughPaths(ctx, (g, o) => g.path(d, o), {
          ...el,
          backgroundColor: color,
          fillStyle: 'solid',
        } as MavisElement)
      : `<path d="${d}" fill="${color}" ${edge} />`;
  const parts = [card.under ? sheet(card.under, shade) : '', sheet(card.body, fill)];
  const def = iconById(iconById(el.icon) ? el.icon : PORTAL_ICON);
  if (card.tile && def) parts.push(tiled(card.tile, def, el, ctx));
  parts.push(
    title(el, card.name, ctx, fill),
    `<path d="${card.chevron}" fill="none" stroke="${words}" stroke-opacity="0.55" stroke-width="1.75" ${ROUND_ENDS} />`,
  );
  const { list } = card;
  const names = el.targetDiagramId ? ctx.contentsOf(el.targetDiagramId) : [];
  if (list) {
    portalLines(names, list.fits).forEach(({ text, more }, i) => {
      const y = num(list.y + list.line * (i + 0.5));
      parts.push(
        `<text x="${num(list.x)}" y="${y}" dominant-baseline="central" font-family="${SANS}" font-size="${list.fontSize}" fill="${words}" fill-opacity="${more ? 0.5 : 0.72}">${escapeXml(more ? text : fitted(text, list.width, list.fontSize))}</text>`,
      );
    });
  }
  return parts.join('');
}

/** Words on a card: dark ones stay dark on a light card, on a dark page too. */
function inkOnCard(stored: string, fill: string, ctx: Ctx): string {
  const color = safeColor(stored, '#1e1e1e');
  return (luminance(fill) ?? 1) > 0.5 ? color : ctx.pal.ink(color);
}

/** Inline (data:) images only: external URLs would be fetched by whoever views the SVG. */
function image(el: ImageElement): string {
  const url = typeof el.imageUrl === 'string' ? el.imageUrl : '';
  if (!/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(url)) return '';
  return `<image width="${num(el.width)}" height="${num(el.height)}" href="${url}" preserveAspectRatio="none" />`;
}

function transform(el: MavisElement): string {
  const x = num(el.x);
  const y = num(el.y);
  const angle = num(el.angle);
  if (!angle) return `translate(${x} ${y})`;
  const w = num(el.width);
  const h = num(el.height);
  const deg = num((angle * 180) / Math.PI);
  return `translate(${num(x + w / 2)} ${num(y + h / 2)}) rotate(${deg}) translate(${num(-w / 2)} ${num(-h / 2)})`;
}

// ── Document ─────────────────────────────────────────────────

/**
 * Elements come as clients stored them: arrays the drawing reads are given
 * a usable shape, so one malformed element can't fail the whole picture.
 */
function drawable(el: MavisElement): MavisElement {
  const fix: Record<string, unknown> = {};
  if (!Array.isArray(el.boundElements)) fix.boundElements = [];
  if (el.type === 'line' || el.type === 'arrow' || el.type === 'freedraw') {
    const points = (el as { points?: unknown }).points;
    if (!Array.isArray(points) || !points.every((p) => Array.isArray(p) && p.length >= 2)) {
      fix.points = Array.isArray(points)
        ? points.filter((p) => Array.isArray(p) && p.length >= 2)
        : [];
    }
  }
  return Object.keys(fix).length > 0 ? ({ ...el, ...fix } as MavisElement) : el;
}

const SHADOW_ID = 'mavisdraw-card-shadow';
const SHADOW_FILTER =
  `<defs><filter id="${SHADOW_ID}" x="-20%" y="-40%" width="140%" height="180%">` +
  `<feDropShadow dx="0" dy="${CARD_SHADOW.down}" stdDeviation="${CARD_SHADOW.blur / 2}" ` +
  `flood-color="${CARD_SHADOW.color}" flood-opacity="${CARD_SHADOW.opacity}" /></filter></defs>`;
/** A blur per card: past this, a map this big opens and zooms better without. */
const MAX_SHADOWS = 400;

export function renderSvgMarkup(
  elements: MavisElement[],
  options: SvgMarkupOptions & { backgroundColor?: string } = {},
): string {
  const padding = options.padding ?? 24;
  const theme = options.theme ?? 'light';
  const look = options.look ?? 'paper';
  const live = elements
    .filter((el) => !el.isDeleted)
    .map((el) => dressElement(drawable(el), look, theme));
  const pal = palette(
    theme,
    look === 'board'
      ? CANVAS_BACKGROUND.board.background
      : safeColor(options.backgroundColor, '#ffffff'),
  );
  const sketchy = options.renderMode === 'sketchy';
  const order = stacked(live);
  let papers: Papers | null = null;
  const ctx: Ctx = {
    pal,
    papers: () => (papers ??= papersOf(order)),
    sketchy,
    gen: sketchy ? rough.generator() : null,
    portalHooks: !!options.portalHooks,
    links: !!options.links,
    linksOf: options.linksOf ?? (() => []),
    look,
    theme,
    measure: options.measure ?? approxWidth,
    contentsOf: options.contentsOf ?? (() => []),
    byId: new Map(live.map((el) => [el.id, el])),
  };

  const bounds = computeElementsBounds(live);
  // Room above for the badges of the topmost shapes, when the margin has none
  let badges = '';
  let above = padding;
  for (const el of live) {
    const targets = linkTargets(el, ctx);
    if (targets.length === 0) continue;
    badges += linkBadges(el, targets, ctx);
    const spots = badgeSpots(ctx.portalHooks ? 1 : targets.length, num(el.width));
    above = Math.max(above, LINK_BADGE.size / 2 + 1 - spots[spots.length - 1][1]);
  }
  const x = num((bounds?.x ?? 0) - padding);
  const y = num((bounds?.y ?? 0) - above);
  const w = num((bounds?.width ?? 200) + padding * 2);
  const h = num((bounds?.height ?? 100) + padding + above);
  const width = options.maxWidth && w > options.maxWidth ? options.maxWidth : w;
  const height = num((h * width) / w);

  // Clean lines only: a sketch's many strokes would each cast a shadow
  const shadowed = new Set(
    sketchy ? [] : live.filter((el) => castsShadow(el, look)).map((el) => el.id),
  );
  if (shadowed.size > MAX_SHADOWS) shadowed.clear();
  const shadow = shadowed.size > 0 ? SHADOW_FILTER : '';

  const byId = ctx.byId;
  const body = order
    .map((el) => {
      const container =
        el.type === 'text' && (el as TextElement).containerId
          ? byId.get((el as TextElement).containerId!)
          : undefined;
      if (container && (container.type === 'arrow' || container.type === 'line')) {
        const label = connectorLabel(el as TextElement, container as LinearElement, ctx);
        const opacity = num(el.opacity);
        return label
          ? `<g${opacity < 100 ? ` opacity="${num(opacity / 100)}"` : ''}>${label}</g>`
          : '';
      }
      const form = shape(el, ctx);
      const drawing =
        (form && shadowed.has(el.id) ? `<g filter="url(#${SHADOW_ID})">${form}</g>` : form) +
        icon(el, ctx);
      if (!drawing) return '';
      const opacity = num(el.opacity);
      const attrs = [`transform="${transform(el)}"`];
      if (opacity < 100) attrs.push(`opacity="${num(opacity / 100)}"`);
      if (el.type === 'portal' && ctx.portalHooks) {
        const p = el as PortalElement;
        attrs.push(
          `data-portal="${escapeXml(p.targetDiagramId ?? '')}"`,
          `data-label="${escapeXml(p.label ?? '')}"`,
          'class="portal"',
        );
      }
      return `<g ${attrs.join(' ')}>${drawing}</g>`;
    })
    .join('');

  const background =
    options.background === false
      ? ''
      : `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${pal.background}" />`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${num(width)}" height="${height}">` +
    shadow +
    background +
    body +
    badges +
    '</svg>'
  );
}
