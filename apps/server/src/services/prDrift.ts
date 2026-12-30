import {
  analyzeRepo,
  describeDrift,
  diffModels,
  stitchRepos,
  type RepoModel,
  type RepoSnapshot,
  isManifest,
  manifestsInOrder,
  isRelevantPath,
  isRulesFile,
  isServiceSource,
  sourcesToRead,
  rulesProblems,
  linkDrawing,
  dependencyLabel,
  resourceLabel,
  type DriftChange,
  type RepoResource,
} from '@mavisdraw/compat/repo';
import type { MavisDrawScene, ProjectModel } from '@mavisdraw/types';
import { componentForPath, indexComponents, type ComponentInfo } from '@mavisdraw/llm';
import {
  buildProposal,
  type BuiltProposal,
  type ComponentKind,
  type ProposalRequest,
} from './proposalInput.js';

/**
 * What a pull request does to the architecture, and what that means for a
 * map of the repository: which components its files belong to, and the
 * structural changes (new packages, new dependencies on services…) the map
 * doesn't show yet, as a proposal to review. Pure: GitHub and the database
 * are the caller's business.
 */

export interface PrFileChange {
  filename: string;
  status: string;
  previous_filename?: string;
}

/** The file list at the PR's head, from the base tree and the PR's changes. */
export function headFiles(baseFiles: string[], changes: PrFileChange[]): string[] {
  const files = new Set(baseFiles);
  for (const c of changes) {
    if (c.status === 'removed') files.delete(c.filename);
    else {
      if (c.status === 'renamed' && c.previous_filename) files.delete(c.previous_filename);
      files.add(c.filename);
    }
  }
  return Array.from(files);
}

/** Does the PR change anything the repository analyzer looks at? */
export function affectsStructure(changes: PrFileChange[]): boolean {
  return changes.some(
    (c) =>
      isManifest(c.filename) ||
      (c.status !== 'modified' && c.status !== 'changed' && isRelevantPath(c.filename)),
  );
}

/** Manifests to read at the base, and the ones the PR changed (read at the head too). */
export function manifestsToRead(
  baseFiles: string[],
  changes: PrFileChange[],
  limit = 200,
): { base: string[]; changed: string[] } {
  const isAnalyzed = (f: string) => isManifest(f) && isRelevantPath(f);
  const changed = changes
    .filter((c) => c.status !== 'removed' && isAnalyzed(c.filename))
    .map((c) => c.filename);
  const read = changed.slice(0, limit);
  const existing = new Set(baseFiles);
  // One read at the head is read at the base too: what it says isn't all new
  const was = changes.flatMap((c) =>
    read.includes(c.filename) ? (c.previous_filename ?? c.filename) : [],
  );
  return {
    base: Array.from(
      new Set([
        ...manifestsInOrder(baseFiles.filter(isRelevantPath)).slice(0, limit),
        ...was.filter((f) => existing.has(f) && isAnalyzed(f)),
      ]),
    ),
    changed: read,
  };
}

/** Source files a PR touches, that could name topics (the ones the analyzer would read). */
export const sourcesTouched = (changes: PrFileChange[]): PrFileChange[] =>
  changes.filter(
    (c) =>
      (isServiceSource(c.filename) && isRelevantPath(c.filename)) ||
      (!!c.previous_filename && isServiceSource(c.previous_filename)),
  );

/** Does it change a file that says what services are made of (more than source files)? */
export const changesManifests = (changes: PrFileChange[]): boolean =>
  changes.some(
    (c) => isManifest(c.filename) || (!!c.previous_filename && isManifest(c.previous_filename)),
  );

/**
 * The source files to read for a PR: what the analyzer picks at its base and
 * at its head, and the ones it changes. The same at both ends, so a topic
 * never looks new or gone because another file was read.
 */
