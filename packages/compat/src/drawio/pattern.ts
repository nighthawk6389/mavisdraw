import type { RectangleElement, StencilId } from '@mavisdraw/types';
import { detailWidth, shadeOf, stencilById, stencilInsets } from '@mavisdraw/export/library';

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

/** An SVG path (absolute commands, as the patterns are drawn with) as a stencil's. */
export function stencilPath(d: string): string {
  const parts: string[] = [];
  for (const [, command, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const n = rest.trim()
      ? rest
          .trim()
          .split(/[\s,]+/)
          .map(Number)
      : [];
    const each = (size: number, write: (at: number[]) => string) => {
      for (let i = 0; i + size <= n.length; i += size) parts.push(write(n.slice(i, i + size)));
    };
    switch (command) {
      case 'M':
        each(2, ([x, y]) => node('move', { x, y }));
        break;
      case 'L':
        each(2, ([x, y]) => node('line', { x, y }));
        break;
      case 'Q':
        each(4, ([x1, y1, x2, y2]) => node('quad', { x1, y1, x2, y2 }));
        break;
      case 'C':
        each(6, ([x1, y1, x2, y2, x3, y3]) => node('curve', { x1, y1, x2, y2, x3, y3 }));
        break;
      case 'A':
        each(7, ([rx, ry, turn, large, sweep, x, y]) =>
          node('arc', {
            rx,
            ry,
            'x-axis-rotation': turn,
            'large-arc-flag': large,
            'sweep-flag': sweep,
            x,
            y,
          }),
        );
        break;
      case 'Z':
      case 'z':
        parts.push(node('close'));
        break;
      default:
        throw new Error(`No "${command}" in a stencil's path`);
    }
  }
  return `<path>${parts.join('')}</path>`;
}

/** A shape drawn as its pattern: faces a shade darker, its outline over them, then inner lines. */
function stencilXml(el: RectangleElement, id: StencilId): string | null {
  const def = stencilById(id);
  const w = Math.abs(el.width);
  const h = Math.abs(el.height);
  if (!def || !(w > 0) || !(h > 0)) return null;
  const { body, details, shade = [] } = def.paths(w, h);
  const tone = shadeOf(el);
  const outline = stencilPath(body);
  // (It sets the shape's own opacity aside, so that's in it)
  const wash =
    tone.opacity < 1 ? node('fillalpha', { alpha: (tone.opacity * el.opacity) / 100 }) : '';
  const faces = shade.map((d) => `${stencilPath(d)}<fill/>`).join('');
  return (
    `<shape${attrs({ name: id, w, h, aspect: 'variable', strokewidth: 'inherit' })}>` +
    `<background>${outline}</background><foreground><fill/>` +
    (faces ? `<save/>${node('fillcolor', { color: tone.color })}${wash}${faces}<restore/>` : '') +
    `${outline}<stroke/>` +
    node('dashed', { dashed: 0 }) +
    node('strokewidth', { width: detailWidth(el.strokeWidth), fixed: 1 }) +
    details.map((d) => `${stencilPath(d)}<stroke/>`).join('') +
    '</foreground></shape>'
  );
}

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
export function patternOf(style: Map<string, string>): StencilId | null {
  const own = style.get('mavisdraw');
  if (stencilById(own)) return own as StencilId;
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
