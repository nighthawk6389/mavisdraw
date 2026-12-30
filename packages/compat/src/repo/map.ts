import type { MermaidGraph, MermaidNode, MermaidSubgraph, MermaidEdge } from '../mermaid';
import type { LinkHow, RepoComponent, RepoLink, RepoModel, RepoResource } from './analyze';
import type { RepoApi } from './describe';
import { arrangeLevels, SHARED_GROUP } from './levels.js';
import { isServiceSource } from './sources.js';
import { isShareable, repoShortName } from './stitch.js';
import { thinLinks } from './thin.js';
import { mayRemain } from './unread.js';

/** Subgraph id used for a component (stable, so drift can find it again). */
export const componentKey = (id: string) => `c_${id.replace(/[^A-Za-z0-9]/g, '_') || 'root'}`;
/** Node id used for a resource (a datastore, queue or service the code uses). */
export const resourceKey = (id: string) => `r_${id.replace(/[^A-Za-z0-9]/g, '_')}`;

export { SHARED_GROUP };

/** On its own level, a component shows this many of those that use it, and of what it uses. */
const MAX_NEIGHBOURS = 12;
/** …and how many of the rest it names. */
const NAMED_OF_THE_REST = 6;
/** The most letters on a line of a note. */
const NOTE_WIDTH = 52;
/** How long a line of names gets in the note beside what many use. */
const NAMES_WIDTH = 34;

export interface RepoGraph {
  graph: MermaidGraph;
  /** Subgraph id → component it stands for (to link portals to code). */
  components: Map<string, RepoComponent>;
  /**
   * Node or subgraph id → the thing it shows ("c:apps/api", "r:postgres/orders").
   * Shapes showing the same thing on different levels are one component of the
   * architecture model, not look-alikes.
   */
  parts: Map<string, string>;
  /** Node id → the resource it draws (to give it its shape and icon). */
  resources: Map<string, RepoResource>;
  /** Nodes that are notes (free text beside what they're about), not shapes. */
  notes: Set<string>;
  /** The node that is the component itself, on each component's own level. */
  selves: Set<string>;
  /** Nodes for what a component offers (its API), on its own level. */
  offers: Set<string>;
  /** Nodes for what's drawn elsewhere too, on another's level: who it works with. */
  neighbours: Set<string>;
}

/** What a shape stands for, the same on every level it's drawn on. */
export const componentPart = (id: string) => `c:${id}`;
export const resourcePart = (id: string) => `r:${id}`;

const resourceShape = (r: RepoResource): MermaidNode['shape'] =>
  r.kind === 'external' ? 'stadium' : 'cylinder';

/** What a resource is called on the map: "orders (PostgreSQL database)". */
export function resourceLabel(r: RepoResource): string {
  return r.technology && r.detail ? `${r.name} (${r.technology} ${r.detail})` : r.name;
}

const LABEL: Record<LinkHow, string> = {
  'reads-writes': 'reads/writes',
  caches: 'caches',
  publishes: 'publishes',
  consumes: 'consumed by',
  uses: 'uses',
  calls: 'calls',
};

/**
 * How an arrow between a component and a resource it uses reads: its label,
 * and whether it runs from the resource (messages flow to a consumer).
 */
export function linkDrawing(
  c: RepoComponent,
  r: RepoResource,
): { label: string; fromResource: boolean; dotted: boolean } {
  const how = linksOf(c, new Map([[r.id, r]])).find((l) => l.to === r.id)?.how ?? 'uses';
  return { label: LABEL[how], fromResource: how === 'consumes', dotted: r.kind === 'external' };
}

/**
 * What an arrow from one component to another it depends on says: "calls"
 * over the network, and nothing when it's built with it (an arrow says that).
 */
export function dependencyLabel(from: RepoComponent, to: RepoComponent): string | null {
  return from.links?.some((l) => l.how === 'calls' && l.to === to.id) ? 'calls' : null;
}

/** A component's links; for models made before links existed, from what it uses. */
function linksOf(c: RepoComponent, resources: Map<string, RepoResource>): RepoLink[] {
  if (c.links) return c.links;
  return c.uses.flatMap((id) => {
    const r = resources.get(id);
    if (!r) return [];
    const how: LinkHow =
      r.kind === 'datastore'
        ? 'reads-writes'
        : r.kind === 'cache'
          ? 'caches'
          : r.kind === 'queue'
            ? 'publishes'
            : 'calls';
    return [{ to: id, how, evidence: [] }];
  });
}

