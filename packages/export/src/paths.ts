/** Writing SVG paths for the shapes: absolute M, L, A and Z only (`pathPolygons` reads them). */

export const f = (n: number) => String(Math.round(n * 100) / 100);
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
export const line = (x1: number, y1: number, x2: number, y2: number) =>
  `M ${f(x1)} ${f(y1)} L ${f(x2)} ${f(y2)}`;
export const poly = (pts: Array<[number, number]>, close = false) =>
  pts.map(([x, y], i) => `${i ? 'L' : 'M'} ${f(x)} ${f(y)}`).join(' ') + (close ? ' Z' : '');

export function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  const rr = clamp(r, 0, Math.min(w, h) / 2);
  if (rr === 0)
    return poly(
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
      true,
    );
  return [
    `M ${f(x + rr)} ${f(y)}`,
    `L ${f(x + w - rr)} ${f(y)}`,
    `A ${f(rr)} ${f(rr)} 0 0 1 ${f(x + w)} ${f(y + rr)}`,
    `L ${f(x + w)} ${f(y + h - rr)}`,
    `A ${f(rr)} ${f(rr)} 0 0 1 ${f(x + w - rr)} ${f(y + h)}`,
    `L ${f(x + rr)} ${f(y + h)}`,
    `A ${f(rr)} ${f(rr)} 0 0 1 ${f(x)} ${f(y + h - rr)}`,
    `L ${f(x)} ${f(y + rr)}`,
    `A ${f(rr)} ${f(rr)} 0 0 1 ${f(x + rr)} ${f(y)} Z`,
  ].join(' ');
}

export const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `M ${f(cx - rx)} ${f(cy)} A ${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)} A ${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)} Z`;
export const circle = (cx: number, cy: number, r: number) => ellipse(cx, cy, r, r);
