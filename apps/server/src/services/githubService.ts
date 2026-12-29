import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { nanoid } from 'nanoid';
import { config, originOf, type Config } from '../config.js';
import { eq, and, isNull } from 'drizzle-orm';
import { manifestsInOrder } from '@mavisdraw/compat/repo';
import { db } from '../db/client.js';
import { githubConnections } from '../db/schema.js';
import { encrypt, decrypt } from '../utils/encryption.js';

// ── Configuration ───────────────────────────────────────────

const DEFAULT_API_URL = 'https://api.github.com';

export interface ResolvedHost {
  /** Web origin for OAuth (https://github.com or the enterprise origin). */
  authUrl: string;
  /** REST API base. */
  apiUrl: string;
  clientId: string;
  clientSecret: string;
  /** null for github.com. */
  enterpriseUrl: string | null;
}

/**
 * Which GitHub to talk to. Only github.com and the one GitHub Enterprise
 * server configured on this instance are allowed: the URL comes from the
 * client, and the OAuth client secret (and users' tokens) are sent to it, so
 * an arbitrary URL would hand them to whoever runs that host (and let the
 * server be pointed at internal addresses).
 */
export function resolveGitHubHost(
  enterpriseUrl?: string | null,
  github: Config['github'] = config.github,
): ResolvedHost {
  if (!enterpriseUrl) {
    return {
      authUrl: github.cloud.url,
      apiUrl: DEFAULT_API_URL,
      clientId: github.cloud.clientId,
      clientSecret: github.cloud.clientSecret,
      enterpriseUrl: null,
    };
  }
  const origin = originOf(enterpriseUrl);
  if (!origin || !github.enterprise || origin !== github.enterprise.url) {
    throw new GitHubError(
      'That GitHub Enterprise server is not enabled on this MavisDraw instance',
      400,
    );
  }
  return {
    authUrl: origin,
    apiUrl: `${origin}/api/v3`,
    clientId: github.enterprise.clientId,
    clientSecret: github.enterprise.clientSecret,
    enterpriseUrl: origin,
  };
}

export interface GitHubHost {
  /** "GitHub", or the address of the company's own server. */
  name: string;
  /** What /authorize wants for it (null: github.com). */
  enterpriseUrl: string | null;
}

/** The GitHubs an account can be connected on here: those with an OAuth app set up. */
export function gitHubHosts(github: Config['github'] = config.github): GitHubHost[] {
  const hosts: GitHubHost[] = [];
  if (github.cloud.clientId) hosts.push({ name: 'GitHub', enterpriseUrl: null });
  if (github.enterprise?.clientId) {
    const { url } = github.enterprise;
    hosts.push({ name: new URL(url).host, enterpriseUrl: url });
  }
  return hosts;
}

// ── OAuth state ─────────────────────────────────────────────

const STATE_TTL_MS = 10 * 60 * 1000;

function stateKey(secret: string): Buffer {
  return createHash('sha256').update(`github-oauth-state:${secret}`).digest();
}

/**
 * The OAuth `state`: who started the flow, against which host, until when,
 * signed. The callback must present it, so a code can't be injected into
 * someone else's session (login CSRF) and the host can't be swapped.
 */
export function createOAuthState(
  userId: string,
  enterpriseUrl: string | null,
  now = Date.now(),
  secret = config.jwtSecret,
): string {
  const payload = Buffer.from(
    JSON.stringify({ u: userId, e: enterpriseUrl, x: now + STATE_TTL_MS, n: nanoid(8) }),
  ).toString('base64url');
  const sig = createHmac('sha256', stateKey(secret)).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

/** Check a returned state; gives back the host the flow was started for. */
export function verifyOAuthState(
  state: string,
  userId: string,
  now = Date.now(),
  secret = config.jwtSecret,
): { enterpriseUrl: string | null } {
  const [payload, sig] = state.split('.');
  if (!payload || !sig) throw new GitHubError('Invalid OAuth state', 400);
  const expected = createHmac('sha256', stateKey(secret)).update(payload).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new GitHubError('Invalid OAuth state', 400);
  }
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
    u: string;
    e: string | null;
    x: number;
  };
  if (data.u !== userId)
    throw new GitHubError('This GitHub authorization was started by another account', 400);
  if (data.x < now)
    throw new GitHubError('The GitHub authorization took too long; please try again', 400);
  return { enterpriseUrl: data.e };
}

