import type {
  ElementType,
  LabelSide,
  MavisElement,
  OutlineId,
  RenderMode,
  StencilId,
} from '@mavisdraw/types';
import { catalogFor } from '@mavisdraw/export/library';
import { inferElementType, mapOpacity } from './mapping';
import { cornersOf, isOpen, outlineFor, quartersOf } from './outlines';
import { patternOf, quarterTurned } from './pattern';
import { colourOf, coloursOf, cornerOf, INK, numberOf, paint, PAPER, type Style } from './style';
import type { DrawioCell } from './types';

/** What a draw.io shape is here: its kind, its box and how it's painted. */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What every element made from a file has. */
export function blank(id: string, diagramId: string) {
  return {
    id,
    diagramId,
    angle: 0,
    opacity: 100,
    strokeColor: INK,
    backgroundColor: 'transparent',
    fillStyle: 'none' as const,
    strokeWidth: 1,
    strokeStyle: 'solid' as const,
    roughness: 0,
    seed: Math.floor(Math.random() * 2147483647),
    renderMode: 'clean' as RenderMode,
    layerId: 'default',
    groupIds: [] as string[],
    isLocked: false,
    isDeleted: false,
    boundElements: [] as { id: string; type: string }[],
    version: 1,
    updatedAt: Date.now(),
  };
}

/** The hand a page is drawn in: draw.io's sketch style. */
export const hand = (style: Style) =>
  style.get('sketch') === '1' || style.get('comic') === '1'
    ? { renderMode: 'sketchy' as RenderMode, roughness: 1 }
    : {};

export const boxOf = (cell: DrawioCell): Box => {
  const { x = 0, y = 0, width = 0, height = 0 } = cell.geometry ?? {};
  return { x, y, width, height };
};

/** A box on its side, about the same middle. */
const onSide = ({ x, y, width, height }: Box): Box => ({
  x: x + (width - height) / 2,
  y: y + (height - width) / 2,
  width: height,
  height: width,
});

const radians = (degrees: number) => {
  const turn = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return ((turn === -180 ? 180 : turn) * Math.PI) / 180;
};

/** How far round a cell's words are: with their shape, or a quarter turn back from it. */
export const wordsAngle = (style: Style): number =>
  radians(numberOf(style, 'rotation') - (style.get('horizontal') === '0' ? 90 : 0));

type Made = Partial<MavisElement> & Box & { type: ElementType };

/** A cell's shape, all but its words. Null when there's nothing of it to draw. */
export function shapeFor(cell: DrawioCell, style: Style): Made | null {
  const box = boxOf(cell);
  if (!(box.width > 0) || !(box.height > 0)) return null;
  const look = {
    ...paint(style),
    ...hand(style),
    opacity: mapOpacity(style as Map<string, string>),
    angle: radians(numberOf(style, 'rotation')),
  };
  const picture = pictureIn(style, box, look.angle);
  if (picture) return { ...look, strokeWidth: 0, ...picture } as Made;
  if (style.get('shape') === 'line') return ruled(box, style, look);
  const icon = iconLook(style);
  if (icon) return { ...look, ...box, type: 'rectangle', roundness: 0, ...icon } as Made;

  const pattern = patternFor(style);
  if (pattern) {
    const turned = quarterTurned(style as Map<string, string>);
    return {
      ...look,
      ...(turned ? onSide(box) : box),
      angle: look.angle + turned + (pattern === 'brace' && facesBack(style) ? Math.PI : 0),
      type: 'rectangle',
      roundness: cornerOf(style, box.width, box.height),
      stencil: pattern,
    } as Made;
  }

  // Words a quarter turn back from their shape: the shape on its side, and
  // turned with them, looks the same, and its words are its label still
  const back = style.get('horizontal') === '0' ? 1 : 0;
  const placed = back
    ? { ...onSide(box), angle: wordsAngle(style) }
    : { ...box, angle: look.angle };
  const corners = cornersOf(style, box.width, box.height, back);
  if (corners) {
    const outline = outlineFor(corners);
    const bare = isOpen(style) ? { backgroundColor: 'transparent', fillStyle: 'none' } : {};
    return outline === 'triangle'
      ? ({ ...look, ...placed, type: 'triangle' } as Made)
      : ({
          ...look,
          ...placed,
          ...bare,
          type: 'rectangle',
          roundness: 0,
          stencil: outline,
        } as Made);
  }
  const type = kindOf(style);
  if (type === 'cylinder' || type === 'queue') return { ...look, ...box, type } as Made;
  if (type !== 'rectangle') return { ...look, ...placed, type } as Made;
  if (/^note2?$/.test(style.get('shape') ?? '')) {
    return { ...look, ...box, type, stencil: 'sticky-note', roundness: 0 } as Made;
  }
  return { ...look, ...placed, type, roundness: cornerOf(style, box.width, box.height) } as Made;
}