/** An interface as its node says it: what it is, then how much, and the first of them. */
export function apiLabel(api: RepoApi): string {
  const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
  // The first few, and "…" when there are more than that (or than were kept)
  const cut = api.count > api.operations.length;
  const firsts = (items: string[], n: number) =>
    items.slice(0, n).join(', ') + (items.length > n || cut ? ', …' : '');
  switch (api.kind) {
    case 'http': {
      // Endpoints grouped by where they start: "/orders, /payments"
      const groups = Array.from(
        new Set(api.operations.map((op) => `/${op.split(' ')[1]?.split('/')[1] ?? ''}`)),
      );
      return `${api.name}\n${many(api.count, 'endpoint', 'endpoints')}: ${firsts(groups, 4)}`;
    }
    case 'grpc':
      return `gRPC ${api.name}\n${many(api.count, 'call', 'calls')}: ${firsts(api.operations, 3)}`;
    case 'graphql':
      return `${api.name}\n${many(api.count, 'operation', 'operations')}: ${firsts(
        api.operations.map((op) => op.split(' ')[1] ?? op),
        3,
      )}`;
  }
}

/** A note's words over as many lines as they need: a note is as wide as its longest. */
function inLines(text: string): string {
  const lines = [''];
  // (not at or inside brackets: "db (1 file)" stays together)
  for (const word of text.split(/ (?!\(|[^()]*\))/)) {
    const line = lines[lines.length - 1];
    if (line && line.length + 1 + word.length > NOTE_WIDTH) lines.push(word);
    else lines[lines.length - 1] = line ? `${line} ${word}` : word;
  }
  return lines.join('\n');
}

/** What a component is, at the top of its level: description, framework, folder, code. */
function aboutNote(c: RepoComponent): string | null {
  const built = [c.framework, c.path && c.path !== '.' ? c.path : null].filter(Boolean).join(' · ');
  const code =
    c.modules.length > 0
      ? `Code: ${c.modules
          .slice(0, 5)
          .map((m) => `${m.name} (${m.files} ${m.files === 1 ? 'file' : 'files'})`)
          .join(', ')}${c.modules.length > 5 ? ', …' : ''}`
      : null;
  // What runs it, when that isn't just itself: several of it, or by other names
  const runs = (c.runs ?? []).filter((name) => name.toLowerCase() !== c.name.toLowerCase());
  const as =
    runs.length > 0
      ? `Runs as: ${runs.slice(0, 5).join(', ')}${runs.length > 5 ? `, … (${runs.length})` : ''}`
      : null;
  const lines = [c.description, built, as, code].filter((l): l is string => !!l);
  return lines.length > 0 ? lines.map(inLines).join('\n') : null;
}

const MAX_TABLES_SHOWN = 12;

/** "Used by 9 others here:" and a line of their names. */
function usersNote(names: string[]): string {
  const said: string[] = [];
  for (const name of names) {
    if (said.length > 0 && [...said, name].join(', ').length > NAMES_WIDTH) break;
    said.push(name);
  }
  const more = said.length < names.length ? ', …' : '';
  return `Used by ${names.length} others here:\n${said.join(', ')}${more}`;
}

/**
 * The repo as a nested map: apps (and the shared-packages group) at the top
 * with the datastores and services they use; a large repository nested by its
 * own folders (`arrangeLevels`), with only the arrows that say something
 * (`thinLinks`). Each component is a level of
 * its own showing it in context: what it offers (HTTP endpoints, gRPC
 * services, GraphQL), who uses it, what it uses (the same databases, topics
 * and services as above, by name), its tables, and a note on what it is and
 * where its code is. A shape for something drawn on several levels stands
 * for the same component everywhere (`parts`).
 */
