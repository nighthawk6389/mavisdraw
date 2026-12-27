import { and, eq, sql } from 'drizzle-orm';
import {
  diffModels,
  messagingChanged,
  parseRules,
  RULES_FILES,
  SOURCE_BROKERS,
  type RepoModel,
} from '@mavisdraw/compat/repo';
import type { Document } from '@hocuspocus/server';
import { config, type GitHubAppConfig } from '../config.js';
import { db } from '../db/client.js';
import { diagramProposals, projects, type RepoSource } from '../db/schema.js';
import { checkProjectAccess } from './diagramService.js';
import { GitHubError, getDecryptedToken, repoAccess } from './githubService.js';
import { reportError } from '../observability.js';
import { GitHubApiError, installationClient, type InstallationClient } from './githubApp.js';
import { loadProjectScene } from './projectService.js';
import { loadStoredModel } from './modelService.js';
import { buildProjectModel } from '@mavisdraw/llm';
import { createProposal } from './proposalService.js';
import {
  affectsStructure,
  architectureDrift,
  changesManifests,
  pullRequestModels,
  pullRequestSources,
  repoSetDrift,
  COMMENT_MARKER,
  hasNews,
  impactOnProject,
  prSource,
  rulesProblemsAtHead,
  manifestsToRead,
  renderPrComment,
  sourcesTouched,
  type PrFileChange,
  type ProjectImpact,
} from './prDrift.js';

/**
 * A pull request was opened or updated on a repository the GitHub App is
 * installed on: work out what it does to every map of that repository,
 * refresh the proposed map update, and keep one comment on the PR current.
 */

export interface PullRequestEvent {
  action: string;
  installation?: { id: number };
  repository: { full_name: string; name: string; owner: { login: string } };
  pull_request: {
    number: number;
    title: string;
    html_url: string;
    base: { sha: string };
    head: { sha: string };
  };
}

export const CHECKED_ACTIONS = new Set(['opened', 'synchronize', 'reopened', 'ready_for_review']);

/**
 * Maps generated from this repository (owner/repo, case-insensitive) whose
 * link was verified on the app's GitHub host: only someone who could read
 * the repository can have made it, so its PRs never leak into other maps.
 */
async function projectsForRepo(host: string, owner: string, repo: string) {
  return db
    .select({
      id: projects.id,
      name: projects.name,
      rootDiagramId: projects.rootDiagramId,
      repoSource: projects.repoSource,
    })
    .from(projects)
    .where(
      and(
        eq(projects.prChecksEnabled, true),
        sql`${projects.repoSource}->>'kind' = 'github'`,
        sql`${projects.repoSource}->>'host' = ${host}`,
        // The map's repository, or one of the repositories of a map of several
        sql`(
          (lower(${projects.repoSource}->>'owner') = ${owner.toLowerCase()}
            and lower(${projects.repoSource}->>'repo') = ${repo.toLowerCase()})
          or exists (
            select 1 from jsonb_array_elements(
              case when jsonb_typeof(${projects.repoSource}->'repos') = 'array'
                then ${projects.repoSource}->'repos' else '[]'::jsonb end
            ) e
            where lower(e->>'owner') = ${owner.toLowerCase()}
              and lower(e->>'repo') = ${repo.toLowerCase()}
          )
        )`,
      ),
    );
}

const REVERIFY_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * Did checking fail because of GitHub or the network (down, rate-limited,
 * timed out) rather than because the answer is no? Then the link stays as
 * it is and is checked again next time.
 */
export function isTransientFailure(err: unknown): boolean {
  if (err instanceof GitHubError) return err.statusCode === 429 || err.statusCode >= 500;
  return true;
}

/**
 * Is the link still vouched for? Re-checked at most daily through the
 * linker's own GitHub connection: they must still push to the repository
 * and still own or administer the project. A link that fails is turned
 * off, but only on a definite answer: a GitHub outage or rate limit at the
 * moment of checking keeps it (and it's checked again on the next PR).
 */
