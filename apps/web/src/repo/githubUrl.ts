import { useGitHubStore } from '../stores/githubStore';

const REPOSITORY = /^[A-Za-z0-9_.-]+$/;

/**
 * Where a repository (or a folder of it) is on GitHub, or null when the
 * names aren't ones GitHub has. `host` is an Enterprise host's address;
 * github.com without one.
 */
export function githubUrl(at: {
  owner: string;
  repo: string;
  path?: string;
  ref?: string;
  enterpriseUrl?: string | null;
}): string | null {
  const named = (s: string) => REPOSITORY.test(s) && s !== '.' && s !== '..';
  if (!named(at.owner) || !named(at.repo)) return null;
  let origin = 'https://github.com';
  if (at.enterpriseUrl) {
    try {
      const host = new URL(at.enterpriseUrl);
      if (host.protocol !== 'https:' && host.protocol !== 'http:') return null;
      origin = host.origin;
    } catch {
      return null;
    }
  }
  const home = `${origin}/${at.owner}/${at.repo}`;
  const path = (at.path ?? '').split('/').filter((p) => p && p !== '.');
  const ref = at.ref && at.ref !== 'HEAD' ? at.ref : null;
  if (path.length === 0 && !ref) return home;
  const inRepo = [...(ref ?? 'HEAD').split('/'), ...path].map(encodeURIComponent).join('/');
  return `${home}/tree/${inRepo}`;
}

/** The Enterprise host a GitHub connection is to (undefined for github.com). */
export const enterpriseOf = (connectionId: string | undefined): string | undefined =>
  useGitHubStore.getState().connections.find((c) => c.id === connectionId)?.enterpriseUrl ??
  undefined;