export function repoToGraph(model: RepoModel): RepoGraph {
  const nodes = new Map<string, MermaidNode>();
  const subgraphs = new Map<string, MermaidSubgraph>();
  const edges: MermaidEdge[] = [];
  const components = new Map<string, RepoComponent>();
  const parts = new Map<string, string>();
  const resources = new Map<string, RepoResource>();
  const notes = new Set<string>();
  const selves = new Set<string>();
  const neighbours = new Set<string>();
  const offers = new Set<string>();

  const arranged = arrangeLevels(model.components);
  for (const { id, title, parent } of arranged.groups)
    subgraphs.set(id, { id, title, parent, direction: 'LR' });

  const resourceById = new Map(model.resources.map((r) => [r.id, r]));
  const componentById = new Map(model.components.map((c) => [c.id, c]));
  const edge = (from: string, to: string, label: string | null, extra: Partial<MermaidEdge> = {}) =>
    edges.push({
      from,
      to,
      label,
      style: 'solid',
      arrowStart: false,
      arrowEnd: true,
      ...extra,
    });

  // ── The top level: components (as levels of their own) and resources
  for (const c of model.components) {
    const key = componentKey(c.id);
    components.set(key, c);
    parts.set(key, componentPart(c.id));
    subgraphs.set(key, {
      id: key,
      title: c.name,
      parent: arranged.parentOf.get(c.id) ?? null,
      direction: 'LR',
    });
  }
  // (in a large one, on the level that holds everything that uses it)
  const levelsAbove = (component: string) => {
    const path: string[] = [];
    let up = arranged.parentOf.get(component) ?? null;
    for (; up; up = subgraphs.get(up)?.parent ?? null) path.unshift(up);
    return path;
  };
  const homeOf = (r: RepoResource): string | null => {
    if (!arranged.nested) return null;
    const users = model.components.filter((c) =>
      linksOf(c, resourceById).some((l) => l.to === r.id),
    );
    const [first = [], ...rest] = users.map((c) => levelsAbove(c.id));
    let depth = 0;
    while (depth < first.length && rest.every((path) => path[depth] === first[depth])) depth++;
    return first[depth - 1] ?? null;
  };
  const inUse = new Set(
    model.components.flatMap((c) => [...c.uses, ...(c.links ?? []).map((l) => l.to)]),
  );
  for (const r of model.resources) {
    // (in a large one, what nothing's seen to use would only be in the way)
    if (arranged.nested && !inUse.has(r.id)) continue;
    const id = resourceKey(r.id);
    const subgraph = homeOf(r);
    nodes.set(id, { id, label: resourceLabel(r), shape: resourceShape(r), subgraph });
    parts.set(id, resourcePart(r.id));
    resources.set(id, r);
  }
  for (const c of model.components) {
    const mine = linksOf(c, resourceById);
    const calls = new Set(mine.filter((l) => l.how === 'calls').map((l) => l.to));
    for (const dep of c.dependsOn) {
      if (!componentById.has(dep)) continue;
      edge(componentKey(c.id), componentKey(dep), calls.has(dep) ? 'calls' : null);
    }
    for (const l of mine) {
      const r = resourceById.get(l.to);
      if (!r) continue;
      // Messages flow from the topic to whoever consumes it
      const consumed = l.how === 'consumes';
      edge(
        consumed ? resourceKey(r.id) : componentKey(c.id),
        consumed ? componentKey(c.id) : resourceKey(r.id),
        LABEL[l.how],
        { style: r.kind === 'external' ? 'dotted' : 'solid', arrowEnd: l.how !== 'uses' },
      );
    }
  }

  // Only those worth drawing, where there are many; what's left out is said
  const thinned = thinLinks(
    edges,
    subgraphs,
    (id) => subgraphs.get(id)?.parent ?? nodes.get(id)?.subgraph ?? null,
  );
  edges.splice(0, edges.length, ...thinned.edges);
  const titleOf = (id: string) =>
    (subgraphs.get(id)?.title ?? nodes.get(id)?.label ?? id).split('\n')[0];
  for (const [level, { hubs, implied }] of thinned.levels) {
    const at = level ?? 'top';
    const note = (id: string, label: string) => {
      nodes.set(id, { id, label, shape: 'rect', subgraph: level });
      notes.add(id);
    };
    for (const [hub, users] of hubs) {
      const id = `${at}__hub_${hub}`;
      note(id, usersNote(users.map(titleOf)));
      edge(id, hub, null, { layoutOnly: true });
    }
    if (implied)
      note(
        `${at}__links`,
        'Links that follow from others aren’t drawn.\nOpen a part to see everything it uses.',
      );
  }

  // ── Each component's own level: it, in context
  const usedBy = new Map<string, RepoComponent[]>();
  for (const c of model.components) {
    for (const dep of c.dependsOn) usedBy.set(dep, [...(usedBy.get(dep) ?? []), c]);
  }
  for (const c of model.components) {
    const key = componentKey(c.id);
    const at = (id: string) => `${key}__${id}`;
    const self = at('self');
    nodes.set(self, { id: self, label: c.name, shape: 'round', subgraph: key });
    parts.set(self, componentPart(c.id));
    selves.add(self);

    const about = aboutNote(c);
    if (about) {
      nodes.set(at('about'), { id: at('about'), label: about, shape: 'rect', subgraph: key });
      notes.add(at('about'));
      edge(at('about'), self, null, { layoutOnly: true });
    }
    // What it offers
    for (const [i, api] of (c.apis ?? []).entries()) {
      const id = at(`api_${i}`);
      nodes.set(id, { id, label: apiLabel(api), shape: 'stadium', subgraph: key });
      offers.add(id);
      edge(id, self, null);
    }
    // Other components: who uses it, and what it uses
    const standIn = (other: RepoComponent) => {
      const id = at(`c_${other.id.replace(/[^A-Za-z0-9]/g, '_') || 'root'}`);
      if (!nodes.has(id)) {
        nodes.set(id, { id, label: other.name, shape: 'round', subgraph: key });
        parts.set(id, componentPart(other.id));
        neighbours.add(id);
      }
      return id;
    };
    /** Those it's worth showing one by one, and a box for the rest when there are many. */
    const some = (others: RepoComponent[], calling: (o: RepoComponent) => boolean, id: string) => {
      if (others.length <= MAX_NEIGHBOURS) return others;
      // (what it talks to and what runs first, as they're listed otherwise)
      const rank = (o: RepoComponent) => (calling(o) ? 0 : o.kind === 'app' ? 1 : 2);
      const ranked = [...others].sort((a, b) => rank(a) - rank(b));
      const rest = ranked.slice(MAX_NEIGHBOURS - 1);
      const named = rest.slice(0, NAMED_OF_THE_REST).map((o) => o.name);
      const more = rest.length > named.length ? ', …' : '';
      const label = `${rest.length} more\n${named.join(', ')}${more}`;
      nodes.set(at(id), { id: at(id), label, shape: 'rect', subgraph: key });
      neighbours.add(at(id));
      if (id === 'users') edge(at(id), self, null);
      else edge(self, at(id), null);
      return ranked.slice(0, MAX_NEIGHBOURS - 1);
    };
    const callsMe = (o: RepoComponent) =>
      linksOf(o, resourceById).some((l) => l.how === 'calls' && l.to === c.id);
    for (const user of some(usedBy.get(c.id) ?? [], callsMe, 'users'))
      edge(standIn(user), self, callsMe(user) ? 'calls' : null);
    const mine = linksOf(c, resourceById);
    const calls = new Set(mine.filter((l) => l.how === 'calls').map((l) => l.to));
    const uses = c.dependsOn.flatMap((dep) => componentById.get(dep) ?? []);
    for (const other of some(uses, (o) => calls.has(o.id), 'used'))
      edge(self, standIn(other), calls.has(other.id) ? 'calls' : null);
    // The databases, caches, topics and services it uses, as on the level above
    const databases: string[] = [];
    for (const l of mine) {
      const r = resourceById.get(l.to);
      if (!r) continue;
      const id = at(resourceKey(r.id));
      if (!nodes.has(id)) {
        nodes.set(id, { id, label: resourceLabel(r), shape: resourceShape(r), subgraph: key });
        parts.set(id, resourcePart(r.id));
        resources.set(id, r);
        neighbours.add(id);
        if (r.kind === 'datastore') databases.push(id);
      }
      const consumed = l.how === 'consumes';
      edge(consumed ? id : self, consumed ? self : id, LABEL[l.how], {
        style: r.kind === 'external' ? 'dotted' : 'solid',
        arrowEnd: l.how !== 'uses',
      });
    }
    // Its tables, beside the database they're in when there's just one
    if (c.tables?.length) {
      const shown = c.tables.slice(0, MAX_TABLES_SHOWN);
      const more = c.tables.length - shown.length;
      nodes.set(at('tables'), {
        id: at('tables'),
        label: inLines(`Tables: ${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}`),
        shape: 'rect',
        subgraph: key,
      });
      notes.add(at('tables'));
      edge(databases.length === 1 ? databases[0] : self, at('tables'), null, { layoutOnly: true });
    }
  }

  return {
    graph: { direction: 'LR', nodes, edges, subgraphs },
    components,
    parts,
    resources,
    notes,
    selves,
    neighbours,
    offers,
  };
}

