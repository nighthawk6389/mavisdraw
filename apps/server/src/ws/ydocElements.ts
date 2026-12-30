import * as Y from 'yjs';

/**
 * Helpers for the shared Y.Doc layout used by collaboration:
 *   doc.getMap('elements'): elementId → Y.Map(property → JSON value)
 *
 * Elements are written property-by-property so concurrent edits to
 * different properties of the same element merge instead of overwriting
 * each other.
 */

export type ElementJSON = Record<string, unknown> & { id: string; version?: number };

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * A table's rows, columns and cells: each a Y.Map of its own (id → value),
 * so two people can write in different cells, or each add a row, and both
 * stay.
 * (The client's KEYED_FIELDS, @mavisdraw/math)
 */
const KEYED_FIELDS: ReadonlySet<string> = new Set(['columns', 'rows', 'cells']);

/** One of those, new. */
function keyedMap(value: Record<string, unknown>): Y.Map<unknown> {
  const map = new Y.Map<unknown>();
  for (const [k, v] of Object.entries(value)) if (v !== undefined) map.set(k, v);
  return map;
}

/** Write one of those: only the entries that changed. */
function writeKeyed(into: Y.Map<unknown>, field: string, value: Record<string, unknown>): void {
  const existing = into.get(field);
  if (!(existing instanceof Y.Map)) {
    into.set(field, keyedMap(value));
    return;
  }
  for (const [k, v] of Object.entries(value)) {
    if (v !== undefined && !sameValue(existing.get(k), v)) existing.set(k, v);
  }
  for (const k of Array.from(existing.keys())) if (value[k] === undefined) existing.delete(k);
}

const isKeyed = (field: string, value: unknown): value is Record<string, unknown> =>
  KEYED_FIELDS.has(field) && !!value && typeof value === 'object' && !Array.isArray(value);

/** Write one element into the map, touching only properties that changed. */
export function writeElement(elements: Y.Map<unknown>, el: ElementJSON): void {
  const existing = elements.get(el.id);
  if (!(existing instanceof Y.Map)) {
    const map = new Y.Map<unknown>();
    for (const [k, v] of Object.entries(el)) {
      // (Nothing is read from it before it's in the document)
      if (isKeyed(k, v)) map.set(k, keyedMap(v));
      else map.set(k, v);
    }
    elements.set(el.id, map);
    return;
  }
  for (const [k, v] of Object.entries(el)) {
    if (isKeyed(k, v)) writeKeyed(existing, k, v);
    else if (!sameValue(existing.get(k), v)) existing.set(k, v);
  }
  for (const k of Array.from(existing.keys())) {
    if (!(k in el)) existing.delete(k);
  }
}

/** The same whatever order an object's properties are in. */
function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (!sameContent(x[k], y[k])) return false;
  }
  return true;
}

/**
 * The very edit that's there already: the same tab sends one both ways when
 * it's saved and joins the live room at about the same time.
 */
function isSameEdit(live: Y.Map<unknown>, incoming: ElementJSON): boolean {
  if (Number(live.get('version') ?? 0) !== Number(incoming.version ?? 0)) return false;
  return sameContent(
    { ...live.toJSON(), updatedAt: 0 },
    // (as the server gets it: nothing undefined)
    { ...incoming, updatedAt: 0 },
  );
}

export function readElements(doc: Y.Doc): ElementJSON[] {
  const out: ElementJSON[] = [];
  doc.getMap('elements').forEach((value) => {
    if (value instanceof Y.Map) out.push(value.toJSON() as ElementJSON);
    else if (value && typeof value === 'object') out.push(value as ElementJSON);
  });
  return out;
}

/** Elements currently on the canvas (soft-deleted ones left out). */
export function readLiveElements(doc: Y.Doc): ElementJSON[] {
  return readElements(doc).filter((el) => el.isDeleted !== true);
}

export function seedElements(doc: Y.Doc, elements: ElementJSON[]): void {
  const map = doc.getMap('elements');
  doc.transact(() => {
    for (const el of elements) if (el && typeof el.id === 'string') writeElement(map, el);
  });
}

/** A save from a REST client (an editor tab not in the live room, or an API user). */
export interface RestWrite {
  elements: ElementJSON[];
  /**
   * Version of each element as this client last got it from the server —
   * the base its edits were made on. Lets the server tell "you changed it"
   * from "you have an old copy".
   */
  baseVersions?: Record<string, number>;
  /** Elements this client deleted since its base. */
  deletedIds?: string[];
}

export interface MergeOutcome {
  written: number;
  /** Elements not applied because someone else changed them after the client's base. */
  conflicts: string[];
}

type Decision = 'apply' | 'unchanged' | 'conflict';

/**
 * Should an incoming element overwrite what the server has?
 * - With a base: only if nobody changed it since (current version == base);
 *   an untouched element (incoming == base) is skipped.
 * - Without a base (legacy/API writers): new elements apply; existing ones
 *   only with a higher version.
 */