// ── Types ───────────────────────────────────────────────────

export interface GitHubUser {
  id: number;
  login: string;
  name: string | null;
  avatar_url: string;
}

export interface GitHubRepo {
  id: number;
  full_name: string;
  name: string;
  owner: { login: string };
  description: string | null;
  private: boolean;
  default_branch: string;
  html_url: string;
  language: string | null;
  updated_at: string;
}

export interface TreeEntry {
  path: string;
  mode: string;
  type: 'blob' | 'tree';
  sha: string;
  size?: number;
}

export interface GitHubBranch {
  name: string;
  commit: { sha: string };
  protected: boolean;
}

export interface GitHubConnection {
  id: string;
  githubUsername: string;
  enterpriseUrl: string | null;
  createdAt: string;
}

// ── Error ───────────────────────────────────────────────────

export class GitHubError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

// ── OAuth Flow ──────────────────────────────────────────────

export function getAuthorizeUrl(
  redirectUri: string,
  userId: string,
  enterpriseUrl?: string | null,
): string {
  const host = resolveGitHubHost(enterpriseUrl);
  if (!host.clientId) {
    throw new GitHubError('GitHub OAuth is not configured', 500);
  }
  const params = new URLSearchParams({
    client_id: host.clientId,
    redirect_uri: redirectUri,
    scope: 'repo read:user',
    state: createOAuthState(userId, host.enterpriseUrl),
  });
  return `${host.authUrl}/login/oauth/authorize?${params}`;
}

export async function exchangeCodeForToken(
  code: string,
  redirectUri: string,
  enterpriseUrl?: string | null,
): Promise<{ accessToken: string; scope: string }> {
  const host = resolveGitHubHost(enterpriseUrl);
  const response = await fetch(`${host.authUrl}/login/oauth/access_token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      client_id: host.clientId,
      client_secret: host.clientSecret,
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!response.ok) {
    throw new GitHubError('Failed to exchange code for token', 502);
  }

  const data = (await response.json()) as {
    access_token?: string;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (data.error || !data.access_token) {
    throw new GitHubError(data.error_description ?? 'OAuth token exchange failed', 400);
  }

  return { accessToken: data.access_token, scope: data.scope ?? '' };
}

// ── GitHub API Calls ────────────────────────────────────────

async function githubFetch<T>(
  path: string,
  accessToken: string,
  enterpriseUrl?: string | null,
  init: { method?: string; body?: unknown; accept?: string } = {},
): Promise<T> {
  const baseUrl = resolveGitHubHost(enterpriseUrl).apiUrl;
  const response = await fetch(`${baseUrl}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: init.accept ?? 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });

  if (!response.ok) throw githubErrorFor(response.status, response.headers);

  return response.json() as Promise<T>;
}

/**
 * What a failed GitHub response means. GitHub also answers 403 when it's
 * rate-limiting (with no requests left, or a Retry-After): that's 429 here,
 * so "no access" and "try again later" aren't confused.
 */
export function githubErrorFor(
  status: number,
  headers: { get(name: string): string | null },
): GitHubError {
  if (status === 401) return new GitHubError('GitHub token is invalid or expired', 401);
  if (status === 404) return new GitHubError('GitHub resource not found', 404);
  const limited =
    status === 429 ||
    (status === 403 &&
      (headers.get('x-ratelimit-remaining') === '0' || headers.get('retry-after') !== null));
  if (limited) return new GitHubError('GitHub rate limit exceeded: try again later', 429);
  if (status === 403) return new GitHubError('GitHub access denied', 403);
  return new GitHubError(`GitHub API error: ${status}`, 502);
}

/**
 * What this token may do on a repository: null when it can't see it at
 * all. Reading proves little (anyone can read a public repository); push
 * access is what it takes to speak for a repository, e.g. to have its pull
 * requests checked against a map.
 */
