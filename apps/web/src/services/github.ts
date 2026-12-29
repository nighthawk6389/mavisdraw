import { apiFetch } from './api';

// ── Types ───────────────────────────────────────────────────

export interface GitHubConnection {
  id: string;
  githubUsername: string;
  enterpriseUrl: string | null;
  createdAt: string;
}

/** A GitHub this server can connect accounts on. */
export interface GitHubHost {
  /** "GitHub", or the address of the company's own server. */
  name: string;
  enterpriseUrl: string | null;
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
  type: 'blob' | 'tree';
  sha: string;
  size?: number;
}

export interface GitHubBranch {
  name: string;
  commit: { sha: string };
  protected: boolean;
}

// ── API Functions ───────────────────────────────────────────

export async function apiGetGitHubAuthUrl(
  enterpriseUrl?: string,
): Promise<{ url: string }> {
  const params = enterpriseUrl ? `?enterpriseUrl=${encodeURIComponent(enterpriseUrl)}` : '';
  return apiFetch(`/api/github/authorize${params}`);
}

export async function apiGitHubCallback(
  code: string,
  state: string,
): Promise<{ connection: GitHubConnection }> {
  // The server reads the host from the signed state, not from the client
  return apiFetch('/api/github/callback', {
    method: 'POST',
    body: JSON.stringify({ code, state }),
  });
}

export async function apiGetGitHubStatus(): Promise<{
  connections: GitHubConnection[];
  hosts?: GitHubHost[];
}> {
  return apiFetch('/api/github/status');
}

export async function apiListGitHubRepos(
  connectionId: string,
  page = 1,
  perPage = 30,
): Promise<{ repos: GitHubRepo[] }> {
  return apiFetch(`/api/github/repos?connectionId=${connectionId}&page=${page}&perPage=${perPage}`);
}

/** A page is at most this many (GitHub's own limit). */
const REPOS_A_PAGE = 100;
/** Enough for nearly everyone; past it, a repository can be named by hand. */
const REPO_PAGES = 5;

/** Every repository an account sees, last changed first. */
export async function apiListAllGitHubRepos(connectionId: string): Promise<GitHubRepo[]> {
  const all: GitHubRepo[] = [];
  for (let page = 1; page <= REPO_PAGES; page++) {
    const { repos } = await apiListGitHubRepos(connectionId, page, REPOS_A_PAGE);
    all.push(...repos);
    if (repos.length < REPOS_A_PAGE) break;
  }
  return all;
}

export async function apiGetRepoBranches(
  connectionId: string,
  owner: string,
  repo: string,
): Promise<{ branches: GitHubBranch[] }> {
  return apiFetch(
    `/api/github/repos/${owner}/${repo}/branches?connectionId=${connectionId}`,
  );
}

export async function apiGetRepoTree(
  connectionId: string,
  owner: string,
  repo: string,
  path = '',
  ref = 'HEAD',
): Promise<{ entries: TreeEntry[] }> {
  const params = new URLSearchParams({ connectionId, path, ref });
  return apiFetch(`/api/github/repos/${owner}/${repo}/tree?${params}`);
}

export async function apiGetFileContent(
  connectionId: string,
  owner: string,
  repo: string,
  path: string,
  ref = 'HEAD',
): Promise<{ content: string; encoding: string; size: number }> {
  const params = new URLSearchParams({ connectionId, path, ref });
  return apiFetch(`/api/github/repos/${owner}/${repo}/contents?${params}`);
}

export async function apiDisconnectGitHub(connectionId: string): Promise<void> {
  await apiFetch(`/api/github/connections/${connectionId}`, {
    method: 'DELETE',
  });
}
