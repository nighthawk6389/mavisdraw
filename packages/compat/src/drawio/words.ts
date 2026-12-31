import type { MavisElement, TextElement } from '@mavisdraw/types';
import { iconRoom, labelBeside, labelInsets, labelRoom } from '@mavisdraw/export/library';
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
  // (No word is broken)
  const least = Math.max(there, Math.min(there * 1.5, measure(words, there).word));
  for (let k = 1; k <= 1.3; k += 0.03) {
    if (lineCount(least * k) <= lines) return least * k;
  }
  return least;
}

/** How far a cell's words were dragged from where they'd be. */
const shiftOf = (cell: DrawioCell): XY => cell.geometry?.offset ?? { x: 0, y: 0 };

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
  const off = shiftOf(cell);
  const room = {
    x: upright.x + aside * upright.width + pad.left + off.x,
    y: upright.y + over * upright.height + pad.top + off.y,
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
  const words = wordsOf(cell, style);
  const { wrapped, ...spot } = spotOf(cell, style, words, measure);
  // (One that wraps keeps its width; any other is as wide as its words)
  if (wrapped) return textFrom(id, diagramId, cell, style, spot, { autoResize: false });
  // One that would hang well over both ends of the box draw.io has it in is a little smaller
  const { width } = boxOf(cell);
  const over = spot.width - width;
  if (width > 1 && over > HANGS * 2 && labelPlace(cell, style).textAlign === 'center') {
    const fontSize = Math.floor((words.fontSize * width) / spot.width);
    if (fontSize >= words.fontSize * 0.85) {
      const { wrapped: _wrapped, ...fits } = spotOf(cell, style, { ...words, fontSize }, measure);
      return textFrom(id, diagramId, cell, style, fits, { fontSize });
    }
  }
  return textFrom(id, diagramId, cell, style, spot);
}
/** How far words can stick out of either end of their box before they get smaller. */
const HANGS = 5;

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
  isOurs = false,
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
  const off = shiftOf(cell);
  if (Math.hypot(off.x, off.y) > NEAR) return null;
  const { stencil } = el as { stencil?: string };
  const whole = labelRoom({ ...el, stencil });
  const pad = spacing(style);
  // (An indent draw.io makes room for something with: a label here has only what a pattern's sign needs)
  const own = labelInsets(el.type, el.width, el.height, stencil);
  // (The icon it has beside its words, too)
  const beside = pad.left > pad.right ? iconRoom({ ...el, stencil }) : 0;
  const [left, top] = [Math.max(0, own.left) + beside, Math.max(0, own.top)];
  const indents = [pad.left - pad.right - left + own.right, pad.top - pad.bottom - top + own.bottom]; // prettier-ignore
  if (indents.some((indent) => indent > 24)) return null;
  const room = { ...whole, width: whole.width - beside };
  const box = boxOf(cell);
  const there = style.get('horizontal') === '0' ? box.height : box.width;
  const inside = wraps(style) ? Math.max(1, there - pad.left - pad.right) : Infinity;
  // (Words from here fit at the size they are)
  let fontSize = isOurs ? words.fontSize : fittingSize(words, room, inside, measure);
  let runs = words.runs;
  // Names from code are wider than the words round them: they're words too, where that's too wide
  if ((fontSize ?? 0) < words.fontSize && runs?.some((run) => run.code)) {
    const plain = { ...words, runs: runs.map(({ code: _code, ...run }) => run) };
    const larger = fittingSize(plain, room, inside, measure);
    if (larger !== null && larger > (fontSize ?? 0) + 1) [fontSize, runs] = [larger, plain.runs];
  }
  if (fontSize === null) return null;
  const { x, y, width, height, angle } = el;
  const at = { x, y, width, height, angle };
  return {
    label: textFrom(id, diagramId, cell, style, at, { containerId: el.id, fontSize, runs }),
    shape: {},
  };
}
