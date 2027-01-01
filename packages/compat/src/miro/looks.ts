import type {
  Arrowhead,
  ElementType,
  FontFamily,
  MavisElement,
  OutlineId,
  RoutingMode,
  StencilId,
} from '@mavisdraw/types';
import { BOX_CORNER } from '@mavisdraw/math';
import { outlineOfCorners } from '@mavisdraw/export/library';
import { fontOf } from '../drawio/labels';
import { faded } from '../drawio/style';
import { hexColour } from '../html';

/** How what's on a Miro board looks here: its shapes, arrow ends, colours and letters. */

interface ShapeLook {
  type: ElementType;
  stencil?: StencilId | OutlineId;
  roundness?: number;
  /** Turned round, for one that's drawn the other way here. */
  turned?: boolean;
}

const box: ShapeLook = { type: 'rectangle', roundness: 0 };
const stencil = (id: StencilId, more: Partial<ShapeLook> = {}): ShapeLook => ({
  ...box,
  stencil: id,
  ...more,
});
const corners = (...at: [number, number][]): ShapeLook => ({
  ...box,
  stencil: outlineOfCorners(at),
});

/** Half a circle on a box's right side (a flowchart's delay). */
const ROUND_END: [number, number][] = Array.from({ length: 13 }, (_, i) => {
  const turn = (i / 12 - 0.5) * Math.PI;
  return [0.6 + 0.4 * Math.cos(turn), 0.5 + 0.5 * Math.sin(turn)];
});

const SHAPES: Record<string, ShapeLook> = {
  rectangle: box,
  round_rectangle: { ...box, roundness: BOX_CORNER },
  circle: { type: 'ellipse' },
  triangle: { type: 'triangle' },
  rhombus: { type: 'diamond' },
  parallelogram: stencil('parallelogram'),
  trapezoid: stencil('trapezoid'),
  pentagon: stencil('pentagon'),
  hexagon: stencil('hexagon'),
  octagon: stencil('octagon'),
  star: stencil('star'),
  cross: stencil('cross'),
  cloud: stencil('cloud'),
  can: { type: 'cylinder' },
  wedge_round_rectangle_callout: stencil('speech-bubble'),
  right_arrow: stencil('arrow-right'),
  left_arrow: stencil('arrow-left'),
  left_right_arrow: stencil('arrow-both'),
  left_brace: stencil('brace'),
  right_brace: stencil('brace', { turned: true }),
  // Flowcharts
  flow_chart_process: box,
  flow_chart_terminator: stencil('pill'),
  flow_chart_decision: { type: 'diamond' },
  flow_chart_connector: { type: 'ellipse' },
  flow_chart_or: { type: 'ellipse' },
  flow_chart_summing_junction: { type: 'ellipse' },
  flow_chart_input_output: stencil('parallelogram'),
  flow_chart_magnetic_disk: { type: 'cylinder' },
  flow_chart_magnetic_drum: { type: 'queue' },
  flow_chart_online_storage: { type: 'queue' },
  flow_chart_document: stencil('document'),
  flow_chart_multidocuments: stencil('documents'),
  flow_chart_manual_input: stencil('manual-input'),
  flow_chart_manual_operation: corners([0, 0], [1, 0], [0.8, 1], [0.2, 1]),
  flow_chart_merge: corners([0, 0], [1, 0], [0.5, 1]),
  flow_chart_offpage_connector: corners([0, 0], [1, 0], [1, 0.6], [0.5, 1], [0, 0.6]),
  flow_chart_delay: corners([0, 0], ...ROUND_END, [0, 1]),
  flow_chart_display: corners([0, 0.5], [0.15, 0], ...ROUND_END, [0.15, 1]),
  flow_chart_preparation: stencil('hexagon'),
  flow_chart_predefined_process: stencil('subprocess'),
  flow_chart_predefined_process_2: stencil('subprocess'),
  flow_chart_internal_storage: stencil('subprocess'),
  flow_chart_note_square: box,
  flow_chart_note_curly_left: stencil('brace'),
  flow_chart_note_curly_right: stencil('brace', { turned: true }),
};