/** Round shapes and drums draw.io has more names for. */
const KINDS: Record<string, ElementType> = {
  doubleEllipse: 'ellipse',
  umlControl: 'ellipse',
  umlEntity: 'ellipse',
  umlBoundary: 'ellipse',
  orEllipse: 'ellipse',
  sumEllipse: 'ellipse',
  lineEllipse: 'ellipse',
  endState: 'ellipse',
  startState: 'ellipse',
  waypoint: 'ellipse',
  'mxgraph.flowchart.start_1': 'ellipse',
  'mxgraph.flowchart.start_2': 'ellipse',
  'mxgraph.flowchart.on-page_reference': 'ellipse',
  'mxgraph.flowchart.or': 'ellipse',
  'mxgraph.flowchart.summing_function': 'ellipse',
  'mxgraph.flowchart.decision': 'diamond',
  'mxgraph.flowchart.collate': 'diamond',
  'mxgraph.flowchart.sort': 'diamond',
  'mxgraph.flowchart.database': 'cylinder',
  'mxgraph.flowchart.direct_data': 'queue',
  'mxgraph.arrows2.cylinder': 'cylinder',
};

function kindOf(style: Style): ElementType {
  const shape = style.get('shape') ?? '';
  if (Object.hasOwn(KINDS, shape)) return KINDS[shape];
  const type = inferElementType(style as Map<string, string>, false);
  return type === 'text' || type === 'triangle' ? 'rectangle' : type;
}

const facesBack = (style: Style) => (style.get('flipH') === '1') !== (quartersOf(style) === 2);

/** Which of our patterns it is, the right way up: turned or flipped, one with corners goes by them. */
function patternFor(style: Style): StencilId | OutlineId | null {
  const pattern = patternOf(style as Map<string, string>);
  if (!pattern || style.get('mavisdraw')) return pattern;
  const flipped = style.get('flipH') === '1';
  if (flipped && pattern === 'arrow-right') return 'arrow-left';
  if (flipped && pattern === 'arrow-left') return 'arrow-right';
  if (style.get('flipV') === '1' && pattern === 'arrow-up') return 'arrow-down';
  if (style.get('flipV') === '1' && pattern === 'arrow-down') return 'arrow-up';
  // (Its corners are only known here when it's turned)
  return cornersOf(style, 100, 100, style.get('horizontal') === '0' ? 1 : 0) ? null : pattern;
}

/** draw.io's separator: a line across the middle of its box, or down it. */
function ruled(box: Box, style: Style, look: ReturnType<typeof paint> & { angle: number }): Made {
  const down = quartersOf(style) % 2 === 1;
  const [w, h] = down ? [0, box.height] : [box.width, 0];
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const [cos, sin] = [Math.cos(look.angle), Math.sin(look.angle)];
  const [dx, dy] = [w * cos - h * sin, w * sin + h * cos];
  return {
    ...look,
    angle: 0,
    backgroundColor: 'transparent',
    fillStyle: 'none',
    type: 'line',
    x: middle.x - dx / 2,
    y: middle.y - dy / 2,
    width: 0,
    height: 0,
    points: [
      [0, 0],
      [dx, dy],
    ],
    startBinding: null,
    endBinding: null,
    startArrowhead: 'none',
    endArrowhead: 'none',
    routingMode: 'straight',
  } as Made;
}

