import type { LinearElement, MavisElement, TableElement } from '@mavisdraw/types';
import { compareFrames, isFrame } from './frames.js';
import { rotate } from './point.js';
import { isTable } from './tableLayout.js';
import { turnedBack } from './turned.js';

/**
 * What holds other shapes: a frame those on it, and a table those in its
 * cells. It's worked out from where things are (nothing is stored), so
 * dropping a shape in one, or drawing a frame round some, is all it takes.
 */
export const isHolder = (el: MavisElement | null | undefined): boolean =>
  isFrame(el) || isTable(el);

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const isLinear = (el: MavisElement): el is LinearElement =>
  el.type === 'line' || el.type === 'arrow' || el.type === 'freedraw';

export function boxOf(el: MavisElement): Box {
  if (isLinear(el) && el.points?.length > 0) {
    const xs = el.points.map((p) => el.x + p[0]);
    const ys = el.points.map((p) => el.y + p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }
  return { x0: el.x, y0: el.y, x1: el.x + el.width, y1: el.y + el.height };
}

export const boxAround = (a: Box, b: Box): Box => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
});

/** The box round an element as it's drawn, on the page of a holder (turned back with it). */
export function boxOn(holder: MavisElement, el: MavisElement): Box {
  if (!holder.angle && !el.angle) return boxOf(el);
  const middle = { x: el.x + el.width / 2, y: el.y + el.height / 2 };
  const spots =
    isLinear(el) && el.points?.length > 0
      ? el.points.map(([x, y]) => ({ x: el.x + x, y: el.y + y }))
      : [0, 1].flatMap((right) =>
          [0, 1].map((down) => {
            const corner = { x: el.x + el.width * right, y: el.y + el.height * down };
            return el.angle ? rotate(corner, middle, el.angle) : corner;
          }),
        );
  return spots
    .map(({ x, y }): Box => {
      const [px, py] = turnedBack(holder, x, y);
      return { x0: px, y0: py, x1: px, y1: py };
    })
    .reduce(boxAround);
}

/**
 * What a frame or a table holds: shapes whose middle is inside and that are
 * smaller than it, groups as a whole, and connectors whose ends are. In a
 * frame, other frames that are wholly inside too; in a table, only what's
 * on top of it. Labels aren't listed: they go with their shape.
 */
export function contentsOf(holder: MavisElement, elements: Iterable<MavisElement>): MavisElement[] {
  const outer = boxOf(holder);
  /** Everything as it is on its page, should it be turned. */
  const on = (el: MavisElement) => boxOn(holder, el);
  const inTable = isTable(holder);
  const connectors: LinearElement[] = [];
  const rest: MavisElement[] = [];
  const groups = new Map<string, Box>();
  // (Drawn later is on top, among those with no place of their own)
  let after = false;
  const level = holder.zIndex ?? Number.NEGATIVE_INFINITY;
  const onTop = (el: MavisElement) => {
    const z = el.zIndex ?? Number.NEGATIVE_INFINITY;
    return z === level ? after : z > level;
  };
  for (const el of elements) {
    if (el.id === holder.id) after = true;
    if (el.isDeleted || el.id === holder.id || el.diagramId !== holder.diagramId) continue;
    if (el.type === 'text' && el.containerId) continue;
    if (inTable && (isFrame(el) || !onTop(el))) continue;
    const group = el.groupIds?.[0];
    if (group && !holder.groupIds?.includes(group)) {
      const all = groups.get(group);
      groups.set(group, all ? boxAround(all, on(el)) : on(el));
    }
    if (el.type === 'arrow' || el.type === 'line') connectors.push(el);
    else rest.push(el);
  }

  const contains = (x: number, y: number) =>
    x >= outer.x0 && x <= outer.x1 && y >= outer.y0 && y <= outer.y1;
  const area = (b: Box) => (b.x1 - b.x0) * (b.y1 - b.y0);
  /** In it by where its middle is, and small enough to be. */
  const holds = (box: Box) =>
    contains((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2) && area(box) < area(outer);

  const inside: MavisElement[] = [];
  const ids = new Set<string>();
  const take = (el: MavisElement) => {
    inside.push(el);
    ids.add(el.id);
  };
  const groupIn = (el: MavisElement) => {
    const all = el.groupIds?.[0] ? groups.get(el.groupIds[0]) : undefined;
    return all && holds(all);
  };
  for (const el of rest) {
    const own = on(el);
    const box = groups.get(el.groupIds?.[0] ?? '') ?? own;
    const whole = contains(own.x0, own.y0) && contains(own.x1, own.y1);
    if (holds(box) && (!isFrame(el) || whole)) take(el);
  }
  for (const el of connectors) {
    const end = (binding: LinearElement['startBinding'], point: [number, number] | undefined) =>
      binding
        ? ids.has(binding.elementId) || (inTable && binding.elementId === holder.id)
        : !!point && contains(...turnedBack(holder, el.x + point[0], el.y + point[1]));
    // (One with both its ends on the table is on it, not in it)
    const own = [el.startBinding, el.endBinding].every((b) => b?.elementId === holder.id);
    if (
      groupIn(el) ||
      (!own && end(el.startBinding, el.points[0]) && end(el.endBinding, el.points.at(-1)))
    ) {
      take(el);
    }
  }
  return inside;
}

/**
 * These elements, and what the frames and tables among them hold: moving,
 * copying or exporting one takes that along. `moving`: a locked one stays,
 * and so does what's in it.
 */
export function withContents(
  elements: Map<string, MavisElement>,
  ids: Iterable<string>,
  { moving = false }: { moving?: boolean } = {},
): string[] {
  const all = new Set(ids);
  for (const id of all) {
    const holder = elements.get(id);
    if (!holder || !isHolder(holder) || holder.isDeleted || (moving && holder.isLocked)) continue;
    // (Added while going through them: a frame in the frame brings its own)
    for (const el of contentsOf(holder, elements.values())) all.add(el.id);
  }
  return Array.from(all);
}

/** These elements without the ones a frame or a table among them brings along anyway. */
export function withoutContents(elements: MavisElement[]): MavisElement[] {
  const holders = elements.filter(isHolder);
  if (holders.length === 0) return elements;
  const inside = new Set(holders.flatMap((h) => contentsOf(h, elements).map((el) => el.id)));
  return elements.filter((el) => !inside.has(el.id));
}

/** Which of these holders each element is directly in (the innermost), by element id. */
function holderOfEach(
  elements: MavisElement[],
  holders: MavisElement[],
  smallerLast: (a: MavisElement, b: MavisElement) => number,
): Map<string, string> {
  const holderOf = new Map<string, string>();
  // The larger first: a smaller one inside then has the last word
  for (const holder of holders.filter((el) => !el.isDeleted).sort(smallerLast)) {
    for (const el of contentsOf(holder, elements)) holderOf.set(el.id, holder.id);
  }
  return holderOf;
}

/** Which frame each element is directly in (the innermost), by element id. */
export const frameOfEach = (elements: MavisElement[]): Map<string, string> =>
  holderOfEach(elements, elements.filter(isFrame), compareFrames);

/** Which table each element is in a cell of (the innermost), by element id. */
export const tableOfEach = (elements: MavisElement[]): Map<string, string> =>
  holderOfEach(
    elements,
    elements.filter((el): el is TableElement => isTable(el)),
    (a, b) => b.width * b.height - a.width * a.height,
  );
