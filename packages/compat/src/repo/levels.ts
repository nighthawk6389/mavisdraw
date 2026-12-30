import type { RepoComponent } from './analyze';

/** More boxes than this side by side are nested, by the code's own folders. */
export const MAX_SIDE_BY_SIDE = 15;
/** More than this many libraries go behind the apps that use them, on levels of their own. */
const GROUP_LIBRARIES_ABOVE = 3;
/** …but this many still go side by side, when they're all of one folder: a system's services. */
const MAX_OF_ONE_FOLDER = 35;
/** Fewer than this aren't worth a level. */
const MIN_GROUP = 3;
/** Fewer apps than this don't make a level of their own above many libraries. */
const FEW_APPS = 2;
/** How deep levels made of folders and names go. */
const MAX_NESTING = 6;

export const SHARED_GROUP = 'g_shared';

/** A level that holds components: a folder of the code, or those named alike in one. */
export interface LevelGroup {
  id: string;
  title: string;
  parent: string | null;
}

export interface Arrangement {
  /** The levels, each after the one it's in. */
  groups: LevelGroup[];
  /** Component id → the level it's on (null: the top). */
  parentOf: Map<string, string | null>;
  /** Whether it's more than apps and their shared packages. */
  nested: boolean;
}

const slug = (s: string) => s.replace(/[^A-Za-z0-9]/g, '_');

/** The folders a component is in, itself last (one from a compose file: that file's). */
function foldersOf(c: RepoComponent): string[] {
  const path = c.id.includes('#') ? c.path.replace(/(^|\/)[^/]*$/, '') : c.path;
  return path === '.' || path === '' ? [] : path.split('/');
}

/** Its name without the folder it's told apart by ("connect/api" → "api"). */
const ownName = (c: RepoComponent) => c.name.slice(c.name.lastIndexOf('/') + 1) || c.name;
const wordsOf = (c: RepoComponent) =>
  ownName(c)
    .split(/[-_.\s]+/)
    .filter(Boolean);

/** How many leading items every list starts with. */
function sharedStart(lists: string[][]): number {
  if (lists.length === 0) return 0;
  const [first, ...rest] = lists;
  let n = 0;
  while (n < first.length && rest.every((l) => l[n] === first[n])) n++;
  return n;
}

function partition<T>(items: T[], keyOf: (item: T) => string | undefined): Map<string, T[]> {
  const parts = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item) ?? '';
    const part = parts.get(key);
    if (part) part.push(item);
    else parts.set(key, [item]);
  }
  return parts;
}

/**
 * Which level each component is on. A few side by side are all at the top
 * (libraries, when there are more than a few and apps that use them, behind
 * "Shared packages"); a
 * large repository is nested the way its folders are, and a folder of very
 * many by how they're named ("auth-backend", "auth-node", "auth-react" →
 * "auth"), so no level is a wall of boxes.
 */
export function arrangeLevels(components: RepoComponent[]): Arrangement {
  const groups: LevelGroup[] = [];
  const parentOf = new Map<string, string | null>();
  const ids = new Set<string>([SHARED_GROUP]);
  const addGroup = (title: string, key: string, parent: string | null): string => {
    let id = `g_${slug(key)}`;
    while (ids.has(id)) id += '_';
    ids.add(id);
    groups.push({ id, title, parent });
    return id;
  };

  /** Puts `all` on the level `parent`, in levels of their own where there are many. */
  const arrange = (
    all: RepoComponent[],
    parent: string | null,
    key: string,
    depth: number,
    byName = false,
  ): void => {
    const place = (cs: RepoComponent[]) => cs.forEach((c) => parentOf.set(c.id, parent));
    if (all.length <= MAX_SIDE_BY_SIDE || depth >= MAX_NESTING) return place(all);

    const listOf = byName ? wordsOf : foldersOf;
    const lists = new Map(all.map((c) => [c, listOf(c)]));
    const start = sharedStart(Array.from(lists.values()).filter((l) => l.length > 0));
    // (all of one name: the last word still tells them apart)
    const parts = partition(all, (c) => lists.get(c)![start]);
    const alone: RepoComponent[] = [];
    const together: Array<[string, RepoComponent[]]> = [];
    for (const [name, part] of parts) {
      if (name && part.length >= MIN_GROUP && part.length < all.length) together.push([name, part]);
      else alone.push(...part);
    }
    // One folder that holds nearly all of them: its contents, not a box on its own
    if (together.length === 1 && alone.length < MIN_GROUP) {
      place(alone);
      return arrange(together[0][1], parent, `${key}/${together[0][0]}`, depth + 1, byName);
    }
    // (as their own folders are: those in one of its folders are further apart)
    const beside = partition(all, (c) => foldersOf(c).slice(0, -1).join('/'));
    const largest = Math.max(...Array.from(beside.values(), (part) => part.length));
    const oneFolder = together.length < 2 && largest > all.length * 0.6;
    if (all.length <= MAX_OF_ONE_FOLDER && oneFolder && !byName) return place(all);
    if (together.length === 0) return byName ? place(all) : arrange(all, parent, key, depth, true);
    // Many of one folder, side by side: by their names
    if (alone.length > MAX_SIDE_BY_SIDE && !byName) arrange(alone, parent, key, depth, true);
    else place(alone);
    for (const [name, part] of together) {
      // (as much of their names as they share: "auth-backend-module", not "auth")
      const words = byName ? sharedStart(part.map(wordsOf)) : 0;
      const title = byName ? titleOf(part[0], Math.max(words, 1)) : name;
      const within = `${key}/${title}`;
      arrange(part, addGroup(title, within, parent), within, depth + 1, byName);
    }
  };

  const apps = components.filter((c) => c.kind === 'app');
  const libraries = components.filter((c) => c.kind !== 'app');
  // (or a library or two that run, of a repository that's all libraries)
  if (
    apps.length > MAX_SIDE_BY_SIDE ||
    (apps.length <= FEW_APPS && libraries.length > MAX_SIDE_BY_SIDE)
  ) {
    arrange(components, null, '', 0);
    return { groups, parentOf, nested: groups.length > 0 };
  }
  for (const c of apps) parentOf.set(c.id, null);
  if (libraries.length <= GROUP_LIBRARIES_ABOVE) {
    for (const c of libraries) parentOf.set(c.id, null);
    return { groups, parentOf, nested: false };
  }
  arrange(libraries, SHARED_GROUP, '', 0);
  const nested = groups.length > 0;
  // A few folders of them, and not much else: those beside the apps
  const direct = libraries.filter((c) => parentOf.get(c.id) === SHARED_GROUP);
  const folders = groups.filter((g) => g.parent === SHARED_GROUP);
  if (
    direct.length <= GROUP_LIBRARIES_ABOVE &&
    folders.length > 0 &&
    apps.length + direct.length + folders.length <= MAX_SIDE_BY_SIDE
  ) {
    for (const c of direct) parentOf.set(c.id, null);
    for (const g of folders) g.parent = null;
  } else {
    groups.unshift({ id: SHARED_GROUP, title: 'Shared packages', parent: null });
  }
  return { groups, parentOf, nested };
}

/** The first `words` words of a component's name, as it's written ("auth-backend"). */
function titleOf(c: RepoComponent, words: number): string {
  const name = ownName(c);
  let title = '';
  for (const word of wordsOf(c).slice(0, words)) {
    title = name.slice(0, name.indexOf(word, title.length) + word.length);
  }
  return title;
}
