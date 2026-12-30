import type { OutlineId, RectangleElement, StencilId } from '@mavisdraw/types';
import {
  detailWidth,
  iconById,
  iconOf,
  iconPlacement,
  inkOn,
  shadeOf,
  stencilById,
  stencilInsets,
  tilePath,
} from '@mavisdraw/export/library';

/**
 * Pattern shapes in draw.io files. draw.io has no shapes like them, but a
 * file can bring its own: an outline kept in the cell's style, in mxGraph's
 * stencil format. So a topic looks like a topic there too, and `mavisdraw`
 * in the style says which pattern it is, for reading it back.
 */

const attrs = (values: Record<string, string | number>) =>
  Object.entries(values)
    .map(([k, v]) => ` ${k}="${v}"`)
    .join('');
const node = (name: string, values: Record<string, string | number> = {}) =>
  `<${name}${attrs(values)}/>`;

/** Numbers as SVG writes them: "0-20" is two, and so is ".5.5". */
const NUMBER = /[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/gi;
/** How many numbers each command takes. */
const TAKES: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, S: 4, A: 7, Z: 0 };

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * An SVG path as a stencil's: absolute, and only the commands it has. `at`
 * puts one drawn on a 24 by 24 grid (an icon) where it goes.
 */
export function stencilPath(d: string, at?: { x: number; y: number; size: number }): string {
  const k = at ? at.size / 24 : 1;
  const px = (x: number) => round((at?.x ?? 0) + x * k);
  const py = (y: number) => round((at?.y ?? 0) + y * k);
  const parts: string[] = [];
  let [x, y] = [0, 0];
  let start = [0, 0];
  // Where the last curve pulled from, for one that goes smoothly on
  let pull: [number, number] | null = null;
  for (const [, letter, rest] of d.matchAll(/([A-DF-Za-df-z])([^A-DF-Za-df-z]*)/g)) {
    const command = letter.toUpperCase();
    const takes = TAKES[command];
    if (takes === undefined) throw new Error(`No "${letter}" in a stencil's path`);
    if (command === 'Z') {
      parts.push(node('close'));
      [x, y] = start;
      pull = null;
      continue;
    }
    const n = (rest.match(NUMBER) ?? []).map(Number);
    for (let i = 0; i + takes <= n.length; i += takes) {
      const v = n.slice(i, i + takes);
      const [ox, oy] = letter === command ? [0, 0] : [x, y];
      // Its points, whichever way they were written
      const point = (j: number): [number, number] => [ox + v[j], oy + v[j + 1]];
      let next: [number, number];
      let pulled: [number, number] | null = null;
      switch (command) {
        case 'H':
          next = [ox + v[0], y];
          break;
        case 'V':
          next = [x, oy + v[0]];
          break;
        case 'A':
          next = point(5);
          break;
        default:
          next = point(takes - 2);
      }
      const end = { x: px(next[0]), y: py(next[1]) };
      if (command === 'M' && i === 0) {
        parts.push(node('move', end));
        start = next;
      } else if (command === 'Q') {
        const [x1, y1] = point(0);
        parts.push(node('quad', { x1: px(x1), y1: py(y1), x2: end.x, y2: end.y }));
      } else if (command === 'C' || command === 'S') {
        const [x1, y1]: [number, number] =
          command === 'C' ? point(0) : pull ? [2 * x - pull[0], 2 * y - pull[1]] : [x, y];
        pulled = point(takes - 4);
        parts.push(
          node('curve', {
            x1: px(x1),
            y1: py(y1),
            x2: px(pulled[0]),
            y2: py(pulled[1]),
            x3: end.x,
            y3: end.y,
          }),
        );
      } else if (command === 'A') {
        const [rx, ry, turn, large, sweep] = v;
        parts.push(
          node('arc', {
            rx: round(rx * k),
            ry: round(ry * k),
            'x-axis-rotation': turn,
            'large-arc-flag': large,
            'sweep-flag': sweep,
            ...end,
          }),
        );
      } else parts.push(node('line', end));
      [x, y] = next;
      pull = pulled;
    }
  }
  return `<path>${parts.join('')}</path>`;
}

