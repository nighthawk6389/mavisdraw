import * as Y from 'yjs';
import type { MavisElement } from '@mavisdraw/types';
import { KEYED_FIELDS, settledTable } from '@mavisdraw/math';

/**
 * Client mirror of the server's Y.Doc element helpers
 * (apps/server/src/ws/ydocElements.ts): one Y.Map per element, written
 * property-by-property so concurrent edits to different properties merge.
 */

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/*
 * A table's rows, columns and cells: each a Y.Map of its own (id → value),
 * so two people can write in different cells, or each add a row, and both
 * stay.
 */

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

const BOX = ['x', 'y', 'width', 'height'];

export function writeElement(elements: Y.Map<unknown>, el: MavisElement): void {
  const existing = elements.get(el.id);
  if (!(existing instanceof Y.Map)) {
    const map = new Y.Map<unknown>();
    for (const [k, v] of Object.entries(el)) {
      // (Nothing is read from it before it's in the document)
      if (isKeyed(k, v)) map.set(k, keyedMap(v));
      else if (v !== undefined) map.set(k, v);
    }
    elements.set(el.id, map);
    return;
  }
  const record = el as unknown as Record<string, unknown>;
  // Where a shape is and how big is one value: written together, so two
  // people moving it at once end with one person's place (Yjs settles both
  // keys the same way), not x from one and y from the other
  const boxChanged = BOX.some(
    (k) => record[k] !== undefined && !sameValue(existing.get(k), record[k]),
  );
  for (const [k, v] of Object.entries(record)) {
    if (v === undefined) continue;
    if (isKeyed(k, v)) {
      writeKeyed(existing, k, v);
      continue;
    }
    if ((boxChanged && BOX.includes(k)) || !sameValue(existing.get(k), v)) existing.set(k, v);
  }
  for (const k of Array.from(existing.keys())) {
    if (!(k in record) || record[k] === undefined) existing.delete(k);
  }
}

export function readElement(value: unknown): MavisElement | null {
  // (A table two people added rows to is as high as all of them)
  if (value instanceof Y.Map) return settledTable(value.toJSON() as MavisElement);
  return null;
}

/** Version stored for an element in the doc, or -1 if absent. */
export function docVersion(elements: Y.Map<unknown>, id: string): number {
  const value = elements.get(id);
  return value instanceof Y.Map ? Number(value.get('version') ?? 0) : -1;
}