export function pullRequestSources(input: PullRequestInput): string[] {
  const own = new Set(
    sourcesTouched(input.changes).flatMap((c) => [c.filename, c.previous_filename]),
  );
  own.delete(undefined);
  const { before, after } = pullRequestSnapshots({ ...input, sources: [...own] as string[] });
  return Array.from(new Set([...sourcesToRead(before), ...sourcesToRead(after)]));
}

interface PullRequestInput {
  repoName: string;
  /** The repository's owner: their libraries are in-house (for maps of several repositories). */
  owner?: string;
  baseFiles: string[];
  changes: PrFileChange[];
  base: Map<string, string>;
  head: Map<string, string>;
  /** Source files read at both ends (see pullRequestSources). */
  sources?: string[];
}

/** The repository's model at the PR's base and at its head. */
export function pullRequestModels(input: PullRequestInput): {
  before: RepoModel;
  after: RepoModel;
} {
  const { before, after } = pullRequestSnapshots(input);
  return { before: analyzeRepo(before), after: analyzeRepo(after) };
}

function pullRequestSnapshots(input: PullRequestInput): {
  before: RepoSnapshot;
  after: RepoSnapshot;
} {
  const alsoRead = input.sources;
  const removed = new Set(
    input.changes.filter((c) => c.status === 'removed').map((c) => c.filename),
  );
  const changed = new Set(input.changes.map((c) => c.filename));
  const before = {
    name: input.repoName,
    owner: input.owner,
    files: input.baseFiles,
    read: (p: string) => input.base.get(p),
    alsoRead,
  };
  const after = {
    name: input.repoName,
    owner: input.owner,
    files: headFiles(input.baseFiles, input.changes),
    // Unchanged files read the same at both ends; code that couldn't be read isn't what it was
    read: (p: string) =>
      removed.has(p)
        ? undefined
        : (input.head.get(p) ??
          (changed.has(p) && isServiceSource(p) ? undefined : input.base.get(p))),
    alsoRead,
  };
  return { before, after };
}

/**
 * What MavisDraw had to skip in `.mavisdraw/topology.yml` at the PR's head,
 * when the PR changes that file (its author should hear about it there).
 */
export function rulesProblemsAtHead(input: PullRequestInput): string[] {
  const touches = input.changes.some(
    (c) => isRulesFile(c.filename) || (!!c.previous_filename && isRulesFile(c.previous_filename)),
  );
  if (!touches) return [];
  const removed = new Set(
    input.changes.filter((c) => c.status === 'removed').map((c) => c.filename),
  );
  return rulesProblems({
    name: input.repoName,
    owner: input.owner,
    files: headFiles(input.baseFiles, input.changes),
    read: (p) => (removed.has(p) ? undefined : (input.head.get(p) ?? input.base.get(p))),
  });
}

/** Architecture changes between the PR's base and head. */
export function architectureDrift(input: PullRequestInput): DriftChange[] {
  const { before, after } = pullRequestModels(input);
  return diffModels(before, after);
}

/**
 * For a map of several repositories: what the PR changes, with its
 * repository at base and head among the others as the map last saw them
 * (so a new consumer of another repository's topic shows). Null for a map
 * of one repository.
 */
export function repoSetDrift(
  source: {
    repos?: Array<{ owner: string; repo: string }>;
    repoModels?: Record<string, RepoModel>;
  },
  repo: string,
  models: { before: RepoModel; after: RepoModel },
): DriftChange[] | null {
  if (!source.repos?.length || !source.repoModels) return null;
  const stored = new Map(
    Object.entries(source.repoModels).map(([name, model]) => [name.toLowerCase(), model]),
  );
  const at = (own: RepoModel) =>
    source.repos!.flatMap((r) => {
      const name = `${r.owner}/${r.repo}`;
      const model =
        name.toLowerCase() === repo.toLowerCase() ? own : stored.get(name.toLowerCase());
      return model ? [{ repo: name, model }] : [];
    });
  return diffModels(stitchRepos(at(models.before), 'set'), stitchRepos(at(models.after), 'set'));
}