/**
 * A shape drawn as its pattern: faces a shade darker, its outline over them,
 * then inner lines, solid faces and what's on them, and its icon.
 */
function stencilXml(el: RectangleElement, id: StencilId | OutlineId): string | null {
  const def = stencilById(id);
  const w = Math.abs(el.width);
  const h = Math.abs(el.height);
  if (!def || !(w > 0) || !(h > 0)) return null;
  const {
    body,
    open,
    details,
    shade = [],
    solid = [],
    glyph = [],
    glyphWidth = 1.5,
    spots = [],
  } = def.paths(w, h);
  const tone = shadeOf(el);
  const outline = body ? stencilPath(body) : '';
  // (It sets the shape's own opacity aside, so that's in it)
  const wash =
    tone.opacity < 1 ? node('fillalpha', { alpha: (tone.opacity * el.opacity) / 100 }) : '';
  const filled = (paths: string[], color: string, extra = '') =>
    paths.length
      ? `<save/>${node('fillcolor', { color })}${extra}` +
        `${paths.map((d) => `${stencilPath(d)}<fill/>`).join('')}<restore/>`
      : '';
  const drawn = (paths: string[], color: string, width: number, at?: Tiled) =>
    paths.length
      ? `<save/>${node('strokecolor', { color })}${node('strokewidth', { width, fixed: 1 })}` +
        `${paths.map((d) => `${stencilPath(d, at)}<stroke/>`).join('')}<restore/>`
      : '';
  const ink = el.strokeColor;
  const onInk = inkOn(ink);
  const icon = iconById(iconOf(el));
  const at = icon ? iconPlacement(el) : null;
  return (
    `<shape${attrs({ name: id, w, h, aspect: 'variable', strokewidth: 'inherit' })}>` +
    `<background>${outline}</background><foreground>${outline && '<fill/>'}` +
    filled(shade, tone.color, wash) +
    (outline && `${outline}<stroke/>`) +
    (open ? `${stencilPath(open)}<stroke/>` : '') +
    node('dashed', { dashed: 0 }) +
    node('linecap', { cap: 'round' }) +
    node('linejoin', { join: 'round' }) +
    node('strokewidth', { width: detailWidth(el.strokeWidth), fixed: 1 }) +
    details.map((d) => `${stencilPath(d)}<stroke/>`).join('') +
    filled([...solid, ...(at?.tile ? [tilePath(at.tile)] : [])], ink) +
    filled(spots, onInk) +
    drawn(glyph, onInk, glyphWidth) +
    (icon && at ? drawn(icon.paths, at.tile ? onInk : ink, (2 * at.size) / 24, at) : '') +
    '</foreground></shape>'
  );
}

type Tiled = { x: number; y: number; size: number };

/**
 * As draw.io keeps one: deflated, in base 64. Deflate's "stored" form, which
 * needs no compressor (they're a couple of kilobytes, of plain ASCII).
 */
function packed(xml: string): string {
  let bytes = '';
  const MAX = 0xffff;
  for (let i = 0; i < xml.length; i += MAX) {
    const part = xml.slice(i, i + MAX);
    const n = part.length;
    const last = i + MAX >= xml.length ? 1 : 0;
    bytes += String.fromCharCode(last, n & 255, n >> 8, ~n & 255, (~n >> 8) & 255) + part;
  }
  return btoa(bytes);
}