async function stillVerified(
  project: { id: string; repoSource: RepoSource | null },
  pr: { owner: string; repo: string },
  now = Date.now(),
): Promise<boolean> {
  const source = project.repoSource;
  if (!source?.host) return false;
  // A map of several repositories: only those the linker could push to are checked
  const isSet = !!source.repos?.length;
  const prRepo = `${pr.owner}/${pr.repo}`.toLowerCase();
  if (isSet && !source.pushRepos?.some((r) => r.toLowerCase() === prRepo)) return false;
  if (source.verifiedAt && now - Date.parse(source.verifiedAt) < REVERIFY_AFTER_MS) return true;
  const [owner, repo] = isSet ? [pr.owner, pr.repo] : [source.owner, source.repo];
  let ok = false;
  try {
    const linker = source.generatedBy;
    const role = linker ? await checkProjectAccess(project.id, linker) : null;
    if (linker && source.connectionId && owner && repo && (role === 'owner' || role === 'admin')) {
      const token = await getDecryptedToken(source.connectionId, linker);
      ok = !!(await repoAccess(token.accessToken, owner, repo, token.enterpriseUrl))?.push;
    }
  } catch (err) {
    if (isTransientFailure(err)) {
      console.warn(`[pr-checks] couldn't re-verify ${project.id}'s repository link now:`, err);
      return true;
    }
    ok = false;
  }
  const { host: _host, verifiedAt: _verifiedAt, ...rest } = source;
  let next: RepoSource;
  if (ok) {
    next = { ...source, verifiedAt: new Date(now).toISOString() };
  } else if (isSet) {
    // That repository's pull requests aren't checked any more; the others' still are
    const pushRepos = (source.pushRepos ?? []).filter((r) => r.toLowerCase() !== prRepo);
    next = pushRepos.length ? { ...source, pushRepos } : { ...rest, pushRepos };
  } else {
    next = rest;
  }
  await db.update(projects).set({ repoSource: next }).where(eq(projects.id, project.id));
  return ok;
}

async function readAll(paths: string[], read: (path: string) => Promise<string | undefined>) {
  const out = new Map<string, string>();
  // A few at a time: kind to GitHub's rate limits, quick for typical repos
  for (let i = 0; i < paths.length; i += 8) {
    const batch = paths.slice(i, i + 8);
    const contents = await Promise.all(batch.map(read));
    batch.forEach((p, j) => {
      if (contents[j] !== undefined) out.set(p, contents[j]!);
    });
  }
  return out;
}

/** Source files compared one by one at most; a PR changing more has its services read. */
const MAX_COMPARED = 30;

/**
 * Could the repository's services use a message broker, going by the map's
 * model of it? (One that starts to changes its build files.)
 */
export function mayUseBrokers(source: unknown, repo: string): boolean {
  const { model, repoModels } = (source ?? {}) as {
    model?: RepoModel;
    repoModels?: Record<string, RepoModel>;
  };
  const own = Object.entries(repoModels ?? {}).find(
    ([name]) => name.toLowerCase() === repo.toLowerCase(),
  )?.[1];
  const resources = (own ?? model)?.resources;
  return !resources || resources.some((r) => r.kind === 'queue' || SOURCE_BROKERS.has(r.id));
}

/** Does a PR change which topics or queues the code names? */
export async function messagingAffected(
  changes: PrFileChange[],
  atBase: (path: string) => Promise<string | undefined>,
  atHead: (path: string) => Promise<string | undefined>,
): Promise<boolean> {
  const touched = sourcesTouched(changes);
  if (touched.length === 0) return false;
  // The repository may ask for its code not to be read
  const rules = await Promise.all(RULES_FILES.flatMap((f) => [atBase(f), atHead(f)]));
  if (rules.some((text) => text && parseRules(text).rules.source === false)) return false;
  if (touched.length > MAX_COMPARED) return true;
  const was = (c: PrFileChange) =>
    c.status === 'added' ? null : (c.previous_filename ?? c.filename);
  const [before, after] = await Promise.all([
    readAll(
      touched.flatMap((c) => was(c) ?? []),
      atBase,
    ),
    readAll(
      touched.filter((c) => c.status !== 'removed').map((c) => c.filename),
      atHead,
    ),
  ]);
  return touched.some((c) =>
    messagingChanged(c.filename, before.get(was(c) ?? '') ?? '', after.get(c.filename) ?? ''),
  );
}