export interface RepoSetGraph extends RepoGraph {
  /** Subgraph id → the repository it stands for ("owner/name"). */
  repos: Map<string, string>;
}

const slug = (s: string) => s.replace(/[^A-Za-z0-9]/g, '_');
/** Subgraph id of a repository in a map of several. */
export const repoKey = (repo: string) => `repo_${slug(repo)}`;

/**
 * A map of several repositories (from stitchRepos): the top level has one
 * level per repository, the databases, topics and services they share, and
 * how they call each other; inside each repository, its own map as it would
 * be on its own, with the shared things and the other repositories' services
 * it talks to.
 */
export function repoSetToGraph(model: RepoModel): RepoSetGraph {
  const repoList = Array.from(
    new Set(model.components.map((c) => c.repo).filter((r): r is string => !!r)),
  );
  const nodes = new Map<string, MermaidNode>();
  const subgraphs = new Map<string, MermaidSubgraph>();
  const edges: MermaidEdge[] = [];
  const components = new Map<string, RepoComponent>();
  const repos = new Map<string, string>();
  const resources = new Map<string, RepoResource>();
  const parts = new Map<string, string>();
  const notes = new Set<string>();
  const selves = new Set<string>();
  const neighbours = new Set<string>();
  const offers = new Set<string>();
  const resourceById = new Map(model.resources.map((r) => [r.id, r]));
  const componentById = new Map(model.components.map((c) => [c.id, c]));
  // At the top: topics and queues (where repositories meet), outside services,
  // and databases more than one repository opens
  const usersOf = new Map<string, Set<string>>();
  for (const c of model.components) {
    for (const u of c.uses) usersOf.set(u, (usersOf.get(u) ?? new Set()).add(c.repo ?? ''));
  }
  const atTop = (r: RepoResource) =>
    isShareable(r) &&
    (r.kind === 'external' || r.kind === 'queue' || (usersOf.get(r.id)?.size ?? 0) > 1);
  const topEdges = new Map<string, MermaidEdge>();
  const topEdge = (
    from: string,
    to: string,
    label: string | null,
    dotted: boolean,
    arrow = true,
  ) => {
    const k = `${from}→${to}→${label}`;
    if (!topEdges.has(k)) {
      topEdges.set(k, {
        from,
        to,
        label,
        style: dotted ? 'dotted' : 'solid',
        arrowStart: false,
        arrowEnd: arrow,
      });
    }
  };

  for (const repo of repoList) {
    const rk = repoKey(repo);
    repos.set(rk, repo);
    subgraphs.set(rk, { id: rk, title: repoShortName(repo), parent: null, direction: 'LR' });
    const mine = model.components.filter((c) => c.repo === repo);
    const usedHere = new Set(mine.flatMap((c) => c.uses));
    const slice: RepoModel = {
      name: repo,
      components: mine,
      resources: model.resources.filter(
        (r) => usedHere.has(r.id) || (!r.on && r.id.startsWith(`${repo}:`)),
      ),
    };
    // Its own map, inside its level (every id prefixed: shared things appear in several)
    const inner = repoToGraph(slice);
    const p = (id: string) => `${rk}__${id}`;
    for (const sg of inner.graph.subgraphs.values()) {
      subgraphs.set(p(sg.id), { ...sg, id: p(sg.id), parent: sg.parent ? p(sg.parent) : rk });
    }
    for (const n of inner.graph.nodes.values()) {
      nodes.set(p(n.id), { ...n, id: p(n.id), subgraph: n.subgraph ? p(n.subgraph) : rk });
    }
    for (const e of inner.graph.edges) edges.push({ ...e, from: p(e.from), to: p(e.to) });
    for (const [key, c] of inner.components) components.set(p(key), c);
    for (const [id, r] of inner.resources) resources.set(p(id), r);
    for (const [id, part] of inner.parts) parts.set(p(id), part);
    for (const id of inner.notes) notes.add(p(id));
    for (const id of inner.selves) selves.add(p(id));
    for (const id of inner.neighbours) neighbours.add(p(id));
    for (const id of inner.offers) offers.add(p(id));

    for (const c of mine) {
      for (const l of c.links ?? []) {
        // A shared resource: at the top level too, between the repository and it
        const r = resourceById.get(l.to);
        if (r && atTop(r)) {
          const top = `shared_${resourceKey(r.id)}`;
          if (!nodes.has(top)) {
            nodes.set(top, {
              id: top,
              label: resourceLabel(r),
              shape: resourceShape(r),
              subgraph: null,
            });
            resources.set(top, r);
            parts.set(top, resourcePart(r.id));
          }
          const consumed = l.how === 'consumes';
          topEdge(
            consumed ? top : rk,
            consumed ? rk : top,
            LABEL[l.how],
            r.kind === 'external',
            l.how !== 'uses',
          );
          continue;
        }
        // Another repository's component: a stand-in inside this level, and
        // an arrow between the two repositories at the top
        const target = componentById.get(l.to);
        if (!target?.repo || target.repo === repo) continue;
        const proxy = p(`x_${slug(target.id)}`);
        if (!nodes.has(proxy)) {
          const name =
            target.name.toLowerCase() === repoShortName(target.repo).toLowerCase()
              ? target.name
              : `${repoShortName(target.repo)} › ${target.name}`;
          nodes.set(proxy, { id: proxy, label: name, shape: 'stadium', subgraph: rk });
          parts.set(proxy, componentPart(target.id));
        }
        edges.push({
          from: p(componentKey(c.id)),
          to: proxy,
          label: l.how === 'uses' ? null : LABEL[l.how],
          style: 'solid',
          arrowStart: false,
          arrowEnd: true,
        });
        topEdge(rk, repoKey(target.repo), l.how === 'uses' ? null : LABEL[l.how], false);
      }
    }
  }
  edges.push(...topEdges.values());
  return {
    graph: { direction: 'LR', nodes, edges, subgraphs },
    components,
    repos,
    resources,
    parts,
    notes,
    selves,
    neighbours,
    offers,
  };
}

