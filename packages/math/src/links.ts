import type { MavisElement } from '@mavisdraw/types';

/**
 * A shape's link: a web page (a runbook, a dashboard, a repository) or
 * another diagram of the project, or a shape on one. Kept on the shape as
 * text: the address, `diagram:<id>` or `diagram:<id>#<shape id>`.
 */
export type ElementLink =
  { kind: 'web'; url: string } | { kind: 'diagram'; id: string; shape?: string };

const DIAGRAM = 'diagram:';
const MAX_LENGTH = 2048;
const WEB = new Set(['http:', 'https:', 'mailto:']);

export const diagramLink = (diagramId: string, shapeId?: string): string =>
  `${DIAGRAM}${diagramId}${shapeId ? `#${shapeId}` : ''}`;

function safeUrl(value: string): string | null {
  if (value.length > MAX_LENGTH) return null;
  try {
    const url = new URL(value);
    return WEB.has(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * What a stored link opens, or null when it's nothing we'd open. A shape's
 * link comes from whoever edited or imported it, so everything that shows
 * one reads it here: a `javascript:` address never becomes an href.
 */
export function parseLink(value: unknown): ElementLink | null {
  if (typeof value !== 'string') return null;
  if (value.startsWith(DIAGRAM)) {
    const [id, ...rest] = value.slice(DIAGRAM.length).split('#');
    const shape = rest.join('#');
    if (!id || id.length > 200 || shape.length > 200) return null;
    return shape ? { kind: 'diagram', id, shape } : { kind: 'diagram', id };
  }
  const url = safeUrl(value.trim());
  return url ? { kind: 'web', url } : null;
}

/** The web address in a stored link, or null (a diagram's, or none). */
export function webLink(value: unknown): string | null {
  const link = parseLink(value);
  return link?.kind === 'web' ? link.url : null;
}

/**
 * The address someone typed or pasted: as it is with its https://, or a bare
 * one (`acme.com/runbook`, `localhost:3000`, `ops@acme.com`) completed.
 * Null when it doesn't read as an address.
 */
export function webAddress(typed: string): string | null {
  const text = typed.trim();
  if (!text || /\s/.test(text)) return null;
  if (/^(https?:\/\/|mailto:)/i.test(text)) return safeUrl(text);
  if (/^[^@/:]+@[^@/:]+\.[a-z]{2,}$/i.test(text)) return safeUrl(`mailto:${text}`);
  const host = /^([a-z0-9-]+(?:\.[a-z0-9-]+)*)(?::\d+)?(?:[/?#].*)?$/i.exec(text)?.[1];
  if (!host) return null;
  if (host.toLowerCase() === 'localhost') return safeUrl(`http://${text}`);
  return /\.[a-z][a-z0-9-]*$/i.test(host) ? safeUrl(`https://${text}`) : null;
}

/** An address as people say it: no https://, no www, no closing slash. */
export function linkName(url: string): string {
  return url
    .replace(/^(https?:\/\/(www\.)?|mailto:)/i, '')
    .replace(/\/$/, '')
    .trim();
}

/** The badge a linked shape has: its size, and its centre from the top right corner. */
export const LINK_BADGE = { size: 20, right: 18, above: 14 } as const;

/**
 * Where the badges of a shape go in a file, which can't list its links as the
 * editor does: from its top right corner leftwards, a badge each, and on
 * above them when its edge is full. Their centres, from that corner.
 */
export function badgeSpots(count: number, width: number): Array<[dx: number, dy: number]> {
  const { size, right, above } = LINK_BADGE;
  const step = size + 2;
  const across = Math.max(1, Math.floor((width - right - size / 2) / step) + 1);
  return Array.from({ length: count }, (_, i) => [
    -right - (i % across) * step,
    -above - Math.floor(i / across) * step,
  ]);
}

/** Between a connector, or its label, and its badge. */
const CONNECTOR_GAP = 6;

/**
 * Where a connector's badge goes: beside its label, or beside the line where
 * a label would be, on the side the line leaves free. `at` is that place, on
 * `route` (in the same coordinates); the answer is a point there and, from
 * it, the badge's centre in the badge's own pixels.
 */
export function connectorBadge(
  route: ReadonlyArray<readonly [number, number]>,
  at: readonly [number, number],
  label: { width: number; height: number } | null,
): { x: number; y: number; dx: number; dy: number } {
  // Which way the line runs there: along the stretch nearest to it
  let [ux, uy] = [1, 0];
  let nearest = Infinity;
  for (let i = 1; i < route.length; i++) {
    const [ax, ay] = route[i - 1];
    const [vx, vy] = [route[i][0] - ax, route[i][1] - ay];
    const length = Math.hypot(vx, vy);
    if (length === 0) continue;
    const t = Math.min(1, Math.max(0, ((at[0] - ax) * vx + (at[1] - ay) * vy) / (length * length)));
    const away = Math.hypot(at[0] - ax - t * vx, at[1] - ay - t * vy);
    if (away >= nearest - 1e-6) continue;
    nearest = away;
    [ux, uy] = [vx / length, vy / length];
  }
  const out = LINK_BADGE.size / 2 + CONNECTOR_GAP;
  const across = Math.abs(ux) >= Math.abs(uy);
  if (!label) {
    // Above a line across, right of one going down
    const flip = across ? ux < 0 : uy < 0;
    return { x: at[0], y: at[1], dx: (flip ? -uy : uy) * out, dy: (flip ? ux : -ux) * out };
  }
  const slope = Math.abs(ux * uy) < 1e-6 ? 0 : Math.sign(ux * uy);
  return across
    ? {
        x: at[0] + (slope < 0 ? -1 : 1) * (label.width / 2),
        y: at[1] - label.height / 2,
        dx: 0,
        dy: -out,
      }
    : {
        x: at[0] + label.width / 2,
        y: at[1] + slope * -(label.height / 2),
        dx: out,
        dy: 0,
      };
}

/** What a frame's name leaves free, at 100%, for the badge at the other end of its edge. */
export const frameLinkRoom = (frame: Pick<MavisElement, 'link'>): number =>
  frame.link ? LINK_BADGE.right + LINK_BADGE.size / 2 + 4 : 0;