export async function checkPullRequest(
  event: PullRequestEvent,
  deps: {
    cfg: GitHubAppConfig;
    documents: Map<string, Document>;
    signal: (projectId: string) => void;
    client?: InstallationClient;
  },
): Promise<{ commented: 'created' | 'updated' | 'skipped'; projects: number }> {
  const owner = event.repository.owner.login;
  const repo = event.repository.name;
  const pr = event.pull_request;
  const linked = [];
  for (const project of await projectsForRepo(deps.cfg.webUrl, owner, repo)) {
    if (await stillVerified(project, { owner, repo })) linked.push(project);
  }
  if (linked.length === 0 || !event.installation) return { commented: 'skipped', projects: 0 };

  const gh = deps.client ?? installationClient(deps.cfg, event.installation.id);
  const changes = await gh.pullRequestFiles(owner, repo, pr.number);

  let drift: ReturnType<typeof architectureDrift> = [];
  let models: ReturnType<typeof pullRequestModels> | null = null;
  let rulesProblems: string[] = [];
  const at = (sha: string) => (p: string) => gh.content(owner, repo, p, sha);
  const messaging =
    linked.some((p) => mayUseBrokers(p.repoSource, `${owner}/${repo}`)) &&
    (await messagingAffected(changes, at(pr.base.sha), at(pr.head.sha)));
  if (messaging || affectsStructure(changes)) {
    const baseFiles = await gh.tree(owner, repo, pr.base.sha);
    const toRead = manifestsToRead(baseFiles, changes);
    const [base, head] = await Promise.all([
      readAll(toRead.base, at(pr.base.sha)),
      readAll(toRead.changed, at(pr.head.sha)),
    ]);
    const input = { repoName: repo, owner, baseFiles, changes, base, head };
    let sources: string[] | undefined;
    if (messaging || changesManifests(changes)) {
      sources = pullRequestSources(input);
      const existing = new Set(baseFiles);
      const changed = new Set(changes.filter((c) => c.status !== 'removed').map((c) => c.filename));
      const [was, is] = await Promise.all([
        readAll(
          sources.filter((p) => existing.has(p)),
          at(pr.base.sha),
        ),
        readAll(
          sources.filter((p) => changed.has(p)),
          at(pr.head.sha),
        ),
      ]);
      for (const [p, text] of was) base.set(p, text);
      for (const [p, text] of is) head.set(p, text);
    }
    models = pullRequestModels({ ...input, sources });
    rulesProblems = rulesProblemsAtHead(input);
    drift = diffModels(models.before, models.after);
  }

  const impacts = [];
  const proposals = new Map<string, string>();
  for (const project of linked) {
    // One map's trouble (say, a full review queue) must not stop the others
    try {
      const scene = await loadProjectScene(project, deps.documents);
      const model = buildProjectModel(scene, await loadStoredModel(project.id), {
        repo: `${owner}/${repo}`,
      });
      const impact = impactOnProject({
        project: { id: project.id, name: project.name },
        scene,
        changes,
        // A map of several repositories: this one's change among the others
        drift:
          (models &&
            repoSetDrift(
              project.repoSource as Parameters<typeof repoSetDrift>[0],
              `${owner}/${repo}`,
              models,
            )) ??
          drift,
        source: prSource({ repo: `${owner}/${repo}`, number: pr.number, title: pr.title }),
        model,
      });
      impacts.push(impact);

      // One pending proposal per PR and project: a new push replaces it
      const replaced = await db
        .update(diagramProposals)
        .set({ status: 'dismissed', resolvedAt: new Date() })
        .where(
          and(
            eq(diagramProposals.projectId, project.id),
            eq(diagramProposals.sourceUrl, pr.html_url),
            eq(diagramProposals.status, 'pending'),
          ),
        )
        .returning({ id: diagramProposals.id });
      if (impact.proposal) {
        const { id } = await createProposal({
          projectId: project.id,
          diagramId: impact.proposal.diagramId,
          authorId: null,
          source: 'pull_request',
          sourceLabel: `${owner}/${repo}#${pr.number}`,
          sourceUrl: pr.html_url,
          description: impact.proposal.built.description,
          changes: impact.proposal.built.changes,
          connections: impact.proposal.built.connections,
        });
        proposals.set(project.id, id);
      }
      if (impact.proposal || replaced.length > 0) deps.signal(project.id);
    } catch (err) {
      console.error(
        `[pr-checks] ${owner}/${repo}#${pr.number}: project ${project.id} failed:`,
        err,
      );
      reportError(err, { route: 'github-app:pull_request' });
    }
  }

  const body = renderPrComment({
    impacts,
    headSha: pr.head.sha,
    appUrl: config.appUrl,
    proposals,
    rulesProblems,
  });
  // The check is extra: if GitHub refuses it, the comment still goes out
  await reportCheck(gh, {
    owner,
    repo,
    headSha: pr.head.sha,
    impacts,
    proposals,
    body,
    rulesProblems: rulesProblems.length,
  }).catch((err) => {
    console.error(`[pr-checks] ${owner}/${repo}#${pr.number}: check run failed:`, err);
    reportError(err, { route: 'github-app:check-run' });
  });
  // Only ever edit our own comment (a marker in someone else's means nothing)
  const ourLogin = deps.cfg.slug ? `${deps.cfg.slug}[bot]` : null;
  const existing = (await gh.comments(owner, repo, pr.number)).find(
    (c) =>
      c.user?.type === 'Bot' &&
      (!ourLogin || c.user.login === ourLogin) &&
      c.body.includes(COMMENT_MARKER),
  );
  if (existing) {
    if (existing.body !== body) await gh.updateComment(owner, repo, existing.id, body);
    return { commented: 'updated', projects: linked.length };
  }
  if (!hasNews(impacts) && rulesProblems.length === 0) {
    return { commented: 'skipped', projects: linked.length };
  }
  await gh.createComment(owner, repo, pr.number, body);
  return { commented: 'created', projects: linked.length };
}

