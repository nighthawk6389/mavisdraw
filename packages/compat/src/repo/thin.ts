import type { MermaidEdge, MermaidSubgraph } from '../mermaid';

/** With more arrows than this, a level says how things are joined without drawing every one. */
const MANY_LINKS = 30;
/** Used by at least this many others on its level: said beside it, not drawn. */
const HUB = 12;
/** …or this many (and a quarter of what's there), on a level with many arrows. */
const HUB_WHERE_MANY = 8;
/** More arrows than this are a tangle however they're laid out… */
const MOST_LINKS = 45;
/** …so what's shared by this many is said too, the most shared first, until there are fewer. */
const SHARED_BY = 5;

export interface ThinLevel {
  /** What so many use that it's said beside it: box → those that use it. */
  hubs: Map<string, string[]>;
  /** Whether links that follow from others were left out. */
  implied: boolean;
}

interface Drawn {
  from: string;
  to: string;
  /** Only libraries it's built with: implied when something else it uses uses them too. */
  implied: boolean;
  edges: MermaidEdge[];
}

/** The levels something is on, outermost first, and itself last. */
function pathOf(
  id: string,
  subgraphs: ReadonlyMap<string, MermaidSubgraph>,
  levelOf: (id: string) => string | null,
): string[] {
  const path = [id];
  for (let up = levelOf(id); up; up = subgraphs.get(up)?.parent ?? null) path.unshift(up);
  return path;
}

/**
 * The arrows worth drawing. Each level of a large repository has a box for
 * nearly every package, joined to most others: drawn, that's a tangle nobody
 * reads. Where there are many, what follows from the rest isn't drawn (A
 * uses B and C, and B uses C: A → B → C), nor every arrow to what nearly all
 * of them use: how many is said beside it. Each component's own level still
 * shows everything it uses.
 */
export function thinLinks(
  edges: MermaidEdge[],
  subgraphs: ReadonlyMap<string, MermaidSubgraph>,
  levelOf: (id: string) => string | null,
): { edges: MermaidEdge[]; levels: Map<string | null, ThinLevel> } {
  // As they'll be drawn: between the boxes that hold both ends, on the level both are on
  const drawnOn = new Map<string | null, Map<string, Drawn>>();
  const paths = new Map<string, string[]>();
  const path = (id: string) => {
    let known = paths.get(id);
    if (!known) paths.set(id, (known = pathOf(id, subgraphs, levelOf)));
    return known;
  };
  for (const edge of edges) {
    const a = path(edge.from);
    const b = path(edge.to);
    let depth = 0;
    while (depth < a.length - 1 && depth < b.length - 1 && a[depth] === b[depth]) depth++;
    if (a[depth] === b[depth]) continue;
    const level = depth === 0 ? null : a[depth - 1];
    let here = drawnOn.get(level);
    if (!here) drawnOn.set(level, (here = new Map()));
    const key = `${a[depth]} ${b[depth]}`;
    const known = here.get(key) ?? { from: a[depth], to: b[depth], implied: true, edges: [] };
    known.edges.push(edge);
    if (edge.label) known.implied = false;
    here.set(key, known);
  }

  const levels = new Map<string | null, ThinLevel>();
  const dropped = new Set<MermaidEdge>();
  for (const [level, here] of drawnOn) {
    const boxes = new Set(Array.from(here.values(), (d) => [d.from, d.to]).flat()).size;
    let left = Array.from(here.values());
    const drop = (gone: Drawn[]) => {
      if (gone.length === 0) return;
      const out = new Set(gone);
      left = left.filter((d) => !out.has(d));
      for (const d of gone) for (const e of d.edges) dropped.add(e);
    };
    const many = left.length > MANY_LINKS;
    const implied = many ? following(left) : [];
    drop(implied);

    const users = new Map<string, Drawn[]>();
    for (const d of left) users.set(d.to, [...(users.get(d.to) ?? []), d]);
    const least =
      left.length > MANY_LINKS ? Math.max(HUB_WHERE_MANY, Math.min(HUB, boxes / 4)) : HUB;
    const hubs = new Map<string, string[]>();
    const say = (to: string, by: Drawn[]) => {
      // (all that use it, those left out above too)
      const all = Array.from(here.values()).filter((d) => d.to === to);
      hubs.set(
        to,
        all.map((d) => d.from),
      );
      drop(by);
    };
    for (const [to, by] of users) if (by.length >= least) say(to, by);

    // (databases and brokers before what leads on to something: that's what
    // the rest is drawn around)
    const leads = new Set(left.map((d) => d.from));
    const shared = Array.from(users)
      .filter(([to, by]) => by.length >= SHARED_BY && !hubs.has(to))
      .sort(([a, x], [b, y]) => +leads.has(a) - +leads.has(b) || y.length - x.length);
    for (const [to, by] of shared) {
      if (left.length <= MOST_LINKS) break;
      say(to, by);
    }
    if (implied.length > 0 || hubs.size > 0)
      levels.set(level, { hubs, implied: implied.length > 0 });
  }
  return { edges: edges.filter((e) => !dropped.has(e)), levels };
}

/** Those that follow from others: there's a longer way there (and none back). */
function following(links: Drawn[]): Drawn[] {
  const next = new Map<string, string[]>();
  for (const { from, to } of links) next.set(from, [...(next.get(from) ?? []), to]);
  // Everything each leads to, however far
  const reach = new Map<string, Set<string>>();
  for (const start of next.keys()) {
    const seen = new Set<string>();
    const stack = [...next.get(start)!];
    while (stack.length > 0) {
      const at = stack.pop()!;
      if (seen.has(at)) continue;
      seen.add(at);
      stack.push(...(next.get(at) ?? []));
    }
    reach.set(start, seen);
  }
  return links.filter(({ from, to, implied }) => {
    if (!implied || reach.get(to)?.has(from)) return false;
    return next
      .get(from)!
      .some((via) => via !== to && !!reach.get(via)?.has(to) && !reach.get(via)!.has(from));
  });
}
