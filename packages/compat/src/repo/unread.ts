/**
 * What an analysis didn't get to read: files that are too big, more of them
 * than are fetched, charts and Terraform too large to work through. A check
 * mustn't call something gone when the file that showed it wasn't read.
 *
 * Kept short in the model, as paths: a file ("k8s/orders.yaml"), a folder
 * and all in it ("charts/shop/"), every file of a kind ("*.tf"), or
 * everything ("*").
 */
import type { RepoComponent, RepoModel } from './analyze.js';

export const EVERYTHING = '*';
export const MAX_UNREAD = 300;

/** As few entries as asked for: folders in place of what's in them, the deepest first. */
export function shortened(entries: Iterable<string>, most = MAX_UNREAD): string[] {
  let all = new Set(entries);
  if (all.has(EVERYTHING)) return [EVERYTHING];
  const depthOf = (e: string) => e.replace(/\/$/, '').split('/').length;
  while (all.size > most) {
    const deepest = Math.max(...Array.from(all, depthOf));
    if (deepest <= 1) return [EVERYTHING];
    all = new Set(
      Array.from(all, (e) =>
        depthOf(e) < deepest ? e : e.replace(/\/$/, '').split('/').slice(0, -1).join('/') + '/',
      ),
    );
  }
  const folders = Array.from(all).filter((e) => e.endsWith('/'));
  return Array.from(all)
    .filter((e) => !folders.some((f) => f !== e && e.startsWith(f)))
    .sort();
}

const covers = (entry: string, path: string) =>
  entry === EVERYTHING ||
  entry === path ||
  (entry.endsWith('/') && path.startsWith(entry)) ||
  (entry.startsWith('*.') && path.endsWith(entry.slice(1)));

/** Evidence kept per link: with as many as this, there may have been more. */
const EVIDENCE_KEPT = 5;

/** Whether something the code showed before, and doesn't now, may only not have been read. */
export function mayRemain(before: RepoModel, after: RepoModel) {
  const all = after.unread ?? [];
  /** What wasn't read of a component's repository (its own, in a map of several). */
  const unreadOf = (c: RepoComponent): string[] => {
    if (!c.repo) return all;
    const prefix = `${c.repo} `;
    return all.flatMap((e) => (e.startsWith(prefix) ? [e.slice(prefix.length)] : []));
  };
  const nowOf = new Map(after.components.map((c) => [c.id, c]));
  const isUnread = (c: RepoComponent, path: string) => unreadOf(c).some((e) => covers(e, path));
  /** A build file right in its folder, which says what it's called and what it depends on. */
  const buildUnread = (c: RepoComponent) =>
    unreadOf(c).some(
      (e) =>
        covers(e, c.path === '.' ? 'package.json' : `${c.path}/package.json`) ||
        (!e.endsWith('/') && (e.includes('/') ? e.slice(0, e.lastIndexOf('/')) : '.') === c.path),
    );

  return {
    component: (c: RepoComponent): boolean =>
      isUnread(c, c.path) || (!c.id.includes('#') && buildUnread(c)),

    /** A link to a resource or to another component. */
    link: (from: RepoComponent, to: RepoComponent | string): boolean => {
      const unread = unreadOf(from);
      if (unread.length === 0) return false;
      const id = typeof to === 'string' ? to : to.id;
      const evidence = (from.links ?? []).filter((l) => l.to === id).flatMap((l) => l.evidence);
      if (typeof to !== 'string' && (buildUnread(from) || buildUnread(to))) return true;
      if (evidence.length === 0) return typeof to === 'string';
      if (evidence.length >= EVIDENCE_KEPT) return true;
      const prefix = `${from.repo} `;
      const said = evidence.map((e) => (e.startsWith(prefix) ? e.slice(prefix.length) : e));
      if (said.some((e) => isUnread(from, e.split(': ')[0]))) return true;
      // The setting's still there, for a host that nothing read says what it is
      const now = nowOf.get(from.id);
      return (now?.unexplained ?? []).some((e) => said.includes(e));
    },
  };
}

/** For whoever asked for a check: that it couldn't read everything, or null when it did. */
export function describeUnread(model: RepoModel): string | null {
  if (!model.unread?.length) return null;
  const everything = model.unread.some((e) => e === EVERYTHING || e.endsWith(` ${EVERYTHING}`));
  return everything
    ? 'This code is too large to read all of, so nothing is reported as gone from it.'
    : 'Some build and deployment files were too large, or too many, to read. What only they show isn’t reported as gone.';
}
