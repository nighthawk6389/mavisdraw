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

/** Lines and arrows have no corner to put a link on. */
export const canLink = (el: Pick<MavisElement, 'type'>): boolean =>
  el.type !== 'line' && el.type !== 'arrow';

/** The badge a linked shape has: its size, and its centre from the top right corner. */
export const LINK_BADGE = { size: 20, right: 18, above: 14 } as const;

/** What a frame's name leaves free, at 100%, for the badge at the other end of its edge. */
export const frameLinkRoom = (frame: Pick<MavisElement, 'link'>): number =>
  frame.link ? LINK_BADGE.right + LINK_BADGE.size / 2 + 4 : 0;