export function decideWrite(
  current: { version?: number } | undefined,
  incomingVersion: number,
  base: number | undefined,
): Decision {
  if (base !== undefined) {
    if (incomingVersion === base) return 'unchanged';
    // A copy older than the base it claims can't be an edit of that base:
    // the client is out of step, and writing would revert someone's work
    if (incomingVersion < base) return 'conflict';
    return current !== undefined && Number(current.version ?? 0) === base ? 'apply' : 'conflict';
  }
  if (current === undefined) return 'apply';
  const version = Number(current.version ?? 0);
  if (incomingVersion === version) return 'unchanged';
  return incomingVersion > version ? 'apply' : 'conflict';
}

/** Should a client's delete apply? Only if it saw the element and nobody changed it since. */
export function decideDelete(
  current: { version?: number; isDeleted?: unknown } | undefined,
  base: number | undefined,
): Decision {
  if (base === undefined || current === undefined || current.isDeleted === true) return 'unchanged';
  return Number(current.version ?? 0) === base ? 'apply' : 'conflict';
}

/**
 * Merge a REST save into a live document. Edits apply per property (only
 * what changed is written); deletes become tombstones so every replica
 * converges; anything a teammate changed after the client's base is left
 * alone and reported back as a conflict.
 */
export function mergeElements(
  doc: Y.Doc,
  input: ElementJSON[] | RestWrite,
  origin: unknown = 'rest',
): MergeOutcome {
  const write: RestWrite = Array.isArray(input) ? { elements: input } : input;
  const map = doc.getMap('elements');
  const conflicts: string[] = [];
  let written = 0;
  const now = Date.now();
  doc.transact(() => {
    for (const el of write.elements) {
      if (!el || typeof el.id !== 'string') continue;
      const live = map.get(el.id);
      const current = live instanceof Y.Map ? (live.toJSON() as ElementJSON) : undefined;
      const incoming = Number(el.version ?? 0);
      const decision = decideWrite(current, incoming, write.baseVersions?.[el.id]);
      if (decision === 'conflict') {
        if (live instanceof Y.Map && isSameEdit(live, el)) continue;
        conflicts.push(el.id);
      }
      if (decision !== 'apply') continue;
      const version = Math.max(incoming, Number(current?.version ?? 0) + 1);
      writeElement(map, { ...el, version });
      written++;
    }
    for (const id of write.deletedIds ?? []) {
      const live = map.get(id);
      const current = live instanceof Y.Map ? (live.toJSON() as ElementJSON) : undefined;
      const decision = decideDelete(current, write.baseVersions?.[id]);
      if (decision === 'conflict') conflicts.push(id);
      if (decision !== 'apply' || !(live instanceof Y.Map)) continue;
      live.set('isDeleted', true);
      live.set('version', Number(current!.version ?? 0) + 1);
      live.set('updatedAt', now);
      written++;
    }
  }, origin);
  return { written, conflicts };
}

/**
 * Replace the live contents with a snapshot (version restore): snapshot
 * elements come back with versions above anything live, everything else is
 * soft-deleted, so every connected client converges on the snapshot.
 */
export function replaceElements(
  doc: Y.Doc,
  elements: ElementJSON[],
  origin: unknown = 'restore',
): void {
  const map = doc.getMap('elements');
  const now = Date.now();
  const keep = new Set(elements.map((e) => e.id));
  let maxVersion = 0;
  map.forEach((value) => {
    if (value instanceof Y.Map)
      maxVersion = Math.max(maxVersion, Number(value.get('version') ?? 0));
  });
  doc.transact(() => {
    for (const el of elements) {
      writeElement(map, { ...el, version: maxVersion + 1, updatedAt: now });
    }
    map.forEach((value, id) => {
      if (keep.has(id) || !(value instanceof Y.Map)) return;
      if (value.get('isDeleted') === true) return;
      value.set('isDeleted', true);
      value.set('version', maxVersion + 1);
      value.set('updatedAt', now);
    });
  }, origin);
}

/**
 * Change some properties of existing elements, as an edit (the version goes
 * up, so open tabs, offline copies and REST saves resolve against it like
 * any other change). Missing or deleted elements are skipped. Returns the
 * ids changed.
 */
export function patchElements(
  doc: Y.Doc,
  patches: Array<{ id: string; changes: Record<string, unknown> }>,
  origin: unknown = 'server',
): string[] {
  const map = doc.getMap('elements');
  const now = Date.now();
  const changed: string[] = [];
  doc.transact(() => {
    for (const { id, changes } of patches) {
      const el = map.get(id);
      if (!(el instanceof Y.Map) || el.get('isDeleted') === true) continue;
      for (const [k, v] of Object.entries(changes)) el.set(k, v);
      el.set('version', Number(el.get('version') ?? 0) + 1);
      el.set('updatedAt', now);
      changed.push(id);
    }
  }, origin);
  return changed;
}

export function encodeState(doc: Y.Doc): string {
  return Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64');
}

export function applyState(doc: Y.Doc, base64: string): void {
  Y.applyUpdate(doc, new Uint8Array(Buffer.from(base64, 'base64')));
}