export interface ProjectImpact {
  project: { id: string; name: string };
  /** Components that own the PR's files (most-touched first). */
  touched: Array<{ component: ComponentInfo; files: number }>;
  /** Changed files no component on the map stands for. */
  unmapped: number;
  /**
   * Architecture changes, and whether the map already reflects each (an
   * addition is drawn, a removal is gone from the map).
   */
  changes: Array<{ text: string; removal: boolean; onMap: boolean }>;
  /** A map update for a person to review, when the map is behind. */
  proposal: { diagramId: string; built: BuiltProposal } | null;
}

const key = (s: string) => s.trim().toLowerCase();
const codeKey = (path: string) =>
  path === '.' ? '' : path.replace(/^\/+|\/+$/g, '').toLowerCase();

/** The diagram most of the code-linked components live on (the map's "code" level). */
function codeLevel(components: ComponentInfo[], fallback: string): string {
  const counts = new Map<string, number>();
  for (const c of components) {
    if (c.code) counts.set(c.diagramId, (counts.get(c.diagramId) ?? 0) + 1);
  }
  let best = fallback;
  let most = 0;
  for (const [id, n] of counts) {
    if (n > most) {
      best = id;
      most = n;
    }
  }
  return best;
}

const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');

/**
 * The level the changes are on, in a map nested by folder: where most of
 * what they're about is (a new component: with those in its folder). Null
 * when none of it's on the map.
 */
function changedLevel(
  drift: DriftChange[],
  find: (c: { path: string; name: string; repo?: string }) => ComponentInfo | undefined,
  components: ComponentInfo[],
): string | null {
  const about = drift.flatMap((d): ComponentInfo[] => {
    if (d.kind !== 'component-added')
      return [find(d.kind === 'component-removed' ? d.component : d.from)].filter((c) => !!c);
    const folder = codeKey(folderOf(d.component.path));
    return folder
      ? components.filter((c) => c.code && codeKey(folderOf(c.code.path)) === folder)
      : [];
  });
  return about.length > 0 ? codeLevel(about, about[0].diagramId) : null;
}

/** Where a change comes from: a pull request. */
export const prSource = (pr: { repo: string; number: number; title: string }) => ({
  repo: pr.repo,
  description: `${pr.repo}#${pr.number} “${pr.title}” changes the architecture`,
});

