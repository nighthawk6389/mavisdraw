/**
 * The page a draw.io link opens, and the cell it picks there: its page links,
 * and the actions of its custom links (open a page; select, highlight or
 * scroll to a cell). `page` is null for a cell on the link's own page.
 */
export function pageLink(value: string | undefined): { page: string | null; cell?: string } | null {
  if (!value) return null;
  const page = pageIn(value);
  if (page !== undefined) return { page };
  if (!value.startsWith(ACTIONS) || value.length > 10_000) return null;
  try {
    const { actions } = JSON.parse(value.slice(ACTIONS.length)) as { actions?: unknown };
    let opens: string | null = null;
    let cell: string | undefined;
    for (const action of Array.isArray(actions) ? (actions as unknown[]) : []) {
      if (!action || typeof action !== 'object') continue;
      const does = action as Record<string, { cells?: unknown } | string | undefined>;
      opens ??= pageIn(does.open) ?? null;
      for (const key of ['select', 'highlight', 'scroll']) {
        const on = does[key];
        const cells = on && typeof on === 'object' ? on.cells : undefined;
        if (Array.isArray(cells) && typeof cells[0] === 'string') cell ??= cells[0];
      }
    }
    return opens !== null || cell !== undefined
      ? { page: opens, ...(cell === undefined ? {} : { cell }) }
      : null;
  } catch {
    return null;
  }
}
const ACTIONS = 'data:action/json,';

/** The page a link goes to, and nothing more; undefined for any other link. */
export const pageIn = (link: unknown): string | undefined =>
  typeof link === 'string' ? /^data:page\/id,(.+)$/.exec(link)?.[1] : undefined;
