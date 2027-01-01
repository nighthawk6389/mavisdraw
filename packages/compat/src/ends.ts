import type { ConnectorBinding, MavisElement } from '@mavisdraw/types';
import { isDotAnchor, outlineOf, turnAbout, type Polygon } from '@mavisdraw/export/library';

/** Where the ends of another app's arrows are on the shapes they join. */

const outlines = new WeakMap<MavisElement, Polygon[]>();

/** A shape's outline where it is on the page, turned as it is. */
export function outlineAt(el: MavisElement): Polygon[] {
  let polys = outlines.get(el);
  if (!polys) {
    polys = outlineOf(el).map((poly) =>
      poly.map(([x, y]): [number, number] => {
        const p = turnAbout(el, { x, y });
        return [p.x, p.y];
      }),
    );
    outlines.set(el, polys);
  }
  return polys;
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;

/** A point on a shape as something an end is pinned to, whichever way it goes. */
export function heldAt(
  el: MavisElement,
  p: { x: number; y: number },
): Pick<ConnectorBinding, 'anchor' | 'fixed'> {
  if (!(el.width > 0) || !(el.height > 0)) return {};
  const own = turnAbout(el, p, true);
  const share = (n: number) => round(Math.min(1, Math.max(0, n)));
  const anchor: [number, number] = [
    share((own.x - el.x) / el.width),
    share((own.y - el.y) / el.height),
  ];
  return { anchor, ...(isDotAnchor(anchor) ? { fixed: true } : {}) };
}
