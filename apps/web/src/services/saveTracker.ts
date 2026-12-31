import type { Diagram, MavisElement } from '@mavisdraw/types';

/**
 * Tracks what the server holds for each diagram so autosave knows exactly
 * which diagrams have unsaved changes.
 */

// ── What the server has (per diagram) ──────────────────────────────────
// diagramId → (elementId → version) of the last successful save/load, plus
// the diagram metadata timestamp. Anything that differs is dirty.
const savedElements = new Map<string, Map<string, number>>();
const savedMeta = new Map<string, number>();

/** Record what the server holds for a diagram (after a load or a save). */
export function recordSaved(
  diagramId: string,
  elements: MavisElement[],
  metaUpdatedAt?: number,
): void {
  const versions = new Map<string, number>();
  for (const el of elements) {
    if (el.diagramId === diagramId && !el.isDeleted) versions.set(el.id, el.version);
  }
  savedElements.set(diagramId, versions);
  if (metaUpdatedAt !== undefined) savedMeta.set(diagramId, metaUpdatedAt);
}

/**
 * A shape as the live room sent it is what the server has (null: it's gone):
 * not something this tab has to save, whoever leaves the diagram next.
 */
export function recordReceived(diagramId: string, id: string, version: number | null): void {
  let versions = savedElements.get(diagramId);
  if (!versions) savedElements.set(diagramId, (versions = new Map()));
  if (version === null) versions.delete(id);
  else versions.set(id, version);
}

/** Record a diagram's own fields as the server has them (its contents may not be loaded). */
export function recordSavedMeta(diagram: Diagram): void {
  savedMeta.set(diagram.id, diagram.updatedAt);
}

/** Whether a diagram's own fields were changed here and not saved yet. */
export function hasUnsavedMeta(diagram: Diagram): boolean {
  const meta = savedMeta.get(diagram.id);
  return meta !== undefined && meta !== diagram.updatedAt;
}

/** Element versions the server had at the last save/load (the base for the next save). */
export function savedVersions(diagramId: string): ReadonlyMap<string, number> | undefined {
  return savedElements.get(diagramId);
}

// ── Flushing pending saves ─────────────────────────────────────────────
// The autosave hook registers its "save everything dirty now" function so
// other code (e.g. taking a version snapshot) can make sure the server has
// the latest edits first instead of waiting out the debounce.
let saveFlusher: (() => Promise<void>) | null = null;

export function registerSaveFlusher(flush: (() => Promise<void>) | null): void {
  saveFlusher = flush;
}

/** Save any unsaved edits now. Resolves once the server has them (or no autosave is mounted). */
export async function flushPendingSaves(): Promise<void> {
  if (saveFlusher) await saveFlusher();
}

export function resetSaveTracking(): void {
  savedElements.clear();
  savedMeta.clear();
}

function liveElementsByDiagram(elements: Map<string, MavisElement>): Map<string, MavisElement[]> {
  const byDiagram = new Map<string, MavisElement[]>();
  for (const el of elements.values()) {
    if (el.isDeleted) continue;
    let list = byDiagram.get(el.diagramId);
    if (!list) byDiagram.set(el.diagramId, (list = []));
    list.push(el);
  }
  return byDiagram;
}

/** Whether a diagram, with these elements on it, differs from what the server has. */
function isDirty(diagram: Diagram, live: MavisElement[]): boolean {
  // (also a level that isn't loaded: renamed from the list of levels)
  if (hasUnsavedMeta(diagram)) return true;
  const saved = savedElements.get(diagram.id);
  // Never seen by the server or by a load, and nothing in it: nothing to save
  if (!saved && live.length === 0) return false;
  if (!saved || saved.size !== live.length) return true;
  return live.some((el) => saved.get(el.id) !== el.version);
}

/** What of one diagram is still to be saved, as it is now (null: nothing). */
export function unsavedDiagram(
  id: string,
  elements: Map<string, MavisElement>,
  diagrams: Map<string, Diagram>,
): { diagram: Diagram; elements: MavisElement[] } | null {
  const diagram = diagrams.get(id);
  if (!diagram) return null;
  const live: MavisElement[] = [];
  for (const el of elements.values()) if (el.diagramId === id && !el.isDeleted) live.push(el);
  return isDirty(diagram, live) ? { diagram, elements: live } : null;
}

/** Diagrams whose elements or metadata differ from what the server has. */
export function findDirtyDiagrams(
  elements: Map<string, MavisElement>,
  diagrams: Map<string, Diagram>,
): { diagram: Diagram; elements: MavisElement[] }[] {
  const byDiagram = liveElementsByDiagram(elements);
  const ids = new Set<string>([...byDiagram.keys(), ...savedElements.keys(), ...savedMeta.keys()]);
  const dirty: { diagram: Diagram; elements: MavisElement[] }[] = [];

  for (const id of ids) {
    const diagram = diagrams.get(id);
    if (!diagram) continue;
    const live = byDiagram.get(id) ?? [];
    if (isDirty(diagram, live)) dirty.push({ diagram, elements: live });
  }
  return dirty;
}

/** True when the diagram's own fields (title, background, layers...) changed since the last save. */
export function isMetaDirty(diagram: Diagram): boolean {
  const meta = savedMeta.get(diagram.id);
  return meta === undefined || meta !== diagram.updatedAt;
}