export function impactOnProject(input: {
  project: { id: string; name: string };
  scene: MavisDrawScene;
  /** Files it changes (none for a check of a whole checkout) */
  changes: PrFileChange[];
  drift: DriftChange[];
  /** The repository the change is in ("owner/name"), and what a proposal says it is */
  source: { repo: string; description: string };
  /** The project's architecture model: dependencies known on any level count. */
  model?: ProjectModel;
}): ProjectImpact {
  const components = indexComponents(input.scene);
  const prRepo = input.source.repo.toLowerCase();
  const byCode = new Map<string, ComponentInfo>();
  const byRepoCode = new Map<string, ComponentInfo>();
  for (const c of components) {
    if (!c.code) continue;
    if (!byCode.has(codeKey(c.code.path))) byCode.set(codeKey(c.code.path), c);
    const inRepo = `${c.code.repo?.toLowerCase() ?? ''}|${codeKey(c.code.path)}`;
    if (!byRepoCode.has(inRepo)) byRepoCode.set(inRepo, c);
  }
  const byLabel = new Map<string, ComponentInfo>();
  for (const c of components) if (!byLabel.has(key(c.label))) byLabel.set(key(c.label), c);
  // In a map of several repositories, a component is its repository's folder
  const find = (repoComponent: { path: string; name: string; repo?: string }) =>
    (repoComponent.repo
      ? byRepoCode.get(`${repoComponent.repo.toLowerCase()}|${codeKey(repoComponent.path)}`)
      : byCode.get(codeKey(repoComponent.path))) ?? byLabel.get(key(repoComponent.name));

  // ── Which components the files belong to (components of other repositories don't own them)
  const counts = new Map<ComponentInfo, number>();
  let unmapped = 0;
  for (const change of input.changes) {
    const owner =
      componentForPath(components, change.filename, prRepo) ??
      (change.previous_filename
        ? componentForPath(components, change.previous_filename, prRepo)
        : null);
    if (owner) counts.set(owner, (counts.get(owner) ?? 0) + 1);
    else unmapped++;
  }
  const touched = Array.from(counts, ([component, files]) => ({ component, files })).sort(
    (a, b) => b.files - a.files || a.component.label.localeCompare(b.component.label),
  );

  // ── Architecture changes, against the map
  // The level the PR's repository's code is drawn on
  const itsOwn = components.filter((c) => !c.code?.repo || c.code.repo.toLowerCase() === prRepo);
  const level =
    changedLevel(input.drift, find, itsOwn) ?? codeLevel(itsOwn, input.scene.rootDiagramId);
  const onLevel = (c: ComponentInfo | undefined) => !!c && c.diagramId === level;
  // The model component a shape shows, and the relationships it knows
  const componentOf = new Map<string, string>();
  for (const mc of input.model?.components ?? []) {
    for (const a of mc.appearances) componentOf.set(a.elementId, mc.id);
  }
  const known = new Set(
    (input.model?.relationships ?? []).map((r) => `${r.sourceId}->${r.targetId}`),
  );
  const connected = (a: ComponentInfo, b: ComponentInfo) =>
    a.outgoing.some((o) => key(o.to) === key(b.label)) ||
    known.has(`${componentOf.get(a.elementId)}->${componentOf.get(b.elementId)}`);
  /** Drawn on another level: a relationship to it is recorded, not drawn. */
  const recordable = (c: ComponentInfo | undefined) =>
    !!c && !onLevel(c) && componentOf.has(c.elementId);
  const request: Required<Pick<ProposalRequest, 'add' | 'connect' | 'remove'>> = {
    add: [],
    connect: [],
    remove: [],
  };
  const adding = new Set<string>();
  const add = (
    name: string,
    kind: ComponentKind,
    extra: { codePath?: string; resource?: RepoResource } = {},
  ) => {
    if (adding.has(key(name))) return;
    adding.add(key(name));
    request.add.push({
      name,
      kind,
      ...(extra.codePath !== undefined ? { codePath: extra.codePath } : {}),
      ...(extra.resource ? { resource: extra.resource } : {}),
    });
  };
  const connect = (from: string, to: string, label?: string) => {
    if (!request.connect.some((c) => key(c.from) === key(from) && key(c.to) === key(to))) {
      request.connect.push(label ? { from, to, label } : { from, to });
    }
  };
  // Drawn as "order-placed (Kafka topic)", "orders (PostgreSQL database)", "Redis"
  // (on the PR repository's level first: a map of several draws shared ones on each)
  const resourceOnMap = (r: RepoResource) => {
    const label = key(resourceLabel(r));
    return (
      components.find((c) => c.diagramId === level && key(c.label) === label) ?? byLabel.get(label)
    );
  };
  /** What it's called on the level: as it's drawn there, or as this proposal adds it. */
  const nameOnLevel = (c: Parameters<typeof find>[0]) => {
    const drawn = find(c);
    if (drawn) return onLevel(drawn) ? drawn.label : null;
    return adding.has(key(c.name)) ? c.name : null;
  };
  const linked = (a: ComponentInfo, b: ComponentInfo) => connected(a, b) || connected(b, a);

  const changes = input.drift.map((d) => {
    const text = describeDrift(d);
    const removal = d.kind.endsWith('-removed');
    switch (d.kind) {
      case 'component-added': {
        const existing = find(d.component);
        if (!existing)
          add(d.component.name, 'system', {
            codePath: d.component.path === '.' ? '' : d.component.path,
          });
        return { text, removal, onMap: !!existing };
      }
      case 'component-removed': {
        const existing = find(d.component);
        // Gone from the code: every shape of it goes (it stands in on other levels too)
        if (existing && onLevel(existing)) {
          request.remove.push({ component: existing.label, everywhere: true });
        }
        return { text, removal, onMap: !existing };
      }
      case 'dependency-added': {
        const from = find(d.from);
        const to = find(d.to);
        const onMap = !!from && !!to && connected(from, to);
        const source = nameOnLevel(d.from);
        const target =
          nameOnLevel(d.to) ?? (recordable(to) ? componentOf.get(to!.elementId)! : null);
        const how = dependencyLabel(d.from, d.to) ?? undefined;
        if (!onMap && source && target) connect(source, target, how);
        return { text, removal, onMap };
      }
      case 'resource-added': {
        const from = find(d.from);
        const resource = resourceOnMap(d.resource);
        const onMap = !!from && !!resource && linked(from, resource);
        const source = nameOnLevel(d.from);
        if (!onMap && source) {
          const name = resourceLabel(d.resource);
          if (!resource) {
            add(
              name,
              d.resource.kind === 'external'
                ? 'component'
                : d.resource.kind === 'queue'
                  ? 'queue'
                  : 'datastore',
              { resource: d.resource },
            );
          }
          // "publishes", "reads/writes"...; a consumer's arrow comes from the topic
          const how = linkDrawing(d.from, d.resource);
          const target =
            !resource || onLevel(resource)
              ? (resource?.label ?? name)
              : recordable(resource)
                ? componentOf.get(resource.elementId)!
                : null;
          if (target && how.fromResource) connect(target, source, how.label);
          else if (target) connect(source, target, how.label);
        }
        return { text, removal, onMap };
      }
      case 'dependency-removed': {
        const from = find(d.from);
        const to = find(d.to);
        return { text, removal, onMap: !(from && to && connected(from, to)) };
      }
      case 'resource-removed': {
        const from = find(d.from);
        const resource = resourceOnMap(d.resource);
        return { text, removal, onMap: !(from && resource && linked(from, resource)) };
      }
    }
  });

  let proposal: ProjectImpact['proposal'] = null;
  if (request.add.length + request.connect.length + request.remove.length > 0) {
    const built = buildProposal(
      {
        description: input.source.description,
        ...request,
      },
      components.filter((c) => c.diagramId === level),
      input.model,
    );
    if (built.ok) proposal = { diagramId: level, built: built.proposal };
  }

  return { project: input.project, touched, unmapped, changes, proposal };
}

