import type { FrameElement, MavisElement, RectangleElement } from '@mavisdraw/types';
import { nameChange, nameRead, trimmed, type Named } from '@mavisdraw/math';
import { cellLabel, labelLook, says } from './labels';
import { blank, boxOf } from './shapes';
import { colourOf, coloursOf, INK, numberOf, paint, PAPER, type Style } from './style';
import type { DrawioCell } from './types';

/** draw.io's containers: swimlanes, and boxes set to hold others. */

/** A swimlane, or anything set to hold others (not a list, as a class's fields are). */
export function isContainer(cell: DrawioCell, style: Style): boolean {
  if (!cell.vertex || style.has('childLayout')) return false;
  const shape = style.get('shape') ?? '';
  if (shape === 'swimlane') return true;
  // (A round one, or a lifeline, has things on it but isn't a box round them)
  const boxed = !shape || shape === 'rect' || /\.group\w*$|groupCenter/.test(shape);
  return boxed && style.get('container') === '1';
}

/** A nested system or a frame called what its cell says, in its formats and its colour. */
export function calledAs<T extends Named>(el: T, cell: DrawioCell, style: Style): T {
  const label = trimmed(cellLabel(cell, style));
  if (!label.text) return el;
  const named = { ...el, ...nameRead(el, label) };
  const said = style.get('fontColor') ?? 'default';
  if (said === 'default') return named;
  return { ...named, ...nameChange(named, { strokeColor: labelLook(cell, style).strokeColor }) };
}

/** How much of a swimlane is its header, along its top (or down its left). */
const headerOf = (cell: DrawioCell, style: Style) => {
  if (style.get('shape') !== 'swimlane') return null;
  const size = Math.max(0, numberOf(style, 'startSize', 40));
  const { width, height } = boxOf(cell);
  const aside = style.get('horizontal') === '0';
  return size > 0 ? { size: Math.min(size, aside ? width : height), aside } : null;
};

/**
 * A container as a frame. A plain header becomes the frame's name, above it
 * as ours are; one with a colour, or down the side, stays: a box with the
 * name in it, at the frame's edge. With no header it's left without a name:
 * its words are in it, among what it holds.
 */
export function frameFor(
  el: MavisElement,
  cell: DrawioCell,
  style: Style,
  id: string,
): { frame: FrameElement; header: RectangleElement | null } {
  const { roundness: _roundness, ...rest } = el as RectangleElement;
  const swimlane = style.get('shape') === 'swimlane';
  const behind = colourOf(style.get('swimlaneFillColor'), PAPER);
  const body = swimlane
    ? {
        backgroundColor: behind ?? 'transparent',
        fillStyle: behind ? ('solid' as const) : ('none' as const),
      }
    : {};
  const frame: FrameElement = { ...rest, ...body, type: 'frame', name: '' };
  const header = headerOf(cell, style);
  const { fill } = coloursOf(style);
  const plain = !fill || fill === PAPER;
  if (!header) {
    // (One of ours has its name above it, as it's drawn there too)
    const above = style.get('verticalLabelPosition') === 'top';
    return { frame: above ? calledAs(frame, cell, style) : frame, header: null };
  }
  if (plain && !header.aside && says(cell)) {
    const down = header.size;
    const below = { y: frame.y + down, height: Math.max(1, frame.height - down) };
    return { frame: calledAs({ ...frame, ...below }, cell, style), header: null };
  }
  const { size, aside } = header;
  return { frame, header: strip(id, el, style, aside, size) };
}

/** The header of a swimlane, as a box of its own; one down the side reads upwards. */
export function strip(
  id: string,
  el: MavisElement,
  style: Style,
  aside: boolean,
  size: number,
): RectangleElement {
  const { x, y, width, height } = el;
  const at = aside
    ? {
        x: x + (size - height) / 2,
        y: y + (height - size) / 2,
        width: height,
        height: size,
        angle: -Math.PI / 2,
      }
    : { x, y, width, height: size };
  return {
    ...blank(id, el.diagramId),
    ...paint(style),
    strokeColor: coloursOf(style).stroke ?? INK,
    opacity: el.opacity,
    renderMode: el.renderMode,
    roughness: el.roughness,
    ...at,
    type: 'rectangle',
    roundness: 0,
  };
}

export { headerOf };
