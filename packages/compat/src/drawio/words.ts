import type { MavisElement, TextElement } from '@mavisdraw/types';
import { labelBeside, labelRoom } from '@mavisdraw/export/library';
import type { XY } from './cells';
import {
  fittingSize,
  labelLook,
  labelPlace,
  linesThere,
  spacing,
  wordsOf,
  wraps,
  type Measure,
  type Words,
} from './labels';
import { blank, boxOf, sideOf, wordsAngle, type Box } from './shapes';
import type { Style } from './style';
import type { DrawioCell } from './types';

/**
 * Where a cell's words go: in its shape or against a side of it, as a label
 * of ours is; or, where draw.io writes them somewhere a label can't be, as a
 * text of their own at that spot.
 */

const onSide = ({ x, y, width, height }: Box): Box => ({
  x: x + (width - height) / 2,
  y: y + (height - width) / 2,
  width: height,
  height: width,
});

/** A text and where it is, turned about its own middle. */
interface Spot extends Box {
  angle: number;
}

export function textFrom(
  id: string,
  diagramId: string,
  cell: DrawioCell,
  style: Style,
  spot: Spot,
  more: Partial<TextElement> = {},
): TextElement {
  return {
    ...blank(id, diagramId),
    type: 'text',
    ...wordsOf(cell, style),
    ...labelLook(cell, style),
    ...labelPlace(cell, style),
    ...spot,
    containerId: null,
    ...more,
  } as TextElement;
}

/**
 * A little wider than draw.io wraps words at, if that's what it takes to
 * have them on as many lines: our letters are wider than its Helvetica.
 */
function widthFor(words: Words, there: number, measure: Measure): number {
  const lines = linesThere(words, there);
  const lineCount = (width: number) =>
    Math.round(measure(words, width).height / (words.fontSize * words.lineHeight));
  for (let k = 1; k <= 1.3; k += 0.03) {
    if (lineCount(there * k) <= lines) return there * k;
  }
  return Math.max(there, measure(words, there).word);
}

/** Where draw.io writes a cell's words, and how wide they can get. */
export function spotOf(
  cell: DrawioCell,
  style: Style,
  words: Words,
  measure: Measure,
): Spot & { wrapped: boolean } {
  const box = boxOf(cell);
  // (Up or down its shape's side, it has the shape's height to go in)
  const upright = style.get('horizontal') === '0' ? onSide(box) : box;
  const across = style.get('labelPosition');
  const down = style.get('verticalLabelPosition');
  const aside = across === 'left' ? -1 : across === 'right' ? 1 : 0;
  const over = down === 'top' ? -1 : down === 'bottom' ? 1 : 0;
  const pad = spacing(style);
  const room = {
    x: upright.x + aside * upright.width + pad.left,
    y: upright.y + over * upright.height + pad.top,
    width: Math.max(1, upright.width - pad.left - pad.right),
    height: Math.max(1, upright.height - pad.top - pad.bottom),
  };
  const wrapped = wraps(style) && upright.width > 1;
  const width = wrapped ? widthFor(words, room.width, measure) : measure(words).width;
  const { height } = measure(words, wrapped ? width : undefined);
  const { textAlign, verticalAlign } = labelPlace(cell, style);
  const x =
    textAlign === 'left'
      ? room.x
      : textAlign === 'right'
        ? room.x + room.width - width
        : room.x + (room.width - width) / 2;
  const y =
    verticalAlign === 'top'
      ? room.y
      : verticalAlign === 'bottom'
        ? room.y + room.height - height
        : room.y + (room.height - height) / 2;
  // Turned with its shape, about the middle of that
  const angle = wordsAngle(style);
  const about: XY = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const [dx, dy] = [x + width / 2 - about.x, y + height / 2 - about.y];
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return {
    x: about.x + dx * cos - dy * sin - width / 2,
    y: about.y + dx * sin + dy * cos - height / 2,
    width,
    height,
    angle,
    wrapped,
  };
}

/** A text of its own, for words that aren't in a shape or can't be its label. */
export function freeText(
  id: string,
  diagramId: string,
  cell: DrawioCell,
  style: Style,
  measure: Measure,
): TextElement {
  const { wrapped, ...spot } = spotOf(cell, style, wordsOf(cell, style), measure);
  // (One that wraps keeps its width; any other is as wide as its words)
  return textFrom(id, diagramId, cell, style, spot, wrapped ? { autoResize: false } : {});
}

const sameTurn = (a: number, b: number) => Math.abs(Math.sin((a - b) / 2)) < 0.005;
/** A label this near where draw.io has it is where it has it. */
const NEAR = 14;

/**
 * A cell's words as its shape's label, with what that changes about the
 * shape; null when they'd be somewhere else, or not fit, as one.
 */
export function boundLabel(
  id: string,
  cell: DrawioCell,
  style: Style,
  el: MavisElement,
  measure: Measure,
): { label: TextElement; shape: Partial<MavisElement> } | null {
  const words = wordsOf(cell, style);
  const side = sideOf(style);
  if (side === 'corner') return null;
  const { diagramId } = el;
  if (side) {
    // A picture's name, under it
    const there = spotOf(cell, style, words, measure);
    if (!sameTurn(there.angle, 0)) return null;
    const wide = Math.max(160, el.width);
    const drawn = measure(words, wide);
    const at = labelBeside(el, side, { width: Math.min(wide, drawn.width), height: drawn.height });
    const off = [
      at.x + at.width / 2 - (there.x + there.width / 2),
      side === 'top'
        ? at.y + at.height - (there.y + there.height)
        : side === 'bottom'
          ? at.y - there.y
          : at.y + at.height / 2 - (there.y + there.height / 2),
    ];
    if (Math.abs(off[0]) > NEAR && !(side === 'left' || side === 'right')) return null;
    if (Math.hypot(off[0], off[1]) > NEAR * 2) return null;
    return {
      label: textFrom(id, diagramId, cell, style, { ...at, angle: 0 }, { containerId: el.id }),
      shape: { labelSide: side },
    };
  }
  if (!sameTurn(el.angle, wordsAngle(style))) return null;
  const room = labelRoom({ ...el, stencil: (el as { stencil?: string }).stencil });
  const pad = spacing(style);
  // (An indent draw.io makes room for something with: a label here has none)
  if (pad.left - pad.right > 24 || pad.top - pad.bottom > 24) return null;
  const box = boxOf(cell);
  const there = style.get('horizontal') === '0' ? box.height : box.width;
  const inside = wraps(style) ? Math.max(1, there - pad.left - pad.right) : Infinity;
  const fontSize = fittingSize(words, room, inside, measure);
  if (fontSize === null) return null;
  const { x, y, width, height, angle } = el;
  const at = { x, y, width, height, angle };
  return {
    label: textFrom(id, diagramId, cell, style, at, { containerId: el.id, fontSize }),
    shape: {},
  };
}
