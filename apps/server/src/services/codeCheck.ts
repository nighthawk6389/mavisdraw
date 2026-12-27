import { z } from 'zod';
import {
  describeUnread,
  diffModels,
  driftEvidence,
  repoShortName,
  type DriftChange,
  type RepoModel,
} from '@mavisdraw/compat/repo';
import type { MavisDrawScene, ProjectModel } from '@mavisdraw/types';
import type { RepoSource } from '../db/schema.js';
import { impactOnProject, repoSetDrift, type ProjectImpact } from './prDrift.js';

/**
 * A checkout checked against its map: what changed in the architecture since
 * the map was made from the code, whether the map shows each change yet, and
 * the update that would bring it in line. What a pull request check does,
 * for work on someone's computer (the check-map skill, through MCP's
 * check_code). The checkout's model comes from the skill's script; the
 * comparison and the proposal are made here, the same way as everywhere.
 */

/** What the check-map skill's script sends this version of the server. */
export const CHECK_FORMATS = [1];

const id = z.string().min(1).max(300);
const LINK_HOW = ['reads-writes', 'caches', 'publishes', 'consumes', 'uses', 'calls'] as const;

/** The analyzer's RepoModel (@mavisdraw/compat), bounded: it comes from an agent. */
export const repoModelSchema = z
  .object({
    name: z.string().max(200),
    components: z
      .array(
        z
          .object({
            id,
            name: z.string().min(1).max(200),
            path: z.string().max(300),
            kind: z.enum(['app', 'library']),
            description: z.string().max(1000).nullable().default(null),
            modules: z
              .array(z.object({ name: z.string().max(200), files: z.number().int().min(0) }))
              .max(200)
              .default([]),
            dependsOn: z.array(id).max(500).default([]),
            uses: z.array(id).max(500).default([]),
            links: z
              .array(
                z.object({
                  to: id,
                  how: z.enum(LINK_HOW),
                  evidence: z.array(z.string().max(300)).max(20).default([]),
                }),
              )
              .max(500)
              .optional(),
            repo: z.string().max(200).optional(),
            unread: z.boolean().optional(),
            unexplained: z.array(z.string().max(700)).max(2000).optional(),
          })
          .passthrough(),
      )
      .max(2000),
    resources: z
      .array(
        z
          .object({
            id,
            name: z.string().min(1).max(200),
            kind: z.enum(['datastore', 'cache', 'queue', 'external']),
            technology: z.string().max(100).optional(),
            detail: z.enum(['database', 'topic', 'queue']).optional(),
            on: z.string().max(200).optional(),
          })
          .passthrough(),
      )
      .max(2000),
    unread: z.array(z.string().max(1000)).max(1000).optional(),
    provides: z
      .object({
        packages: z.array(z.object({ name: z.string().max(300), component: id })).max(500),
        hosts: z.array(z.object({ name: z.string().max(300), component: id })).max(500),
        images: z.array(z.object({ name: z.string().max(300), component: id })).max(500),
      })
      .optional(),
    refers: z
      .object({
        hosts: z
          .array(
            z.object({
              host: z.string().max(300),
              component: id,
              setting: z.string().max(300),
              where: z.string().max(300),
              image: z.string().max(300).optional(),
            }),
          )
          .max(500),
        packages: z
          .array(z.object({ name: z.string().max(300), component: id, where: z.string().max(300) }))
          .max(500),
      })
      .optional(),
  })
  .passthrough();

/** A problem the agent can do something about (said as it is). */
export class CodeCheckError extends Error {}

