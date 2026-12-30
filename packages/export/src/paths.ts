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

/**
 * A shape of straight sides with its corners rounded `r`: less where its
 * sides are short, and at a sharp corner, whose point stays (within `TIP`)
 * where arrows expect it.
 */
export function roundPoly(corners: Array<[number, number]>, r: number): string {
  const TIP = 2.5;
  const n = corners.length;
  const parts = corners.map(([x, y], i) => {
    const [ax, ay] = corners[(i + n - 1) % n];
    const [bx, by] = corners[(i + 1) % n];
    const a = Math.hypot(ax - x, ay - y);
    const b = Math.hypot(bx - x, by - y);
    const go = i ? 'L' : 'M';
    if (!(a > 0) || !(b > 0)) return `${go} ${f(x)} ${f(y)}`;
    const [ux, uy, vx, vy] = [(ax - x) / a, (ay - y) / a, (bx - x) / b, (by - y) / b];
    // Half the angle between its sides
    const half = Math.acos(clamp(ux * vx + uy * vy, -1, 1)) / 2;
    const [sin, tan] = [Math.sin(half), Math.tan(half)];
    const rr = Math.min(r, Math.min(a, b) * 0.45 * tan, sin < 0.999 ? TIP / (1 / sin - 1) : 0);
    if (!(rr > 0.2)) return `${go} ${f(x)} ${f(y)}`;
    const back = rr / tan;
    const sweep = ux * vy - uy * vx < 0 ? 1 : 0;
    return (
      `${go} ${f(x + ux * back)} ${f(y + uy * back)} ` +
      `A ${f(rr)} ${f(rr)} 0 0 ${sweep} ${f(x + vx * back)} ${f(y + vy * back)}`
    );
  });
  return `${parts.join(' ')} Z`;
}

/** A path (M, L, A and Z) drawn on a 24 by 24 grid, put at (x, y) `size` large. */
export function placed(d: string, x: number, y: number, size: number): string {
  const k = size / 24;
  const t = d.trim().split(/\s+/);
  const out: string[] = [];
  for (let i = 0; i < t.length;) {
    const cmd = t[i++];
    out.push(cmd);
    if (cmd === 'A') {
      out.push(f(Number(t[i++]) * k), f(Number(t[i++]) * k), t[i++], t[i++], t[i++]);
    }
    if (cmd !== 'Z') out.push(f(x + Number(t[i++]) * k), f(y + Number(t[i++]) * k));
  }
  return out.join(' ');
}

export const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `M ${f(cx - rx)} ${f(cy)} A ${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)} A ${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)} Z`;
export const circle = (cx: number, cy: number, r: number) => ellipse(cx, cy, r, r);

/** A square behind a glyph or an icon. */
export interface Tile {
  x: number;
  y: number;
  size: number;
}

/**
 * The tile a glyph sits on, at a box's left, `cy` down it: a square with
 * soft corners, and how much of the box's left it takes.
 */
export function tileBox(w: number, h: number, cy = h / 2): Tile & { inset: number } {
  const size = clamp(Math.min(h * 0.5, w * 0.24), 16, 40);
  const x = clamp((h - size) / 2, 6, 14);
  return { x, y: cy - size / 2, size, inset: x + size + 2 };
}