export async function repoAccess(
  accessToken: string,
  owner: string,
  repo: string,
  enterpriseUrl?: string | null,
): Promise<{ push: boolean } | null> {
  try {
    const info = await githubFetch<{
      permissions?: { admin?: boolean; maintain?: boolean; push?: boolean };
    }>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      accessToken,
      enterpriseUrl,
    );
    const p = info.permissions ?? {};
    return { push: !!(p.push || p.maintain || p.admin) };
  } catch (err) {
    if (err instanceof GitHubError && (err.statusCode === 404 || err.statusCode === 403)) {
      return null;
    }
    throw err;
  }
}

export async function getGitHubUser(
  accessToken: string,
  enterpriseUrl?: string | null,
): Promise<GitHubUser> {
  return githubFetch<GitHubUser>('/user', accessToken, enterpriseUrl);
}

export async function listRepos(
  accessToken: string,
  page = 1,
  perPage = 30,
  enterpriseUrl?: string | null,
): Promise<GitHubRepo[]> {
  return githubFetch<GitHubRepo[]>(
    `/user/repos?sort=updated&per_page=${perPage}&page=${page}&type=all`,
    accessToken,
    enterpriseUrl,
  );
}

export async function getRepoBranches(
  accessToken: string,
  owner: string,
  repo: string,
  enterpriseUrl?: string | null,
): Promise<GitHubBranch[]> {
  return githubFetch<GitHubBranch[]>(
    `/repos/${owner}/${repo}/branches?per_page=100`,
    accessToken,
    enterpriseUrl,
  );
}

/**
 * A file path inside a repository as it goes into a GitHub API URL: each
 * segment encoded, and `.` or `..` refused. Paths can come from an AI
 * assistant reading the repository; unencoded, `../../../repos/other/x` would
 * be resolved by the URL parser into a call about some other repository with
 * the person's token.
 */
export function repoPathForUrl(path: string): string {
  const segments = path.split('/').filter((s) => s !== '');
  if (segments.some((s) => s === '.' || s === '..')) {
    throw new GitHubError(`Not a path inside the repository: ${path}`, 400);
  }
  return segments.map(encodeURIComponent).join('/');
}

