/**
 * A checkout on someone's computer, as the analyzer sees it: what the
 * check-map skill (plugins/mavisdraw) runs before asking MavisDraw how the
 * code differs from the map. Pure: listing and reading files is the caller's.
 */
import {
  analyzeRepoWithLeads,
  isManifest,
  isRelevantPath,
  MAX_MANIFEST_CHARS,
  rulesProblems,
  sourcesToRead,
  type RepoLead,
  type RepoModel,
  type RepoSnapshot,
} from './analyze.js';
import { isSchemaFile, MAX_SCHEMA_CHARS } from './describe.js';
import { MAX_SOURCE_CHARS } from './sources.js';

/** Bumped when what the skill sends changes shape (the server says if it can't read it). */
export const CHECK_FORMAT = 1;

/**
 * The repository a git remote points at ("owner/name"), from any of the
 * forms git accepts: https://host/owner/name(.git), git@host:owner/name.git,
 * ssh://git@host[:port]/owner/name.git. Null for anything else.
 */
export function repoFromRemote(url: string): { owner: string; repo: string } | null {
  const trimmed = url.trim();
  let path: string | null = null;
  const scp = /^[\w.-]+@[\w.-]+:(?!\/)(.+)$/.exec(trimmed);
  if (scp) path = scp[1];
  else {
    try {
      const parsed = new URL(trimmed);
      if (['https:', 'http:', 'ssh:', 'git:'].includes(parsed.protocol)) path = parsed.pathname;
    } catch {
      return null;
    }
  }
  if (!path) return null;
  const parts = path
    .replace(/\.git\/?$/, '')
    .split('/')
    .filter(Boolean);
  if (parts.length < 2) return null;
  const [owner, repo] = parts.slice(-2);
  const valid = (s: string) => /^[A-Za-z0-9_.-]+$/.test(s) && s !== '.' && s !== '..';
  return valid(owner) && valid(repo) ? { owner, repo } : null;
}

export interface LocalCheckout {
  /** The folder's name (the repository's, when there's a remote). */
  name: string;
  /** Every file in it, posix paths relative to its root (git's list: tracked and new). */
  files: string[];
  /** A file's size in bytes, or null when it's not there (deleted, not committed yet). */
  size: (path: string) => number | null;
  /** A file's text (manifests, and the code of services that use a message broker). */
  read: (path: string) => string;
  /** From `git remote get-url origin`, when there is one. */
  remote?: string | null;
  /** The branch, and the commit (short), when it's a git repository. */
  ref?: string | null;
  commit?: string | null;
  /** Uncommitted changes in it. */
  dirty?: boolean;
}

export interface CheckPayload {
  format: number;
  /** "owner/name" from the remote, or null. */
  repository: string | null;
  folder: string;
  ref: string | null;
  commit: string | null;
  dirty: boolean;
  /** What to send to MavisDraw's check_code: the architecture, never file contents. */
  model: RepoModel;
  /** What the analyzer saw but couldn't explain: for the agent to look into, here. */
  leads: RepoLead[];
  /** Rules in .mavisdraw/topology.yml that had to be skipped. */
  problems: string[];
}

/**
 * The checkout's snapshot: files the analyzer looks at that are really there,
 * and manifests (and the files describing interfaces and tables) small enough
 * to be ones. Of the code, only files that could name the topics a service
 * uses (sourcesToRead). Nothing else is read (never
 * `.env`: `isManifest` only takes example env files).
 */
export function localSnapshot(checkout: LocalCheckout): RepoSnapshot {
  const remote = checkout.remote ? repoFromRemote(checkout.remote) : null;
  const files = checkout.files
    .map((f) => f.replace(/\\/g, '/').replace(/^\.\//, ''))
    .filter((f) => f && isRelevantPath(f) && checkout.size(f) !== null);
  const present = new Set(files);
  const manifests = new Map<string, string | undefined>();
  /** The code to read, once the manifests have said whose. */
  let sources: Set<string> | null = null;
  const read = (path: string): string | undefined => {
    const limit = isManifest(path)
      ? MAX_MANIFEST_CHARS
      : isSchemaFile(path)
        ? MAX_SCHEMA_CHARS
        : sources?.has(path)
          ? MAX_SOURCE_CHARS
          : 0;
    if (!limit || !present.has(path)) return undefined;
    if (!manifests.has(path)) {
      const size = checkout.size(path);
      manifests.set(path, size !== null && size <= limit ? checkout.read(path) : undefined);
    }
    return manifests.get(path);
  };
  const snapshot = {
    name: remote?.repo ?? checkout.name,
    files,
    read,
    ...(remote ? { owner: remote.owner } : {}),
  };
  sources = new Set(sourcesToRead(snapshot));
  return snapshot;
}

/** What the skill prints: the checkout's architecture, and where it came from. */
export function checkPayload(checkout: LocalCheckout): CheckPayload {
  const remote = checkout.remote ? repoFromRemote(checkout.remote) : null;
  const snapshot = localSnapshot(checkout);
  const { model, leads } = analyzeRepoWithLeads(snapshot);
  return {
    format: CHECK_FORMAT,
    repository: remote ? `${remote.owner}/${remote.repo}` : null,
    folder: checkout.name,
    ref: checkout.ref ?? null,
    commit: checkout.commit ?? null,
    dirty: checkout.dirty ?? false,
    model,
    leads,
    problems: rulesProblems(snapshot),
  };
}
