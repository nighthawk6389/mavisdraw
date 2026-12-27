import type { ComponentInfo } from '@mavisdraw/llm';
import { CATALOG } from '@mavisdraw/export/library';

/**
 * A map edited as text has no ids: a component whose name was changed looks
 * like one that's gone and another that's new. Told apart here by what
 * stays the same when only the name changes: what it's connected to, what's
 * inside it, where it's written, and the words the two names share.
 */

/** One level of a map, in the order it's written, by comparable names. */
export interface LevelSide {
  components: ComponentInfo[];
  links: Array<{ from: string; to: string }>;
  /** A component's look: its type, and its pattern if it has one. */
  lookOf: (c: ComponentInfo) => string;
  /** Names of what's inside a system. */
  insideOf: (c: ComponentInfo) => Set<string>;
}

const words = (name: string) =>
  new Set(
    name
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
      .map((w) => (w.length > 3 ? w.replace(/s$/, '') : w)),
  );

/** One name is the other with words added: "Orders" and "Order Service". */
function sameWords(a: string, b: string): boolean {
  const [few, many] = [words(a), words(b)].sort((p, q) => p.size - q.size);
  return few.size > 0 && Array.from(few).every((w) => many.has(w));
}

/** Words in the shape library's catalog that say what something is, not which product it is. */
const COMMON_WORDS = new Set(
  (
    'backend microservice frontend web spa mobile client desktop customer customers person people ' +
    'actor team sql storage bucket broadcast fan-out serverless faas lambda job background consumer ' +
    'cron scheduled sso oidc auth smtp sms push llm agent assistant secrets callback pubsub pub-sub'
  ).split(' '),
);
const PRODUCTS = new Set(
  CATALOG.filter((e) => e.provider === 'generic')
    .flatMap((e) => e.keywords)
    .filter((k) => !COMMON_WORDS.has(k)),
);

/** Two products known by name ("Redis" and "Postgres"): one replaces the other. */
function differentProducts(a: string, b: string): boolean {
  const productsIn = (name: string) =>
    name
      .toLowerCase()
      .split(/[^\p{L}\p{N}-]+/u)
      .filter((w) => PRODUCTS.has(w));
  const [one, other] = [productsIn(a), productsIn(b)];
  // ("mongo" and "mongodb" are the same)
  const same = (p: string, q: string) => p.startsWith(q) || q.startsWith(p);
  return one.length > 0 && other.length > 0 && !one.some((p) => other.some((q) => same(p, q)));
}

/** How much two sets have in common: how many, and the share of all there is. */
function overlap(a: Set<string>, b: Set<string>): { shared: number; share: number } {
  const shared = Array.from(a).filter((x) => b.has(x)).length;
  const all = a.size + b.size - shared;
  return { shared, share: all === 0 ? 0 : shared / all };
}

/**
 * Which of the components `gone` from a level are among the `fresh` ones
 * under a new name. Only pairs with two signs of it, that no other pair
 * matches as well; the rest stay a removal and an addition.
 */
export function findRenames(
  have: LevelSide,
  want: LevelSide,
  key: (name: string) => string,
  /** Pairs known already (gone → fresh). */
  known: Map<ComponentInfo, ComponentInfo> = new Map(),
  /** A name that's in use elsewhere on the map isn't a new name for this one. */
  taken: (c: ComponentInfo) => boolean = () => false,
): Map<ComponentInfo, ComponentInfo> {
  const pairs = new Map(known);
  const haveKeys = new Set(have.components.map((c) => key(c.label)));
  const wantKeys = new Set(want.components.map((c) => key(c.label)));

  // Where each is written: between which of those that stay, and which one there
  const places = (side: LevelSide, stays: Set<string>) => {
    const slots = new Map<string, ComponentInfo[]>();
    let before = '';
    let run: ComponentInfo[] = [];
    const close = (after: string) => {
      if (run.length > 0) slots.set(`${before}\u0000${after}`, run);
      run = [];
      before = after;
    };
    for (const c of side.components) {
      if (stays.has(key(c.label))) close(key(c.label));
      else run.push(c);
    }
    close('');
    return slots;
  };
  const havePlaces = places(have, wantKeys);
  const inPlaceOf = new Map<ComponentInfo, ComponentInfo>();
  for (const [slot, fresh] of places(want, haveKeys)) {
    const gone = havePlaces.get(slot);
    if (gone?.length === fresh.length) gone.forEach((g, i) => inPlaceOf.set(g, fresh[i]));
  }

  for (;;) {
    const done = new Set(pairs.values());
    const gone = have.components.filter((c) => !wantKeys.has(key(c.label)) && !pairs.has(c));
    const fresh = want.components.filter((c) => !haveKeys.has(key(c.label)) && !done.has(c));
    // Connections by the names they have now: a renamed neighbour is the same one
    const nameNow = new Map(Array.from(pairs, ([g, f]) => [key(f.label), key(g.label)]));
    const ends = (side: LevelSide, c: ComponentInfo) => {
      const me = key(c.label);
      const other = (name: string) => nameNow.get(name) ?? name;
      return new Set(
        side.links.flatMap((l) => [
          ...(l.from === me ? [`>${side === want ? other(l.to) : l.to}`] : []),
          ...(l.to === me ? [`<${side === want ? other(l.from) : l.from}`] : []),
        ]),
      );
    };
    const signs = (g: ComponentInfo, f: ComponentInfo): number => {
      if ((g.type === 'portal') !== (f.type === 'portal')) return 0;
      if (taken(g) || taken(f) || differentProducts(g.label, f.label)) return 0;
      const links = overlap(ends(have, g), ends(want, f));
      const inside = overlap(have.insideOf(g), want.insideOf(f));
      return (
        (links.share >= 0.5 ? Math.min(2, links.shared) : 0) +
        (inside.share >= 0.5 ? 2 : 0) +
        (sameWords(g.label, f.label) ? 1 : 0) +
        (inPlaceOf.get(g) === f ? 1 : 0) -
        (have.lookOf(g) === want.lookOf(f) ? 0 : 1)
      );
    };
    const scores = gone.map((g) => fresh.map((f) => signs(g, f)));
    let found = false;
    gone.forEach((g, i) => {
      fresh.forEach((f, j) => {
        const score = scores[i][j];
        if (score < 2) return;
        const rivals = [
          ...scores[i].filter((_, k) => k !== j),
          ...scores.filter((_, k) => k !== i).map((row) => row[j]),
        ];
        if (rivals.some((r) => r >= score)) return;
        pairs.set(g, f);
        found = true;
      });
    });
    if (!found) return pairs;
  }
}