// ── Pictures and icons ───────────────────────────────────────

/**
 * A picture's address, for one that's in the file. draw.io leaves out that
 * it's in base 64 (a ";" would end the style there).
 */
export function pictureUrl(image: string | undefined): string | null {
  const [, type, rest] = /^data:(image\/[a-z0-9.+-]+)(?:;base64)?,(.+)$/i.exec(image ?? '') ?? [];
  if (!type) return null;
  if (/^[A-Za-z0-9+/=\s]+$/.test(rest)) return `data:${type};base64,${rest}`;
  return `data:${type},${rest}`;
}

/** An image cell: one with its picture in the file, fitted in its box as draw.io fits it. */
function pictureIn(style: Style, box: Box, angle: number): Made | null {
  if (style.get('shape') !== 'image') return null;
  const imageUrl = pictureUrl(style.get('image'));
  if (!imageUrl) return null;
  return {
    ...box,
    angle,
    type: 'image',
    imageUrl,
    aspectRatio: box.width / box.height,
  } as Made;
}

/** The provider a set of draw.io's shapes is of, for finding what one stands for. */
const SETS: Array<[RegExp, string]> = [
  [/^mxgraph\.aws|img\/lib\/(clip_art\/)?aws/, 'aws'],
  [/^mxgraph\.gcp|img\/lib\/(clip_art\/)?gcp/, 'google cloud'],
  [/^mxgraph\.(azure|mscae)|img\/lib\/(azure|mscae)/, 'azure'],
  [/^mxgraph\.kubernetes/, 'kubernetes'],
  [/^mxgraph\.(weblogos|networks|cisco\w*|office|citrix\w*|webicons|signs)\b/, ''],
  [/^img\/lib\/|^stencils\//, ''],
];

/** What an icon stands for ("aws simple storage service"), by its style. */
function pictured(style: Style): string | null {
  const shape = style.get('shape') ?? '';
  const image = style.get('image') ?? '';
  const from = shape === 'image' || shape === 'label' ? image : shape;
  const set = SETS.find(([names]) => names.test(from));
  if (!set) return null;
  const of = style.get('resIcon') ?? style.get('prIcon') ?? from;
  const name = of
    .replace(/\.(svg|png)$/i, '')
    .split(/[./]/)
    .pop()!
    .replace(/[_-]+/g, ' ');
  return `${set[1]} ${name}`.trim();
}

/** A cloud's icon, or a network's: the nearest of ours, large, in its colours. */
function iconLook(style: Style): Partial<MavisElement> | null {
  const name = pictured(style);
  if (name === null) return null;
  const icon = catalogFor(name)?.icon;
  const shape = style.get('shape') ?? '';
  // A group's icon is in its corner, a box round the rest
  if (/\.group\w*$|groupCenter/.test(shape)) return null;
  const { fill, stroke } = coloursOf(style);
  // Drawn on a tile in its colour, or in that colour itself
  const tile = /resourceIcon|productIcon|hexIcon|\.icon2?$/i.test(shape) && fill !== null;
  const ink = shape === 'image' || shape === 'label' ? '#0078d4' : (fill ?? stroke ?? INK);
  return {
    icon: icon ?? 'box',
    strokeWidth: 0,
    ...(tile
      ? {
          backgroundColor: fill,
          fillStyle: 'solid',
          strokeColor: colourOf(style.get('strokeColor'), PAPER) ?? PAPER,
        }
      : { backgroundColor: 'transparent', fillStyle: 'none', strokeColor: ink }),
  } as Partial<MavisElement>;
}

/** Which side of its shape a cell's words are on, by its style; null for inside, 'corner' for off one. */
export function sideOf(style: Style): LabelSide | 'corner' | null {
  const across = style.get('labelPosition');
  const down = style.get('verticalLabelPosition');
  const beside = across === 'left' || across === 'right' ? across : null;
  const over = down === 'top' || down === 'bottom' ? down : null;
  return beside && over ? 'corner' : (beside ?? over);
}