/** Marks the one comment the app keeps up to date on each PR. */
export const COMMENT_MARKER = '<!-- mavisdraw:pr-map -->';

/** Whether there's anything worth a comment. */
export const hasNews = (impacts: ProjectImpact[]) =>
  impacts.some((i) => i.touched.length > 0 || i.changes.length > 0);

const MAX_ROWS = 8;

/**
 * Text from maps and repositories, safe to put in a comment: it can't add
 * links (markdown, HTML or bare URLs GitHub would auto-link), images,
 * emphasis or table cells, and can't @mention anyone. One line, bounded.
 * It's always placed mid-line, so line-start markup (#, -, >) can't apply.
 */
export function mdText(value: string, max = 200): string {
  const oneLine = value.replace(/\s+/g, ' ').trim();
  const clipped = oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
  return (
    clipped
      .replace(/[\\`*_[\]|~]/g, (c) => `\\${c}`)
      .replace(/</g, '&lt;')
      // Zero-width spaces: "@team" notifies no one, and URLs aren't auto-linked
      .replace(/@/g, '@\u200b')
      .replace(/:\/\//g, ':\u200b//')
      .replace(/www\./gi, (w) => `${w.slice(0, 3)}\u200b.`)
  );
}

/** A diagram id or project id as part of a link (they are nanoids). */
const idPart = (id: string) => encodeURIComponent(id);

const MAX_PROJECTS = 5;
const MAX_CHANGES = 20;
/** GitHub rejects comments over 65,536 characters. */
const MAX_COMMENT_CHARS = 60_000;

export function renderPrComment(input: {
  impacts: ProjectImpact[];
  headSha: string;
  appUrl: string;
  /** Proposal ids by project id. */
  proposals: Map<string, string>;
  /** Rules skipped in the `.mavisdraw/topology.yml` the PR changes. */
  rulesProblems?: string[];
}): string {
  const problems = input.rulesProblems ?? [];
  const lines = [COMMENT_MARKER, '### 🗺️ MavisDraw architecture map', ''];
  if (!hasNews(input.impacts) && problems.length === 0) {
    lines.push('This pull request no longer touches the mapped architecture.');
  }
  const shown = input.impacts.filter((i) => i.touched.length > 0 || i.changes.length > 0);
  for (const impact of shown.slice(0, MAX_PROJECTS)) {
    const link = `${input.appUrl}/p/${idPart(impact.project.id)}`;
    if (input.impacts.length > 1)
      lines.push(`#### [${mdText(impact.project.name, 100)}](${link})`, '');
    if (impact.touched.length > 0) {
      const names = impact.touched.slice(0, 3).map((t) => `**${mdText(t.component.label, 80)}**`);
      const more = impact.touched.length > 3 ? ` and ${impact.touched.length - 3} more` : '';
      lines.push(`Touches ${names.join(', ')}${more}.`, '');
      lines.push('| Component | Where on the map | Files |', '| --- | --- | ---: |');
      for (const t of impact.touched.slice(0, MAX_ROWS)) {
        const where = t.component.path.map((p) => mdText(p, 60)).join(' › ');
        lines.push(
          `| [${mdText(t.component.label, 80)}](${link}/d/${idPart(t.component.diagramId)}) | ${where} | ${t.files} |`,
        );
      }
      if (impact.unmapped > 0) lines.push(`| _not on the map_ | | ${impact.unmapped} |`);
      lines.push('');
    }
    if (impact.changes.length > 0) {
      lines.push('**Architecture changes**', '');
      for (const c of impact.changes.slice(0, MAX_CHANGES)) {
        const note = c.onMap ? '' : c.removal ? ' — _still on the map_' : ' — _not on the map yet_';
        lines.push(`- ${mdText(c.text, 300)}${note}`);
      }
      if (impact.changes.length > MAX_CHANGES) {
        lines.push(`- …and ${impact.changes.length - MAX_CHANGES} more`);
      }
      lines.push('');
    }
    const proposalId = input.proposals.get(impact.project.id);
    if (proposalId) {
      lines.push(
        `**[Review the proposed map update →](${link}?proposals=open)** Someone with edit access applies it in one click.`,
        '',
      );
    } else if (input.impacts.length === 1) {
      lines.push(`[Open the map](${link})`, '');
    }
  }
  if (shown.length > MAX_PROJECTS) {
    lines.push(`…and ${shown.length - MAX_PROJECTS} more maps of this repository.`, '');
  }
  if (problems.length > 0) {
    lines.push(
      `**\`.mavisdraw/topology.yml\`**: MavisDraw skips ${problems.length === 1 ? 'one of its rules' : `${problems.length} of its rules`} as it is in this pull request:`,
      '',
    );
    for (const p of problems.slice(0, MAX_CHANGES)) lines.push(`- ${mdText(p, 300)}`);
    if (problems.length > MAX_CHANGES) lines.push(`- …and ${problems.length - MAX_CHANGES} more`);
    lines.push('');
  }
  lines.push(`<sub>Updated for ${mdText(input.headSha.slice(0, 7))}</sub>`);
  const body = lines.join('\n');
  return body.length > MAX_COMMENT_CHARS
    ? `${body.slice(0, MAX_COMMENT_CHARS)}\n\n…(shortened)`
    : body;
}