// ── Drift ─────────────────────────────────────────────────────────────

export type DriftChange =
  | { kind: 'component-added'; component: RepoComponent }
  | { kind: 'component-removed'; component: RepoComponent }
  | { kind: 'dependency-added'; from: RepoComponent; to: RepoComponent }
  | { kind: 'dependency-removed'; from: RepoComponent; to: RepoComponent }
  | { kind: 'resource-added'; from: RepoComponent; resource: RepoResource }
  | { kind: 'resource-removed'; from: RepoComponent; resource: RepoResource };

/** Is `on` the technology `id` is? (In a map of several repositories, it's the repository's own.) */
const isOn = (on: string | undefined, id: string) => !!on && (on === id || id.endsWith(`:${on}`));

/** Known from source code alone, not from its settings or build files. */
function onlyInCode(c: RepoComponent, resource: string): boolean {
  const evidence = c.links?.find((l) => l.to === resource)?.evidence ?? [];
  return evidence.length > 0 && evidence.every((e) => isServiceSource(e.split(': ')[0]));
}

/**
 * What changed in the code since the map was generated from it: components
 * that appeared (first, with what they use after them) or disappeared, and
 * dependencies (between components, or on datastores/services) that were
 * added or dropped.
 */
export function diffModels(before: RepoModel, after: RepoModel): DriftChange[] {
  const changes: DriftChange[] = [];
  const oldC = new Map(before.components.map((c) => [c.id, c]));
  const newC = new Map(after.components.map((c) => [c.id, c]));
  const oldR = new Map(before.resources.map((r) => [r.id, r]));
  const newR = new Map(after.resources.map((r) => [r.id, r]));

  const remains = mayRemain(before, after);
  /** It may still use it, where wasn't read: in its code, or in a build or deployment file. */
  const maybeStill = (now: RepoComponent, prev: RepoComponent, resource: string) =>
    (!!now.unread && onlyInCode(prev, resource)) || remains.link(prev, resource);

  for (const c of after.components)
    if (!oldC.has(c.id)) changes.push({ kind: 'component-added', component: c });
  for (const c of before.components)
    if (!newC.has(c.id) && !remains.component(c))
      changes.push({ kind: 'component-removed', component: c });

  for (const c of after.components) {
    // All a new component uses is new with it
    const prev = oldC.get(c.id) ?? { ...c, dependsOn: [], uses: [], links: [] };
    for (const d of c.dependsOn) {
      if (!prev.dependsOn.includes(d) && newC.has(d))
        changes.push({ kind: 'dependency-added', from: c, to: newC.get(d)! });
    }
    for (const d of prev.dependsOn) {
      if (!c.dependsOn.includes(d) && newC.has(d) && !remains.link(prev, newC.get(d)!))
        changes.push({ kind: 'dependency-removed', from: c, to: newC.get(d)! });
    }
    for (const u of c.uses) {
      if (!prev.uses.includes(u)) {
        // The topic it was known by is only somewhere that wasn't read: nothing new
        if (
          prev.uses.some(
            (v) => isOn(oldR.get(v)?.on, u) && !c.uses.includes(v) && maybeStill(c, prev, v),
          )
        )
          continue;
        changes.push({ kind: 'resource-added', from: c, resource: newR.get(u)! });
      }
    }
    for (const u of prev.uses) {
      if (!c.uses.includes(u)) {
        if (maybeStill(c, prev, u)) continue;
        // Named in more detail now (its databases or topics): not a removal
        // (in a map of several repositories, the technology is the repository's own)
        if (c.uses.some((v) => isOn(newR.get(v)?.on, u))) continue;
        // As it was: how it used what it no longer does
        changes.push({
          kind: 'resource-removed',
          from: prev,
          resource: oldR.get(u) ?? newR.get(u)!,
        });
      }
    }
  }
  return changes;
}

