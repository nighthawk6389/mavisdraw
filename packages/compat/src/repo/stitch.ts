/**
 * Maps of several repositories: each analyzed on its own, then stitched
 * into one model by what they share. A topic, queue or named database is the
 * same thing in every repository that names it; an outside service (Stripe)
 * too. A setting pointing at a host another repository deploys is a call to
 * it, and an in-house library another repository publishes ties the two
 * together. Everything else (a service's own Redis) stays its repository's.
 */
import type { RepoComponent, RepoLink, RepoModel, RepoResource } from './analyze.js';

export interface RepoSetEntry {
  /** "owner/name". */
  repo: string;
  model: RepoModel;
}

/** A component of one of the repositories, as the stitched model names it. */
export const qualifiedId = (repo: string, id: string) => `${repo}:${id}`;

/** "acme/billing" → "billing". */
export const repoShortName = (repo: string) => repo.split('/').pop() ?? repo;

/** Database names too common to mean the same database in two repositories. */
const GENERIC_DATABASES = new Set([
  'postgres',
  'postgresql',
  'mysql',
  'mongo',
  'app',
  'application',
  'db',
  'database',
  'data',
  'main',
  'default',
  'dev',
  'development',
  'local',
  'test',
  'admin',
  'master',
]);

/** Is this resource the same thing wherever it's named (shared across repositories)? */
export function isShareable(r: RepoResource): boolean {
  if (r.kind === 'external') return true;
  if (!r.on) return false;
  return r.detail !== 'database' || !GENERIC_DATABASES.has(r.name.toLowerCase());
}

/**
 * One model for several repositories: components keep their repository
 * (`repo`) and get repository-qualified ids; shareable resources are merged;
 * calls and library dependencies between repositories become links.
 */
export function stitchRepos(entries: RepoSetEntry[], name: string): RepoModel {
  const resourceIdIn = (repo: string, r: RepoResource) =>
    isShareable(r) ? r.id : qualifiedId(repo, r.id);
  const resources = new Map<string, RepoResource>();
  const components: RepoComponent[] = [];

  // Where each repository's names lead
  const byHost = new Map<string, string>();
  const byPackage = new Map<string, string>();
  const byImage = new Map<string, string>();
  const byName = new Map<string, string>();
  const repoOf = new Map<string, string>();
  for (const { repo, model } of entries) {
    for (const p of model.provides?.packages ?? []) {
      byPackage.set(p.name.toLowerCase(), qualifiedId(repo, p.component));
    }
    for (const h of model.provides?.hosts ?? []) {
      if (!byHost.has(h.name)) byHost.set(h.name, qualifiedId(repo, h.component));
    }
    for (const i of model.provides?.images ?? [])
      byImage.set(i.name, qualifiedId(repo, i.component));
    // A repository's own name, and its services' names, are host names too
    const apps = model.components.filter((c) => c.kind === 'app');
    const main = apps.find((c) => c.path === '.') ?? (apps.length === 1 ? apps[0] : undefined);
    if (main) byName.set(repoShortName(repo).toLowerCase(), qualifiedId(repo, main.id));
    for (const c of apps) {
      if (!byName.has(c.name.toLowerCase()))
        byName.set(c.name.toLowerCase(), qualifiedId(repo, c.id));
    }
    for (const c of model.components) repoOf.set(qualifiedId(repo, c.id), repo);
  }

  const links = new Map<string, RepoLink[]>();
  const addLink = (from: string, link: RepoLink) => {
    const mine = links.get(from) ?? [];
    const same = mine.find((l) => l.to === link.to && l.how === link.how);
    if (same) {
      for (const e of link.evidence)
        if (same.evidence.length < 5 && !same.evidence.includes(e)) same.evidence.push(e);
    } else {
      mine.push({ ...link, evidence: [...link.evidence] });
    }
    links.set(from, mine);
  };

  for (const { repo, model } of entries) {
    const own = new Map(model.resources.map((r) => [r.id, r]));
    for (const r of model.resources) {
      const id = resourceIdIn(repo, r);
      if (!resources.has(id))
        resources.set(id, {
          ...r,
          id,
          ...(r.on && !isShareable(r) ? { on: qualifiedId(repo, r.on) } : {}),
        });
    }
    const componentIds = new Set(model.components.map((c) => c.id));
    for (const c of model.components) {
      const id = qualifiedId(repo, c.id);
      const mapTo = (to: string) =>
        componentIds.has(to)
          ? qualifiedId(repo, to)
          : own.has(to)
            ? resourceIdIn(repo, own.get(to)!)
            : qualifiedId(repo, to);
      for (const l of c.links ?? []) addLink(id, { ...l, to: mapTo(l.to) });
      components.push({
        ...c,
        id,
        repo,
        dependsOn: c.dependsOn.map((d) => qualifiedId(repo, d)),
        uses: c.uses.map(mapTo),
        links: [],
      });
    }

    // Across repositories: hosts other repositories deploy, libraries they publish
    for (const ref of model.refers?.hosts ?? []) {
      const host = ref.host.toLowerCase();
      const target =
        byHost.get(host) ??
        byName.get(host) ??
        byName.get(host.split('.')[0]) ??
        (ref.image ? byImage.get(ref.image.replace(/[:@].*$/, '').toLowerCase()) : undefined);
      if (!target || repoOf.get(target) === repo) continue;
      addLink(qualifiedId(repo, ref.component), {
        to: target,
        how: 'calls',
        evidence: [`${repo} ${ref.where}: ${ref.setting}`],
      });
    }
    for (const ref of model.refers?.packages ?? []) {
      const target = byPackage.get(ref.name.toLowerCase());
      if (!target || repoOf.get(target) === repo) continue;
      addLink(qualifiedId(repo, ref.component), {
        to: target,
        how: 'uses',
        evidence: [`${repo} ${ref.where}: ${ref.name}`],
      });
    }
  }

  for (const c of components) {
    const mine = (links.get(c.id) ?? []).sort(
      (x, y) => x.to.localeCompare(y.to) || x.how.localeCompare(y.how),
    );
    c.links = mine;
    const across = mine.filter((l) => repoOf.has(l.to)).map((l) => l.to);
    c.dependsOn = Array.from(new Set([...c.dependsOn, ...across])).sort();
    c.uses = Array.from(new Set(mine.filter((l) => resources.has(l.to)).map((l) => l.to))).sort();
  }
  const used = new Set(components.flatMap((c) => c.uses));
  const unread = entries.flatMap(({ repo, model }) =>
    (model.unread ?? []).map((e) => `${repo} ${e}`),
  );
  return {
    name,
    ...(unread.length > 0 ? { unread } : {}),
    components,
    resources: Array.from(resources.values())
      .filter((r) => used.has(r.id) || !r.on)
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  };
}

/** The repositories a stitched model covers, in the order it lists them. */
export function reposOf(model: RepoModel): string[] {
  return Array.from(new Set(model.components.map((c) => c.repo).filter((r): r is string => !!r)));
}
