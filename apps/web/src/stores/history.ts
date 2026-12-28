import type { MavisElement } from '@mavisdraw/types';
import { KEYED_FIELDS, settledTable } from '@mavisdraw/math';

/**
 * Patch-based undo history.
 *
 * Each entry records, for every element the *local user* touched during one
 * gesture, its value before and after. Undo restores only those elements, so
 * edits made by collaborators (applied with recording suppressed) are never
 * reverted, and memory grows with what changed rather than with diagram size.
 */
export interface HistoryEntry {
  /** Value before the gesture; `undefined` means the element didn't exist. */
  before: Map<string, MavisElement | undefined>;
  /** Value after the gesture (kept current while the gesture is open). */
  after: Map<string, MavisElement | undefined>;
  /** Coalescing key: consecutive pushes with the same key share an entry. */
  key?: string;
  /** Last time this entry received a push (for coalescing windows). */
  time: number;
  /** What was selected when the change started (undo selects it again). */
  selectionBefore?: string[];
  /** What was selected when it was undone (redo selects it again). */
  selectionAfter?: string[];
}

export const MAX_HISTORY = 100;
export const COALESCE_WINDOW_MS = 1000;

export function createEntry(key?: string, time = Date.now()): HistoryEntry {
  return { before: new Map(), after: new Map(), key, time };
}

/** Ids whose element reference differs between two element maps. */
const diffs = new WeakMap<
  Map<string, MavisElement>,
  { prev: Map<string, MavisElement>; changed: readonly string[] }
>();

/**
 * Ids added, changed or removed between two element maps. Several
 * subscribers (undo history, the live room, the offline journal) need it
 * for the same update: it's worked out once per pair of maps (don't mutate
 * the result).
 */
export function diffElementMaps(
  prev: Map<string, MavisElement>,
  next: Map<string, MavisElement>,
): readonly string[] {
  const hit = diffs.get(next);
  if (hit && hit.prev === prev) return hit.changed;
  const changed: string[] = [];
  let added = 0;
  for (const [id, el] of next) {
    const before = prev.get(id);
    if (before === el) continue;
    changed.push(id);
    if (before === undefined && !prev.has(id)) added++;
  }
  // Something was removed only if next has fewer of prev's ids than prev
  if (next.size - added < prev.size) {
    for (const id of prev.keys()) {
      if (!next.has(id)) changed.push(id);
    }
  }
  diffs.set(next, { prev, changed });
  return changed;
}

/** Record one observed change into an entry. */
export function recordChange(
  entry: HistoryEntry,
  id: string,
  before: MavisElement | undefined,
  after: MavisElement | undefined,
): void {
  if (!entry.before.has(id)) entry.before.set(id, before);
  entry.after.set(id, after);
}

/**
 * Whether two property values are the same, whatever order their fields are
 * in: the database hands an object back with its fields in an order of its
 * own ({ gap, elementId } for { elementId, gap }), which isn't a change.
 */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  // (A field that's undefined is as good as absent: it isn't stored)
  return (
    Object.keys(x).every((k) => sameValue(x[k], y[k])) &&
    Object.keys(y).every((k) => k in x || y[k] === undefined)
  );
}

const IGNORED_KEYS = new Set(['version', 'updatedAt']);

/** Structural equality ignoring bookkeeping fields. */
export function sameElementContent(
  a: MavisElement | undefined,
  b: MavisElement | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (IGNORED_KEYS.has(key)) continue;
    const av = (a as unknown as Record<string, unknown>)[key];
    const bv = (b as unknown as Record<string, unknown>)[key];
    if (!sameValue(av, bv)) return false;
  }
  return true;
}

/** True when undoing the entry would not visibly change anything. */
export function isNoopEntry(entry: HistoryEntry): boolean {
  for (const [id, before] of entry.before) {
    if (!sameElementContent(before, entry.after.get(id))) return false;
  }
  return true;
}

