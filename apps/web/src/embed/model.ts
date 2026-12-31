/**
 * The embed viewer's logic, kept free of the DOM so it's easy to test:
 * where a diagram sits in the nested map, and the pan/zoom math.
 */

export interface EmbedDiagram {
  id: string;
  title: string;
  parentDiagramId: string | null;
}

export interface EmbedOptions {
  /** A published embed inside someone's page, or a view-only share link filling its own. */
  source: 'embed' | 'share';
  token: string;
  /** Diagram to start on (default: the top-level map). */
  diagramId: string | null;
  theme: 'light' | 'dark' | 'auto';
  /** Clean, as the editor shows a map unless someone chose hand-drawn (`&style=sketchy`) */
  style: 'clean' | 'sketchy';
  /** Ink on paper, or cards on a board (`&look=board`) */
  look: 'paper' | 'board';
}

/**
 * `?t=<token>&d=<diagram>&theme=dark&style=sketchy&look=board` → options, or null without a token.
 * A share link's own page opens the viewer with `?share=<token>`.
 */
export function parseEmbedUrl(search: string): EmbedOptions | null {
  const params = new URLSearchParams(search);
  const source = params.has('share') ? 'share' : 'embed';
  const token = params.get(source === 'share' ? 'share' : 't');
  if (!token || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const theme = params.get('theme');
  return {
    source,
    token,
    diagramId: params.get('d'),
    theme: theme === 'light' || theme === 'dark' ? theme : 'auto',
    style: params.get('style') === 'sketchy' ? 'sketchy' : 'clean',
    look: params.get('look') === 'board' ? 'board' : 'paper',
  };
}

/** Diagram ids from the top-level map down to `id` (just the root if unknown). */
export function ancestry(diagrams: EmbedDiagram[], id: string, rootId: string): string[] {
  const byId = new Map(diagrams.map((d) => [d.id, d]));
  if (!byId.has(id)) return [rootId];
  const path: string[] = [];
  const seen = new Set<string>();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current.id);
    current = current.parentDiagramId ? byId.get(current.parentDiagramId) : undefined;
  }
  return path[0] === rootId ? path : [rootId, ...path];
}

export interface View {
  x: number;
  y: number;
  scale: number;
}

/** (As far as the editor goes: a wide map fits a phone at under 10%) */
export const MIN_SCALE = 0.02;
export const MAX_SCALE = 4;

const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

/** Center content of size w×h in a viewport, as large as fits (never above 1.5×). */
export function fitView(w: number, h: number, viewW: number, viewH: number, margin = 16): View {
  if (w <= 0 || h <= 0) return { x: 0, y: 0, scale: 1 };
  const scale = clampScale(Math.min((viewW - margin * 2) / w, (viewH - margin * 2) / h, 1.5));
  return { x: (viewW - w * scale) / 2, y: (viewH - h * scale) / 2, scale };
}

/** With this part of the content in the middle: at least at 100%, unless it wouldn't fit. */
export function viewOf(
  part: { x: number; y: number; w: number; h: number },
  current: number,
  viewW: number,
  viewH: number,
  margin = 40,
): View {
  const fits = Math.min(
    (viewW - margin * 2) / Math.max(part.w, 1),
    (viewH - margin * 2) / Math.max(part.h, 1),
  );
  const scale = clampScale(Math.min(Math.max(current, 1), fits));
  return {
    scale,
    x: viewW / 2 - (part.x + part.w / 2) * scale,
    y: viewH / 2 - (part.y + part.h / 2) * scale,
  };
}

/** Zoom by `factor`, keeping the point under the cursor where it is. */
export function zoomAt(view: View, factor: number, px: number, py: number): View {
  const scale = clampScale(view.scale * factor);
  const k = scale / view.scale;
  return { scale, x: px - (px - view.x) * k, y: py - (py - view.y) * k };
}
