import type { MermaidGraph, MermaidNode, MermaidSubgraph, MermaidEdge } from '../mermaid';
import type { LinkHow, RepoComponent, RepoLink, RepoModel, RepoResource } from './analyze';
import { isShareable, repoShortName } from './stitch.js';

/** Subgraph id used for a component (stable, so drift can find it again). */
export const componentKey = (id: string) => `c_${id.replace(/[^A-Za-z0-9]/g, '_') || 'root'}`;
/** Node id used for a resource (a datastore, queue or service the code uses). */
export const resourceKey = (id: string) => `r_${id.replace(/[^A-Za-z0-9]/g, '_')}`;

/** More than this many libraries are grouped behind one "Shared packages" level. */
const GROUP_LIBRARIES_ABOVE = 3;
export const SHARED_GROUP = 'g_shared';

export interface RepoGraph {
  graph: MermaidGraph;
  /** Subgraph id → component it stands for (to link portals to code). */
  components: Map<string, RepoComponent>;
}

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

/**
 * The repo as a nested map: apps (and the shared-packages group) at the top
 * with the datastores and services they use; each component is a level of
 * its own showing its main folders.
 */
export function repoToGraph(model: RepoModel): RepoGraph {
  const nodes = new Map<string, MermaidNode>();
  const subgraphs = new Map<string, MermaidSubgraph>();
  const edges: MermaidEdge[] = [];
  const components = new Map<string, RepoComponent>();

  const libraries = model.components.filter((c) => c.kind === 'library');
  const grouped = libraries.length > GROUP_LIBRARIES_ABOVE;
  if (grouped) {
    subgraphs.set(SHARED_GROUP, {
      id: SHARED_GROUP,
      title: 'Shared packages',
      parent: null,
      direction: 'LR',
    });
  }

  for (const c of model.components) {
    const key = componentKey(c.id);
    components.set(key, c);
    subgraphs.set(key, {
      id: key,
      title: c.name,
      parent: grouped && c.kind === 'library' ? SHARED_GROUP : null,
      direction: 'TB',
    });
    if (c.modules.length === 0) {
      nodes.set(`${key}__about`, {
        id: `${key}__about`,
        // What it is; its folder only when that says something ("." doesn't)
        label: c.description ?? (c.path && c.path !== '.' ? c.path : c.name),
        shape: 'round',
        subgraph: key,
      });
    }
    for (const m of c.modules) {
      const id = `${key}__${m.name.replace(/[^A-Za-z0-9]/g, '_')}`;
      nodes.set(id, {
        id,
        label: `${m.name} (${m.files} ${m.files === 1 ? 'file' : 'files'})`,
        shape: 'rect',
        subgraph: key,
      });
    }
  }

  for (const r of model.resources) {
    nodes.set(resourceKey(r.id), {
      id: resourceKey(r.id),
      label: resourceLabel(r),
      shape: resourceShape(r),
      subgraph: null,
    });
  }

  const resourceById = new Map(model.resources.map((r) => [r.id, r]));
  const componentIds = new Set(model.components.map((c) => c.id));
  for (const c of model.components) {
    const mine = linksOf(c, resourceById);
    const calls = new Set(mine.filter((l) => l.how === 'calls').map((l) => l.to));
    for (const dep of c.dependsOn) {
      if (!componentIds.has(dep)) continue;
      edges.push({
        from: componentKey(c.id),
        to: componentKey(dep),
        label: calls.has(dep) ? 'calls' : 'uses',
        style: 'solid',
        arrowStart: false,
        arrowEnd: true,
      });
    }
    for (const l of mine) {
      const r = resourceById.get(l.to);
      if (!r) continue;
      // Messages flow from the topic to whoever consumes it
      const consumed = l.how === 'consumes';
      edges.push({
        from: consumed ? resourceKey(r.id) : componentKey(c.id),
        to: consumed ? componentKey(c.id) : resourceKey(r.id),
        label: LABEL[l.how],
        style: r.kind === 'external' ? 'dotted' : 'solid',
        arrowStart: false,
        arrowEnd: l.how !== 'uses',
      });
    }
  }

  return { graph: { direction: 'LR', nodes, edges, subgraphs }, components };
}

export interface RepoSetGraph extends RepoGraph {
  /** Subgraph id → the repository it stands for ("owner/name"). */
  repos: Map<string, string>;
  /** Node id → the resource it draws (to give it its shape and icon). */
  resources: Map<string, RepoResource>;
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
  const topEdge = (from: string, to: string, label: string, dotted: boolean, arrow = true) => {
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
    for (const r of slice.resources) resources.set(p(resourceKey(r.id)), r);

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
        }
        edges.push({
          from: p(componentKey(c.id)),
          to: proxy,
          label: LABEL[l.how],
          style: 'solid',
          arrowStart: false,
          arrowEnd: true,
        });
        topEdge(rk, repoKey(target.repo), LABEL[l.how], false);
      }
    }
  }
  edges.push(...topEdges.values());
  return { graph: { direction: 'LR', nodes, edges, subgraphs }, components, repos, resources };
}

// ── Drift ─────────────────────────────────────────────────────────────

export type DriftChange =
  | { kind: 'component-added'; component: RepoComponent }
  | { kind: 'component-removed'; component: RepoComponent }
  | { kind: 'dependency-added'; from: RepoComponent; to: RepoComponent }
  | { kind: 'dependency-removed'; from: RepoComponent; to: RepoComponent }
  | { kind: 'resource-added'; from: RepoComponent; resource: RepoResource }
  | { kind: 'resource-removed'; from: RepoComponent; resource: RepoResource };

/**
 * What changed in the code since the map was generated from it: components
 * that appeared or disappeared, and dependencies (between components, or on
 * datastores/services) that were added or dropped.
 */
export function diffModels(before: RepoModel, after: RepoModel): DriftChange[] {
  const changes: DriftChange[] = [];
  const oldC = new Map(before.components.map((c) => [c.id, c]));
  const newC = new Map(after.components.map((c) => [c.id, c]));
  const oldR = new Map(before.resources.map((r) => [r.id, r]));
  const newR = new Map(after.resources.map((r) => [r.id, r]));

  for (const c of after.components)
    if (!oldC.has(c.id)) changes.push({ kind: 'component-added', component: c });
  for (const c of before.components)
    if (!newC.has(c.id)) changes.push({ kind: 'component-removed', component: c });

  for (const c of after.components) {
    const prev = oldC.get(c.id);
    if (!prev) continue;
    for (const d of c.dependsOn) {
      if (!prev.dependsOn.includes(d) && newC.has(d))
        changes.push({ kind: 'dependency-added', from: c, to: newC.get(d)! });
    }
    for (const d of prev.dependsOn) {
      if (!c.dependsOn.includes(d) && newC.has(d))
        changes.push({ kind: 'dependency-removed', from: c, to: newC.get(d)! });
    }
    for (const u of c.uses) {
      if (!prev.uses.includes(u))
        changes.push({ kind: 'resource-added', from: c, resource: newR.get(u)! });
    }
    for (const u of prev.uses) {
      if (!c.uses.includes(u)) {
        // Named in more detail now (its databases or topics): not a removal
        // (in a map of several repositories, the technology is the repository's own)
        if (
          c.uses.some((v) => {
            const on = newR.get(v)?.on;
            return !!on && (on === u || u.endsWith(`:${on}`));
          })
        )
          continue;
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