/** Whether a shape's name is one that's known here. */
export const knowsShape = (name: unknown): boolean =>
  typeof name === 'string' && Object.hasOwn(SHAPES, name);

/** A shape by Miro's name for it: a box for one that isn't known. */
export const shapeLook = (name: unknown): ShapeLook =>
  knowsShape(name) ? SHAPES[name as string] : box;

/** Miro's sticky notes, by the name of their colour. */
export const NOTE_PAPER: Record<string, string> = {
  gray: '#f5f6f8',
  light_yellow: '#fff9b1',
  yellow: '#f5d128',
  orange: '#ff9d48',
  light_green: '#d5f692',
  green: '#c9df56',
  dark_green: '#93d275',
  cyan: '#67c6c0',
  light_pink: '#ffcee0',
  pink: '#ea94bb',
  violet: '#be88c7',
  red: '#f0939d',
  light_blue: '#a6ccf5',
  blue: '#6cd8fa',
  dark_blue: '#9fa9ff',
  black: '#000000',
};

const CAPS: Record<string, Arrowhead> = {
  none: 'none',
  arrow: 'arrow',
  // (Its usual end: a filled head with its back cut in)
  stealth: 'triangle',
  rounded_stealth: 'triangle',
  filled_triangle: 'triangle',
  triangle: 'triangle-outline',
  filled_oval: 'dot',
  oval: 'circle',
  filled_diamond: 'diamond',
  diamond: 'diamond-outline',
  erd_one: 'bar',
  erd_only_one: 'one',
  erd_many: 'many',
  erd_one_or_many: 'one-or-many',
  erd_zero_or_one: 'zero-or-one',
  erd_zero_or_many: 'zero-or-many',
};

/** An arrow's end: `usual` where Miro doesn't say, a plain arrow for one that isn't known. */
export function arrowEnd(cap: unknown, usual: Arrowhead): Arrowhead {
  if (typeof cap !== 'string') return usual;
  return Object.hasOwn(CAPS, cap) ? CAPS[cap] : 'arrow';
}

export const routing = (shape: unknown): RoutingMode =>
  shape === 'straight' ? 'straight' : shape === 'elbowed' ? 'elbow' : 'curved';

/** A number Miro writes as one or as text. */
export function numberIn(value: unknown, usual: number): number {
  const n = typeof value === 'number' ? value : parseFloat(typeof value === 'string' ? value : '');
  return Number.isFinite(n) ? n : usual;
}

/** A colour, faded as far as it's see-through; null when nothing's left of it. */
export function colourIn(value: unknown, opacity: unknown, usual: string | null): string | null {
  const given = typeof value === 'string' ? value : null;
  if (given === 'transparent') return null;
  const color = hexColour(given?.slice(0, 7)) ?? usual;
  const share = Math.min(1, Math.max(0, numberIn(opacity, 1)));
  return color && share > 0 ? faded(color, share) : null;
}

const INK = '#1a1a1a';

/** What a shape's painted with. */
export function paintOf(
  style: Record<string, unknown>,
): Pick<
  MavisElement,
  'strokeColor' | 'strokeWidth' | 'strokeStyle' | 'backgroundColor' | 'fillStyle'
> {
  // (Without a colour it's see-through, whatever the opacity says)
  const fill = style.fillColor ? colourIn(style.fillColor, style.fillOpacity, null) : null;
  const line = colourIn(style.borderColor, style.borderOpacity, INK);
  const width = numberIn(style.borderWidth, 2);
  return {
    strokeColor: line ?? INK,
    strokeWidth: line ? Math.max(0, width) : 0,
    strokeStyle: dashes(style.borderStyle),
    backgroundColor: fill ?? 'transparent',
    fillStyle: fill ? 'solid' : 'none',
  };
}

export const dashes = (style: unknown): 'solid' | 'dashed' | 'dotted' =>
  style === 'dashed' || style === 'dotted' ? style : 'solid';

/** Miro's fonts have words for names, as `roboto_mono`. */
export const fontIn = (name: unknown): FontFamily =>
  typeof name === 'string' ? fontOf(name.replace(/_/g, ' ')) : 'sans-serif';