export interface CodeCheckResult {
  /** The repository checked ("owner/name"), or the folder the map was made from. */
  repo: string;
  /** What the map was made from, and when. */
  baseline: { label: string; generatedAt: string };
  /** Said when the checkout isn't quite what the map was made from (a fork). */
  note: string | null;
  drift: DriftChange[];
  /** Each change, and whether the map shows it; the update it needs. */
  impact: ProjectImpact;
  /** Where the code says so, per change (parallel to impact.changes). */
  evidence: string[][];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Which repository of a map of several this checkout is. */
function memberOf(source: RepoSource, checkout: { repository: string | null; model: RepoModel }) {
  const members = (source.repos ?? []).map((r) => `${r.owner}/${r.repo}`);
  const named = checkout.repository
    ? members.filter(
        (m) =>
          same(m, checkout.repository!) ||
          same(repoShortName(m), repoShortName(checkout.repository!)),
      )
    : members.filter((m) => same(repoShortName(m), checkout.model.name));
  if (named.length === 1) return named[0];
  throw new CodeCheckError(
    `This map is of several repositories (${members.join(', ')}), and ${
      checkout.repository ?? `the folder "${checkout.model.name}"`
    } ${named.length > 1 ? 'could be more than one of them' : "isn't one of them"}. Pass repository: "owner/name" for the one this checkout is.`,
  );
}

export function checkCode(input: {
  project: { id: string; name: string };
  source: RepoSource | null;
  scene: MavisDrawScene;
  model: ProjectModel;
  checkout: { repository: string | null; ref?: string | null; model: RepoModel };
  /** What the proposal says it is (the agent's words), if any. */
  description?: string;
}): CodeCheckResult {
  const { source, checkout } = input;
  if (!source?.model) {
    throw new CodeCheckError(
      `"${input.project.name}" wasn't made from code, so there's nothing to compare the checkout with. In MavisDraw, map the repository into it first (Code → Map a repository), then check again.`,
    );
  }
  let repo: string;
  let note: string | null = null;
  let drift: DriftChange[];
  if (source.repos?.length) {
    repo = memberOf(source, checkout);
    const stored = Object.entries(source.repoModels ?? {}).find(([name]) => same(name, repo))?.[1];
    if (!stored) {
      throw new CodeCheckError(
        `MavisDraw has no record of ${repo} as it was when the map was made. Map the repositories again (Code → From GitHub → Several), then check again.`,
      );
    }
    drift =
      repoSetDrift(source as Parameters<typeof repoSetDrift>[0], repo, {
        before: stored as RepoModel,
        after: checkout.model,
      }) ?? [];
  } else {
    const mapped = source.owner && source.repo ? `${source.owner}/${source.repo}` : null;
    repo = mapped ?? source.label;
    if (mapped && checkout.repository && !same(mapped, checkout.repository)) {
      // A fork (same name, someone else's) is the same code; anything else isn't
      if (!same(repoShortName(mapped), repoShortName(checkout.repository))) {
        throw new CodeCheckError(
          `"${input.project.name}" was made from ${mapped}, and this checkout is ${checkout.repository}. Check it against the map of ${checkout.repository}, or run the check in a checkout of ${mapped}.`,
        );
      }
      note = `This checkout is ${checkout.repository}; the map was made from ${mapped}.`;
    }
    drift = diffModels(source.model as RepoModel, checkout.model);
  }
  note = [note, describeUnread(checkout.model)].filter(Boolean).join(' ') || null;
  const at = checkout.ref ? ` (${checkout.ref})` : '';
  const impact = impactOnProject({
    project: input.project,
    scene: input.scene,
    changes: [],
    drift,
    source: {
      repo,
      description: input.description?.trim() || `${repo}${at}: the architecture changed`,
    },
    model: input.model,
  });
  return {
    repo,
    baseline: { label: source.label, generatedAt: source.generatedAt },
    note,
    drift,
    impact,
    evidence: drift.map(driftEvidence),
  };
}

const MAX_LISTED = 40;

/** The check as the agent reads it: what changed, what the map lacks, what to do next. */
export function describeCheck(
  result: CodeCheckResult,
  context: {
    projectName: string;
    checkout: { ref?: string | null; commit?: string | null; dirty?: boolean };
    /** "Shop Map › Platform": where the update would go. */
    level: string | null;
    canPropose: boolean;
  },
): string {
  const { checkout } = context;
  const where = [checkout.ref, checkout.commit].filter(Boolean).join(' @ ');
  const lines = [
    `Checked ${result.repo}${where ? ` at ${where}` : ''}${checkout.dirty ? ' (with uncommitted changes)' : ''} against "${context.projectName}", made from ${result.baseline.label} on ${result.baseline.generatedAt.slice(0, 10)}.`,
  ];
  if (result.note) lines.push(result.note);
  const changes = result.impact.changes.map((c, i) => ({ ...c, evidence: result.evidence[i] }));
  if (changes.length === 0) {
    lines.push('', 'Nothing in the architecture changed since the map was made from the code.');
    return lines.join('\n');
  }
  const behind = changes.filter((c) => !c.onMap);
  const shown = changes.filter((c) => c.onMap);
  if (behind.length > 0) {
    lines.push('', `Not on the map yet (${behind.length}):`);
    for (const [i, c] of behind.slice(0, MAX_LISTED).entries()) {
      const seen = c.evidence.length > 0 ? ` — seen in ${c.evidence.slice(0, 4).join('; ')}` : '';
      lines.push(`${i + 1}. ${c.text}${seen}`);
    }
    if (behind.length > MAX_LISTED) lines.push(`…and ${behind.length - MAX_LISTED} more.`);
  }
  if (shown.length > 0) {
    lines.push('', `Already on the map (${shown.length}):`);
    for (const c of shown.slice(0, 10)) lines.push(`- ${c.text}`);
    if (shown.length > 10) lines.push(`…and ${shown.length - 10} more.`);
  }
  if (behind.length === 0) {
    lines.push('', 'The map shows everything that changed in the code.');
    return lines.join('\n');
  }
  const proposal = result.impact.proposal?.built;
  if (!proposal) {
    lines.push(
      '',
      "These can't be drawn automatically (what they involve isn't on the diagram where this repository's code is drawn): use propose_update, or tell the person to draw them in MavisDraw.",
    );
    return lines.join('\n');
  }
  const added = proposal.changes.flatMap((c) => (c.action === 'add' ? [c.label] : []));
  const removed = proposal.changes.filter((c) => c.action === 'delete').length;
  const connected = proposal.connections.map(
    (c) => `${c.fromLabel} → ${c.toLabel}${c.label ? ` "${c.label}"` : ''}`,
  );
  const parts = [
    added.length > 0 && `add ${added.join(', ')}`,
    connected.length > 0 && `connect ${connected.join(', ')}`,
    removed > 0 && `remove ${removed} ${removed === 1 ? 'component' : 'components'}`,
  ].filter(Boolean);
  lines.push(
    '',
    `The update the map needs${context.level ? `, on "${context.level}"` : ''}: ${parts.join('; ')}.`,
  );
  if (context.canPropose) {
    lines.push(
      'To file it for review, call check_code again with propose: true and a description of what changed and why.',
    );
  } else {
    lines.push('This connection is read-only: tell the person, so they can update the map.');
  }
  return lines.join('\n');
}