/** The styles that draw a shape as its pattern; none for a plain box (or a sticky note). */
export function patternStyles(el: RectangleElement): Array<[string, string]> {
  if (!el.stencil || el.stencil === 'sticky-note') return [];
  const xml = stencilXml(el, el.stencil);
  if (!xml) return [];
  // The name keeps clear of its glyph, its lid or its arrows
  const { top, right, bottom, left } = stencilInsets(el.stencil, el.width, el.height);
  return [
    ['shape', `stencil(${packed(xml)})`],
    ['mavisdraw', el.stencil],
    ...Object.entries({ Top: top, Right: right, Bottom: bottom, Left: left })
      .filter(([, room]) => room > 0)
      .map(([side, room]): [string, string] => [`spacing${side}`, String(Math.round(room))]),
  ];
}

/** draw.io's own shapes for what the patterns stand for (its integration patterns, its actor). */
const OF_DRAWIO: Record<string, StencilId> = {
  umlActor: 'person',
  actor: 'person',
  'mxgraph.eip.aggregator': 'aggregator',
  'mxgraph.eip.splitter': 'splitter',
  'mxgraph.eip.content_based_router': 'router',
  'mxgraph.eip.dynamic_router': 'router',
  'mxgraph.eip.messaging_gateway': 'gateway',
  'mxgraph.eip.message_1': 'message',
  'mxgraph.eip.message_2': 'message',
  'mxgraph.eip.message_filter': 'filter',
  'mxgraph.eip.message_translator': 'translator',
  'mxgraph.eip.deadLetterChannel': 'dead-letter',
  // Its general, flowchart and arrow shapes
  parallelogram: 'parallelogram',
  trapezoid: 'trapezoid',
  hexagon: 'hexagon',
  process: 'subprocess',
  document: 'document',
  cloud: 'cloud',
  cube: 'cube',
  folder: 'folder',
  step: 'step',
  singleArrow: 'arrow-right',
  doubleArrow: 'arrow-both',
  cross: 'cross',
  callout: 'speech-bubble',
  manualInput: 'manual-input',
  umlLifeline: 'lifeline',
  umlFrame: 'titled-box',
  curlyBracket: 'brace',
  'mxgraph.dfd.loop': 'pill',
  'mxgraph.basic.star': 'star',
  'mxgraph.basic.pentagon': 'pentagon',
  'mxgraph.basic.octagon': 'octagon',
  'mxgraph.basic.octagon2': 'octagon',
  'mxgraph.flowchart.data': 'parallelogram',
  'mxgraph.flowchart.document': 'document',
  'mxgraph.flowchart.document2': 'document',
  'mxgraph.flowchart.manual_input': 'manual-input',
  'mxgraph.flowchart.manual_operation': 'trapezoid',
  'mxgraph.flowchart.multi-document': 'documents',
  'mxgraph.flowchart.predefined_process': 'subprocess',
  'mxgraph.flowchart.preparation': 'hexagon',
  'mxgraph.flowchart.terminator': 'pill',
  'mxgraph.arrows2.arrow': 'arrow-right',
  'mxgraph.arrows2.twoWayArrow': 'arrow-both',
};

/** The pattern a cell is drawn as, by its style. */
export function patternOf(style: Map<string, string>): StencilId | OutlineId | null {
  const own = style.get('mavisdraw');
  const drawn = stencilById(own);
  if (drawn) return drawn.id;
  const shape = style.get('shape') ?? style.get('_shape') ?? '';
  const pattern = Object.hasOwn(OF_DRAWIO, shape) ? OF_DRAWIO[shape] : null;
  return pattern === 'arrow-right' ? (FACING[style.get('direction') ?? ''] ?? pattern) : pattern;
}

/** draw.io's one block arrow, by the way it faces. */
const FACING: Record<string, StencilId> = {
  west: 'arrow-left',
  north: 'arrow-up',
  south: 'arrow-down',
};

/** A two-way arrow that draw.io stands up inside the cell's box: how far round it is. */
export function quarterTurned(style: Map<string, string>): number {
  if (!/^(doubleArrow|mxgraph\.arrows2\.twoWayArrow)$/.test(style.get('shape') ?? '')) return 0;
  const direction = style.get('direction');
  return direction === 'south' ? Math.PI / 2 : direction === 'north' ? -Math.PI / 2 : 0;
}