/** A repository's API path; "." or ".." as a name would be resolved away by the URL parser. */
function repoUrl(owner: string, repo: string): string {
  if ([owner, repo].some((n) => n === '' || n === '.' || n === '..')) {
    throw new GitHubError(`Not a repository: ${owner}/${repo}`, 400);
  }
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

export async function getRepoTree(
  accessToken: string,
  owner: string,
  repo: string,
  ref = 'HEAD',
  path = '',
  enterpriseUrl?: string | null,
): Promise<TreeEntry[]> {
  // Use contents API for path-based browsing (simpler, supports nested paths)
  const inside = repoPathForUrl(path);
  const apiPath = `${repoUrl(owner, repo)}/contents${inside ? `/${inside}` : ''}?ref=${encodeURIComponent(ref)}`;

  const result = await githubFetch<
    Array<{ name: string; path: string; type: string; sha: string; size?: number }>
  >(apiPath, accessToken, enterpriseUrl);

  return result.map((item) => ({
    path: item.path,
    mode: item.type === 'dir' ? '040000' : '100644',
    type: (item.type === 'dir' ? 'tree' : 'blob') as 'tree' | 'blob',
    sha: item.sha,
    size: item.size,
  }));
}

export async function getFileContent(
  accessToken: string,
  owner: string,
  repo: string,
  path: string,
  ref = 'HEAD',
  enterpriseUrl?: string | null,
): Promise<{ content: string; encoding: string; size: number }> {
  const result = await githubFetch<{
    content: string;
    encoding: string;
    size: number;
  }>(
    `${repoUrl(owner, repo)}/contents/${repoPathForUrl(path)}?ref=${encodeURIComponent(ref)}`,
    accessToken,
    enterpriseUrl,
  );

  if (result.encoding === 'base64') {
    return {
      content: Buffer.from(result.content, 'base64').toString('utf-8'),
      encoding: 'utf-8',
      size: result.size,
    };
  }

  return result;
}

// ── Reading across repositories (the architecture investigation) ──────

/** Every file path in a repository at a ref (one call; GitHub stops at ~100k entries). */
export async function getFileList(
  accessToken: string,
  owner: string,
  repo: string,
  ref = 'HEAD',
  enterpriseUrl?: string | null,
): Promise<{ files: string[]; truncated: boolean }> {
  const tree = await githubFetch<{
    tree: Array<{ path: string; type: string }>;
    truncated: boolean;
  }>(
    `${repoUrl(owner, repo)}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
    accessToken,
    enterpriseUrl,
  );
  return {
    files: tree.tree.filter((e) => e.type === 'blob').map((e) => e.path),
    truncated: tree.truncated,
  };
}

export interface CodeSearchHit {
  repository: string;
  path: string;
  /** Matching snippets GitHub returns (a few lines each). */
  fragments: string[];
}

/**
 * GitHub code search (default branches only). `query` must already carry
 * its scope (repo:/org:/user: qualifiers): callers decide where to look.
 */
export async function searchCode(
  accessToken: string,
  query: string,
  enterpriseUrl?: string | null,
  perPage = 20,
): Promise<CodeSearchHit[]> {
  const result = await githubFetch<{
    items: Array<{
      path: string;
      repository: { full_name: string };
      text_matches?: Array<{ fragment?: string }>;
    }>;
  }>(
    `/search/code?q=${encodeURIComponent(query)}&per_page=${perPage}`,
    accessToken,
    enterpriseUrl,
    { accept: 'application/vnd.github.text-match+json' },
  );
  return result.items.map((i) => ({
    repository: i.repository.full_name,
    path: i.path,
    fragments: (i.text_matches ?? []).map((t) => t.fragment ?? '').filter(Boolean),
  }));
}

export interface OwnerRepo {
  name: string;
  description: string | null;
  archived: boolean;
  fork: boolean;
  defaultBranch: string | null;
}

/** An organization's (or a user's) repositories, as far as the token can see. */
export async function listOwnerRepos(
  accessToken: string,
  owner: string,
  enterpriseUrl?: string | null,
  pages = 3,
): Promise<OwnerRepo[]> {
  const out: OwnerRepo[] = [];
  let base = `/orgs/${encodeURIComponent(owner)}/repos`;
  for (let page = 1; page <= pages; page++) {
    let batch: Array<{
      name: string;
      description: string | null;
      archived?: boolean;
      fork?: boolean;
      default_branch?: string;
    }>;
    try {
      batch = await githubFetch(`${base}?per_page=100&page=${page}`, accessToken, enterpriseUrl);
    } catch (err) {
      // Not an organization: a person's account
      if (
        page === 1 &&
        err instanceof GitHubError &&
        err.statusCode === 404 &&
        base.startsWith('/orgs')
      ) {
        base = `/users/${encodeURIComponent(owner)}/repos`;
        page = 0;
        continue;
      }
      throw err;
    }
    out.push(
      ...batch.map((r) => ({
        name: r.name,
        description: r.description ?? null,
        archived: !!r.archived,
        fork: !!r.fork,
        defaultBranch: r.default_branch ?? null,
      })),
    );
    if (batch.length < 100) break;
  }
  return out;
}

/** A repository's default branch and what the token may do there. */
export async function getRepoInfo(
  accessToken: string,
  owner: string,
  repo: string,
  enterpriseUrl?: string | null,
): Promise<{ defaultBranch: string; push: boolean; htmlUrl: string | null }> {
  const r = await githubFetch<{
    default_branch: string;
    html_url?: string;
    permissions?: { push?: boolean };
  }>(repoUrl(owner, repo), accessToken, enterpriseUrl);
  return {
    defaultBranch: r.default_branch,
    push: !!r.permissions?.push,
    htmlUrl: r.html_url ?? null,
  };
}

/** A file's text and blob sha on a branch, or null when it isn't there. */
export async function getFileWithSha(
  accessToken: string,
  owner: string,
  repo: string,
  path: string,
  ref: string,
  enterpriseUrl?: string | null,
): Promise<{ content: string; sha: string } | null> {
  try {
    const r = await githubFetch<{ content: string; encoding: string; sha: string }>(
      `${repoUrl(owner, repo)}/contents/${repoPathForUrl(path)}?ref=${encodeURIComponent(ref)}`,
      accessToken,
      enterpriseUrl,
    );
    return {
      content:
        r.encoding === 'base64' ? Buffer.from(r.content, 'base64').toString('utf-8') : r.content,
      sha: r.sha,
    };
  } catch (err) {
    if (err instanceof GitHubError && err.statusCode === 404) return null;
    throw err;
  }
}

/**
 * Commit one file to a new branch off `base` and open a pull request for
 * it, with the person's own token. Returns the pull request's page.
 */
export async function openFilePullRequest(
  accessToken: string,
  owner: string,
  repo: string,
  change: {
    base: string;
    branch: string;
    path: string;
    content: string;
    /** The file's current blob sha on `base` (null: a new file). */
    sha: string | null;
    message: string;
    title: string;
    body: string;
  },
  enterpriseUrl?: string | null,
): Promise<{ url: string; number: number }> {
  const at = repoUrl(owner, repo);
  const head = await githubFetch<{ object: { sha: string } }>(
    `${at}/git/ref/heads/${repoPathForUrl(change.base)}`,
    accessToken,
    enterpriseUrl,
  );
  await githubFetch(`${at}/git/refs`, accessToken, enterpriseUrl, {
    method: 'POST',
    body: { ref: `refs/heads/${change.branch}`, sha: head.object.sha },
  });
  await githubFetch(`${at}/contents/${repoPathForUrl(change.path)}`, accessToken, enterpriseUrl, {
    method: 'PUT',
    body: {
      message: change.message,
      content: Buffer.from(change.content, 'utf-8').toString('base64'),
      branch: change.branch,
      ...(change.sha ? { sha: change.sha } : {}),
    },
  });
  const pr = await githubFetch<{ html_url: string; number: number }>(
    `${at}/pulls`,
    accessToken,
    enterpriseUrl,
    {
      method: 'POST',
      body: { title: change.title, head: change.branch, base: change.base, body: change.body },
    },
  );
  return { url: pr.html_url, number: pr.number };
}

/** Most manifest and configuration files fetched for one snapshot (each is an API call). */
const SNAPSHOT_MAX_MANIFESTS = 300;
/** And files describing interfaces and tables (OpenAPI, .proto, migrations…), after those. */
const SNAPSHOT_MAX_SCHEMA_FILES = 60;
const SNAPSHOT_MAX_FILES = 50_000;

export interface RepoSnapshotData {
  name: string;
  ref: string;
  files: string[];
  /**
   * path → contents: the manifests, files describing interfaces and tables,
   * and the code that could name a service's topics.
   */
  manifests: Record<string, string>;
  truncated: boolean;
}

/**
 * Everything the repo → map analyzer needs, in as few calls as possible:
 * the whole file tree (one recursive call) plus the contents of the
 * manifest files (package.json, workspace and compose files, go.mod...).
 */
export async function getRepoSnapshot(
  accessToken: string,
  owner: string,
  repo: string,
  ref = 'HEAD',
  isManifest: (path: string) => boolean,
  isRelevant: (path: string) => boolean,
  enterpriseUrl?: string | null,
  /** Files describing interfaces and tables, read too (fewer, and never in a manifest's place). */
  isSchema?: (path: string) => boolean,
  /** Source files to read, once the manifests say which services use a message broker. */
  sources?: (files: string[], manifests: Record<string, string>) => string[],
): Promise<RepoSnapshotData> {
  const tree = await githubFetch<{
    tree: Array<{ path: string; type: string }>;
    truncated: boolean;
  }>(
    `/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
    accessToken,
    enterpriseUrl,
  );

  const files = tree.tree
    .filter((e) => e.type === 'blob' && isRelevant(e.path))
    .map((e) => e.path)
    .slice(0, SNAPSHOT_MAX_FILES);
  const shallowFirst = (a: string, b: string) => a.split('/').length - b.split('/').length;
  const wanted = manifestsInOrder(files.filter(isManifest)).slice(0, SNAPSHOT_MAX_MANIFESTS);
  if (isSchema) {
    wanted.push(
      ...files
        .filter((f) => !isManifest(f) && isSchema(f))
        .sort(shallowFirst)
        .slice(0, SNAPSHOT_MAX_SCHEMA_FILES),
    );
  }

  const manifests: Record<string, string> = {};
  const read = async (paths: string[]) => {
    for (let i = 0; i < paths.length; i += 8) {
      const batch = paths.slice(i, i + 8);
      const results = await Promise.all(
        batch.map((path) =>
          getFileContent(accessToken, owner, repo, path, ref, enterpriseUrl)
            .then((f) => [path, f.content] as const)
            .catch((err: unknown) => {
              // Out of requests: a map with parts missing would say they're gone
              if (err instanceof GitHubError && err.statusCode === 429) throw err;
              return null;
            }),
        ),
      );
      for (const r of results) if (r) manifests[r[0]] = r[1];
    }
  };
  await read(wanted);
  if (sources) await read(sources(files, manifests));
  return {
    name: repo,
    ref,
    files,
    manifests,
    truncated: tree.truncated || files.length >= SNAPSHOT_MAX_FILES,
  };
}

// ── Connection Management ───────────────────────────────────

export async function saveConnection(
  userId: string,
  accessToken: string,
  scope: string,
  githubUser: GitHubUser,
  enterpriseUrl?: string | null,
): Promise<GitHubConnection> {
  const encryptedToken = encrypt(accessToken);
  const id = nanoid();
  const now = new Date();

  // Upsert — if user already connected this GitHub account, update the token
  const existing = await db.query.githubConnections.findFirst({
    where: and(
      eq(githubConnections.userId, userId),
      eq(githubConnections.githubUserId, String(githubUser.id)),
      // (Two GitHubs number their people separately: the same number on
      // another host is another account, whose token must not go to this one)
      enterpriseUrl
        ? eq(githubConnections.enterpriseUrl, enterpriseUrl)
        : isNull(githubConnections.enterpriseUrl),
    ),
  });

  if (existing) {
    await db
      .update(githubConnections)
      .set({
        accessToken: encryptedToken,
        scope,
        githubUsername: githubUser.login,
        updatedAt: now,
      })
      .where(eq(githubConnections.id, existing.id));

    return {
      id: existing.id,
      githubUsername: githubUser.login,
      enterpriseUrl: existing.enterpriseUrl,
      createdAt: existing.createdAt.toISOString(),
    };
  }

  const [conn] = await db
    .insert(githubConnections)
    .values({
      id,
      userId,
      githubUserId: String(githubUser.id),
      githubUsername: githubUser.login,
      accessToken: encryptedToken,
      scope,
      enterpriseUrl: enterpriseUrl ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return {
    id: conn.id,
    githubUsername: conn.githubUsername,
    enterpriseUrl: conn.enterpriseUrl,
    createdAt: conn.createdAt.toISOString(),
  };
}

export async function getConnectionsForUser(userId: string): Promise<GitHubConnection[]> {
  const connections = await db.query.githubConnections.findMany({
    where: eq(githubConnections.userId, userId),
  });

  return connections.map((c) => ({
    id: c.id,
    githubUsername: c.githubUsername,
    enterpriseUrl: c.enterpriseUrl,
    createdAt: c.createdAt.toISOString(),
  }));
}

export async function getDecryptedToken(
  connectionId: string,
  userId: string,
): Promise<{ accessToken: string; enterpriseUrl: string | null }> {
  const conn = await db.query.githubConnections.findFirst({
    where: and(eq(githubConnections.id, connectionId), eq(githubConnections.userId, userId)),
  });

  if (!conn) {
    throw new GitHubError('GitHub connection not found', 404);
  }

  return {
    accessToken: decrypt(conn.accessToken),
    enterpriseUrl: conn.enterpriseUrl,
  };
}

/**
 * The person's own token for a GitHub host (github.com, or this server's one
 * Enterprise host), or null if they haven't connected an account there.
 */
export async function getTokenForHost(
  userId: string,
  host: string,
): Promise<{ accessToken: string; enterpriseUrl: string | null } | null> {
  const connections = await db.query.githubConnections.findMany({
    where: eq(githubConnections.userId, userId),
  });
  const conn = connections.find(
    (c) => (c.enterpriseUrl ? originOf(c.enterpriseUrl) : config.github.cloud.url) === host,
  );
  return conn
    ? { accessToken: decrypt(conn.accessToken), enterpriseUrl: conn.enterpriseUrl }
    : null;
}

export async function deleteConnection(connectionId: string, userId: string): Promise<void> {
  const result = await db
    .delete(githubConnections)
    .where(and(eq(githubConnections.id, connectionId), eq(githubConnections.userId, userId)))
    .returning();

  if (result.length === 0) {
    throw new GitHubError('GitHub connection not found', 404);
  }
}
