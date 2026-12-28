import type { MavisElement, Point } from '@mavisdraw/types';
import { rotate } from './point.js';

/**
 * Where parts of a turned shape are. A shape is turned about its middle, so
 * its page (rows and columns, a cell's words) is the canvas turned back
 * about there. Upright, the two are the same.
 */

type Turned = Pick<MavisElement, 'x' | 'y' | 'width' | 'height'> & { angle?: number };

interface Placed {
  x: number;
  y: number;
  width: number;
  height: number;
}

const middleOf = (el: Placed): Point => ({ x: el.x + el.width / 2, y: el.y + el.height / 2 });

/** A spot on the canvas as it is on the page of a turned shape: turned back about its middle. */
export function turnedBack(el: Turned, x: number, y: number): [number, number] {
  if (!el.angle) return [x, y];
  const at = rotate({ x, y }, middleOf(el), -el.angle);
  return [at.x, at.y];
}

/** A spot on the canvas, from the corner of a shape's page. */
export function fromCorner(el: Turned, { x, y }: Point): Point {
  const [px, py] = turnedBack(el, x, y);
  return { x: px - el.x, y: py - el.y };
}

/** Where a spot of a shape's page (from its corner) is on the canvas. */
export function onCanvas(el: Turned, { x, y }: Point): Point {
  const at = { x: el.x + x, y: el.y + y };
  return el.angle ? rotate(at, middleOf(el), el.angle) : at;
}

/**
 * A box of a shape's page (from its corner) as a shape of its own on the
 * canvas: turned as much as that one, about its own middle, it's just there.
 */
export function placedOn(el: Turned, { x, y, width, height }: Placed): Placed {
  const middle = onCanvas(el, { x: x + width / 2, y: y + height / 2 });
  return { x: middle.x - width / 2, y: middle.y - height / 2, width, height };
}

/**
 * Where a turned shape goes when it's another size, so that one spot on it
 * (0–1 across; its top left corner) stays where it is on the canvas.
 */
export function heldAt(
  el: Turned,
  { width, height }: { width: number; height: number },
  [across, down]: readonly [number, number] = [0, 0],
): Point {
  const spot = onCanvas(el, { x: el.width * across, y: el.height * down });
  // From that spot to the new middle, on the page and then as it's turned
  const to = { x: width * (0.5 - across), y: height * (0.5 - down) };
  const turned = rotate(to, { x: 0, y: 0 }, el.angle ?? 0);
  return { x: spot.x + turned.x - width / 2, y: spot.y + turned.y - height / 2 };
}