const VERB: Record<LinkHow, string> = {
  'reads-writes': 'reads and writes',
  caches: 'caches in',
  publishes: 'publishes to',
  consumes: 'consumes',
  uses: 'uses',
  calls: 'calls',
};

/** "publishes to", "consumes", "reads and writes"... how the component uses it ("uses" if unknown). */
function verb(c: RepoComponent, r: RepoResource): string {
  return VERB[c.links?.find((l) => l.to === r.id)?.how ?? 'uses'];
}

/** A component as drift lists name it: with its repository, in a map of several. */
function nameOf(c: RepoComponent): string {
  if (!c.repo) return c.name;
  const repo = repoShortName(c.repo);
  return c.name.toLowerCase() === repo.toLowerCase() ? c.name : `${repo} › ${c.name}`;
}

/** Where a component is: its folder, and its repository in a map of several. */
const whereOf = (c: RepoComponent) =>
  c.repo ? (c.path === '.' ? c.repo : `${c.repo}: ${c.path}`) : c.path;

/**
 * Where the code says so: the files (and settings or libraries) a change was
 * seen in, for whoever wants to read them. Nothing for a removal (it's what's
 * no longer there), and for a dependency the build files don't explain.
 */
export function driftEvidence(change: DriftChange): string[] {
  switch (change.kind) {
    case 'component-added':
      return [
        change.component.path === '.' ? '(the repository root)' : `${change.component.path}/`,
      ];
    case 'dependency-added':
      return change.from.links?.find((l) => l.to === change.to.id)?.evidence ?? [];
    case 'resource-added':
      return change.from.links?.find((l) => l.to === change.resource.id)?.evidence ?? [];
    default:
      return [];
  }
}

/** One line per change, as a person would say it. */
export function describeDrift(change: DriftChange): string {
  switch (change.kind) {
    case 'component-added':
      return `New ${change.component.kind === 'app' ? 'app' : 'package'} in the code: ${nameOf(change.component)} (${whereOf(change.component)})`;
    case 'component-removed':
      return `${nameOf(change.component)} is gone from the code (${whereOf(change.component)})`;
    case 'dependency-added': {
      const calls = change.from.links?.some((l) => l.to === change.to.id && l.how === 'calls');
      return `${nameOf(change.from)} now ${calls ? 'calls' : 'depends on'} ${nameOf(change.to)}`;
    }
    case 'dependency-removed':
      return `${nameOf(change.from)} no longer depends on ${nameOf(change.to)}`;
    case 'resource-added':
      return `${nameOf(change.from)} now ${verb(change.from, change.resource)} ${resourceLabel(change.resource)}`;
    case 'resource-removed':
      return `${nameOf(change.from)} no longer ${verb(change.from, change.resource)} ${resourceLabel(change.resource)}`;
  }
}
