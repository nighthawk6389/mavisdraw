import type { MermaidGraph, MermaidNode, MermaidSubgraph, MermaidEdge } from '../mermaid';
import type { LinkHow, RepoComponent, RepoLink, RepoModel, RepoResource } from './analyze';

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
        label: c.description ?? c.path,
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
        if (c.uses.some((v) => newR.get(v)?.on === u)) continue;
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

/** One line per change, as a person would say it. */
export function describeDrift(change: DriftChange): string {
  switch (change.kind) {
    case 'component-added':
      return `New ${change.component.kind === 'app' ? 'app' : 'package'} in the code: ${change.component.name} (${change.component.path})`;
    case 'component-removed':
      return `${change.component.name} is gone from the code (${change.component.path})`;
    case 'dependency-added':
      return `${change.from.name} now depends on ${change.to.name}`;
    case 'dependency-removed':
      return `${change.from.name} no longer depends on ${change.to.name}`;
    case 'resource-added':
      return `${change.from.name} now ${verb(change.from, change.resource)} ${resourceLabel(change.resource)}`;
    case 'resource-removed':
      return `${change.from.name} no longer ${verb(change.from, change.resource)} ${resourceLabel(change.resource)}`;
  }
}