const CHECK_NAME = 'MavisDraw architecture map';
/** GitHub's limit on a check run's summary and text. */
const MAX_CHECK_TEXT = 60_000;
/** Installations that haven't granted "checks: write" (warned about once). */
const checksRefused = new Set<string>();

/**
 * The result as a check on the commit (besides the comment): green when the
 * map already shows what the PR changes, neutral (never failing: it's not a
 * gate) when the map is behind, with a link to the proposed update.
 */
export async function reportCheck(
  gh: InstallationClient,
  input: {
    owner: string;
    repo: string;
    headSha: string;
    impacts: ProjectImpact[];
    proposals: Map<string, string>;
    body: string;
    /** Rules skipped in the topology file the PR changes. */
    rulesProblems?: number;
  },
): Promise<void> {
  const behind = input.impacts.flatMap((i) => i.changes.filter((c) => !c.onMap));
  const skipped = input.rulesProblems ?? 0;
  const withProposal = input.impacts.find((i) => input.proposals.has(i.project.id));
  const first = withProposal ?? input.impacts[0];
  const detailsUrl = first
    ? `${config.appUrl}/p/${encodeURIComponent(first.project.id)}${withProposal ? '?proposals=open' : ''}`
    : config.appUrl;
  const title = [
    behind.length === 0
      ? 'The map is up to date'
      : `${behind.length} architecture ${behind.length === 1 ? 'change isn’t' : 'changes aren’t'} on the map yet`,
    skipped > 0 &&
      `${skipped} ${skipped === 1 ? 'rule' : 'rules'} in .mavisdraw/topology.yml skipped`,
  ]
    .filter(Boolean)
    .join('; ');
  try {
    await gh.createCheckRun(input.owner, input.repo, {
      name: CHECK_NAME,
      head_sha: input.headSha,
      status: 'completed',
      conclusion: behind.length === 0 && skipped === 0 ? 'success' : 'neutral',
      details_url: detailsUrl,
      output: { title, summary: input.body.slice(0, MAX_CHECK_TEXT) },
    });
  } catch (err) {
    // Installed before checks were asked for: the comment still works
    if (err instanceof GitHubApiError && err.status === 403) {
      const key = `${input.owner}/${input.repo}`.toLowerCase();
      if (!checksRefused.has(key)) {
        checksRefused.add(key);
        console.warn(
          `[pr-checks] ${key}: no permission to add checks; accept the app's new "Checks" permission in GitHub`,
        );
      }
      return;
    }
    throw err;
  }
}

/** Pushes in quick succession: check each PR one run at a time, in order. */
const queues = new Map<string, Promise<unknown>>();

export function enqueuePullRequestCheck(
  event: PullRequestEvent,
  deps: Parameters<typeof checkPullRequest>[1],
  log: { error: (obj: unknown, msg: string) => void },
): Promise<void> {
  const key = `${event.repository.full_name.toLowerCase()}#${event.pull_request.number}`;
  const run = (queues.get(key) ?? Promise.resolve())
    .catch(() => undefined)
    .then(() => checkPullRequest(event, deps))
    .then(() => undefined)
    .catch((err) => {
      log.error({ err, pr: key }, 'Pull request check failed');
      reportError(err, { route: 'github-app:pull_request' });
    })
    .finally(() => {
      if (queues.get(key) === run) queues.delete(key);
    });
  queues.set(key, run);
  return run;
}