/**
 * Write recorded values back into `next` (undo: target = before, expected =
 * after; redo: the reverse).
 *
 * It's a three-way apply per property: a property is restored only if it
 * still holds the value this user left it at. If a collaborator changed it
 * since (moved the shape you'd moved, renamed the label you'd edited),
 * their newer value is kept, so undo never silently reverts someone else's
 * work. Restored elements get a version higher than the current one so
 * collaborators and autosave treat the restore as a new edit.
 */
export function applyValues(
  next: Map<string, MavisElement>,
  target: Map<string, MavisElement | undefined>,
  expected: Map<string, MavisElement | undefined> = new Map(),
): void {
  const now = Date.now();
  for (const [id, value] of target) {
    const current = next.get(id);
    const mine = expected.get(id);

    // Undoing a creation (or redoing a discard) deletes the element. It's a
    // soft delete with a newer version, so collaborators (and any stale copy
    // of it elsewhere) see it as deleted rather than missing.
    if (value === undefined) {
      if (current && !current.isDeleted) {
        next.set(id, {
          ...current,
          isDeleted: true,
          version: current.version + 1,
          updatedAt: now,
        } as MavisElement);
      }
      continue;
    }
    // Bringing back an element that no longer exists (or was soft-deleted by
    // the undo of its creation), or a fast path when nothing else touched it
    // since: restore the whole recorded value
    if (current === undefined || mine === undefined || current === mine) {
      const version = Math.max(current?.version ?? 0, value.version) + 1;
      next.set(id, { ...value, version, updatedAt: now } as MavisElement);
      continue;
    }

    const merged = threeWay(asRecord(current), asRecord(mine), asRecord(value));
    if (!merged) continue;
    merged.version = current.version + 1;
    merged.updatedAt = now;
    // (A table's rows may be some of theirs and some of ours: as high as all of them)
    next.set(id, settledTable(merged as unknown as MavisElement));
  }
}

const asRecord = (value: unknown) => value as Record<string, unknown>;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** `cur` with what changed between `from` and `to`, but for what changed since `from`; null: nothing. */
function threeWay(
  cur: Record<string, unknown>,
  from: Record<string, unknown>,
  to: Record<string, unknown>,
): Record<string, unknown> | null {
  const merged: Record<string, unknown> = { ...cur };
  let changed = false;
  for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (IGNORED_KEYS.has(key)) continue;
    // Only properties this step actually changed…
    if (sameValue(from[key], to[key])) continue;
    // (A table's cells, rows and columns one by one: they're shared that way)
    if (KEYED_FIELDS.has(key) && [cur[key], from[key], to[key]].every(isRecord)) {
      const entries = threeWay(asRecord(cur[key]), asRecord(from[key]), asRecord(to[key]));
      if (!entries) continue;
      merged[key] = entries;
      changed = true;
      continue;
    }
    // …and only if nobody has changed them since
    if (!sameValue(cur[key], from[key])) continue;
    if (to[key] === undefined) delete merged[key];
    else merged[key] = to[key];
    changed = true;
  }
  return changed ? merged : null;
}

const BOX = ['x', 'y', 'width', 'height'] as const;

/**
 * A teammate's newer copy of an element, with our own changes on top that
 * they haven't been sent yet: made to properties (or a table's cells) that
 * they left alone.
 */
export function withOwnChanges(
  theirs: MavisElement,
  before: MavisElement | undefined,
  ours: MavisElement | undefined,
): MavisElement {
  if (!before || !ours || theirs.isDeleted) return theirs;
  const mine = { ...asRecord(ours) };
  // Where it is and how big is one value: theirs, once they've moved it
  if (BOX.some((k) => theirs[k] !== before[k])) for (const k of BOX) mine[k] = before[k];
  const merged = threeWay(asRecord(theirs), asRecord(before), mine);
  if (!merged) return theirs;
  merged.version = Math.max(theirs.version, ours.version) + 1;
  merged.updatedAt = Date.now();
  return settledTable(merged as unknown as MavisElement);
}
