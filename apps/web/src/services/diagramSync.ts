import type { Diagram, MavisElement } from '@mavisdraw/types';
import { diagramTitle } from '@mavisdraw/math';
import {
  apiListDiagrams,
  ApiError,
  apiCreateDiagram,
  apiDeleteDiagram,
  apiGetDiagram,
  apiUpdateDiagram,
  type DiagramResponse,
} from './api';
import { useElementsStore, withoutHistory } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { hasUnsavedMeta, recordSaved, recordSavedMeta } from './saveTracker';
import { applyDeferred, diagramConfirmed, journalNewDiagram } from './offlineJournal';

/**
 * Keeps the diagram hierarchy in sync with the server:
 *  - nested diagrams created in the editor are created on the server (with
 *    the client's id, idempotently), so their contents can be saved;
 *  - a diagram's elements are fetched the first time it's opened.
 *
 * State is per opened project; call `resetDiagramSync()` when switching.
 */

const loaded = new Set<string>();
const loading = new Map<string, Promise<void>>();
const creating = new Map<string, Promise<void>>();
const known = new Set<string>();
/** Which opened project this is: a load begun for an earlier one has nowhere to go. */
let opened = 0;

export function resetDiagramSync(serverDiagramIds: Iterable<string> = []): void {
  opened += 1;
  loaded.clear();
  loading.clear();
  creating.clear();
  known.clear();
  unsentMoves.clear();
  for (const id of serverDiagramIds) known.add(id);
}

/** Mark a diagram whose elements are already in the store (root on open, brand-new children). */
export function markDiagramLoaded(id: string): void {
  loaded.add(id);
}

export function isDiagramLoaded(id: string): boolean {
  return loaded.has(id);
}

export function toDiagram(d: DiagramResponse): Diagram {
  return {
    id: d.id,
    projectId: d.projectId,
    parentDiagramId: d.parentDiagramId,
    parentPortalId: d.parentPortalId,
    title: d.title,
    viewBackgroundColor: d.viewBackgroundColor,
    gridEnabled: d.gridEnabled,
    gridSize: d.gridSize,
    renderMode: d.renderMode as Diagram['renderMode'],
    layers: d.layers as Diagram['layers'],
    createdBy: d.createdBy,
    createdAt: new Date(d.createdAt).getTime(),
    updatedAt: new Date(d.updatedAt).getTime(),
  };
}

/**
 * Create the diagram on the server if it isn't there yet. Parents are created
 * first. Safe to call repeatedly and concurrently.
 */
export function ensureDiagramOnServer(diagram: Diagram): Promise<void> {
  if (known.has(diagram.id)) return Promise.resolve();
  const pending = creating.get(diagram.id);
  if (pending) return pending;

  const promise = (async () => {
    if (diagram.parentDiagramId) {
      const parent = useDiagramStore.getState().diagrams.get(diagram.parentDiagramId);
      if (parent) await ensureDiagramOnServer(parent);
    }
    await apiCreateDiagram({
      id: diagram.id,
      projectId: diagram.projectId,
      parentDiagramId: diagram.parentDiagramId,
      parentPortalId: diagram.parentPortalId,
      title: diagramTitle(diagram.title),
    });
    known.add(diagram.id);
    // The offline journal no longer needs to keep it
    diagramConfirmed(diagram.id);
  })().finally(() => creating.delete(diagram.id));

  creating.set(diagram.id, promise);
  return promise;
}

/** Where a level is in the project. */
export type Place = Pick<Diagram, 'parentDiagramId' | 'parentPortalId'>;

/** Levels moved here that the server hasn't been told of yet. */
const unsentMoves = new Map<string, Place>();

/** Tell the server where levels are now, and of any it couldn't be told of before. */
export async function saveMoves(moved: ReadonlyMap<string, Place> = new Map()): Promise<void> {
  for (const [id, place] of moved) unsentMoves.set(id, place);
  for (const [id, place] of unsentMoves) {
    const { diagrams } = useDiagramStore.getState();
    const [level, parent] = [diagrams.get(id), diagrams.get(place.parentDiagramId ?? '')];
    try {
      if (parent) await ensureDiagramOnServer(parent);
      if (level) await ensureDiagramOnServer(level);
      if (level) await apiUpdateDiagram(id, place);
      if (unsentMoves.get(id) === place) unsentMoves.delete(id);
    } catch {
      // Offline: with the next one, or once the network is back
      return;
    }
  }
}

/** While a diagram is being created on the server: when that's done, or has failed. */
export function whenCreated(id: string): Promise<void> | null {
  return creating.get(id)?.catch(() => undefined) ?? null;
}

/**
 * Merge server elements into the store without clobbering newer local edits
 * (an element changed locally while the fetch was in flight wins).
 */
export function mergeServerElements(serverElements: MavisElement[]): void {
  if (serverElements.length === 0) return;
  withoutHistory(() =>
    useElementsStore.setState((prev) => {
      const next = new Map(prev.elements);
      let changed = false;
      for (const el of serverElements) {
        const local = next.get(el.id);
        if (!local || local.version < el.version) {
          next.set(el.id, el);
          changed = true;
        }
      }
      return changed ? { elements: next } : prev;
    }),
  );
}

/** Fetch a diagram's elements the first time it's opened. */
export function loadDiagramElements(diagramId: string): Promise<void> {
  if (loaded.has(diagramId)) return Promise.resolve();
  const pending = loading.get(diagramId);
  if (pending) return pending;

  const openedFor = opened;
  const promise = (async () => {
    try {
      const { diagram } = await apiGetDiagram(diagramId);
      if (openedFor !== opened) return;
      known.add(diagramId);
      const serverElements = (diagram.elements ?? []) as MavisElement[];
      mergeServerElements(serverElements);
      // What the server has is, by definition, saved
      // (not a name given to the level here in the meantime)
      const mine = useDiagramStore.getState().diagrams.get(diagramId);
      const own = mine && !hasUnsavedMeta(mine) ? mine.updatedAt : undefined;
      recordSaved(diagramId, serverElements, own);
      loaded.add(diagramId);
      // Unsaved edits kept from a session in which this level didn't load
      applyDeferred(diagramId);
    } catch (err) {
      // Created locally and not yet on the server: nothing to load
      if (err instanceof ApiError && err.statusCode === 404) {
        if (openedFor === opened) loaded.add(diagramId);
        return;
      }
      throw err;
    }
  })().finally(() => {
    if (openedFor === opened) loading.delete(diagramId);
  });

  loading.set(diagramId, promise);
  return promise;
}

/**
 * Diagrams the server just put back to an older version: take what it has
 * now, whatever this tab holds (their live rooms tell everyone else).
 */
export function replaceDiagramElements(diagramId: string, contents: MavisElement[]): void {
  withoutHistory(() =>
    useElementsStore.setState((prev) => {
      const next = new Map(prev.elements);
      for (const [id, el] of prev.elements) if (el.diagramId === diagramId) next.delete(id);
      for (const el of contents) next.set(el.id, el);
      return { elements: next };
    }),
  );
  recordSaved(diagramId, contents);
}

let listing: Promise<void> | null = null;

function currentProjectId(): string | null {
  const { diagrams, activeDiagramId } = useDiagramStore.getState();
  return (
    diagrams.get(activeDiagramId)?.projectId ?? diagrams.values().next().value?.projectId ?? null
  );
}

/**
 * Take the project's list of levels from the server: ones collaborators made
 * since it was opened (their portals arrive live; the diagrams behind them
 * don't), new names, and ones that were deleted. A level changed here and not
 * saved yet keeps what this tab says. Concurrent calls share one request.
 */
export function refreshDiagramList(projectId: string | null = currentProjectId()): Promise<void> {
  if (!projectId) return Promise.resolve();
  if (listing) return listing;
  const project = opened;
  listing = (async () => {
    const { diagrams } = await apiListDiagrams(projectId);
    if (project === opened) takeListing(diagrams);
  })()
    .catch((err) => console.error('Failed to refresh diagram list:', err))
    .finally(() => {
      listing = null;
    });
  return listing;
}

let refreshTimer: ReturnType<typeof setTimeout> | null = null;
/** Someone's levels changed: take the list soon (a burst of changes makes one request). */
export function scheduleListRefresh(delayMs = 400): void {
  refreshTimer ??= setTimeout(() => {
    refreshTimer = null;
    // (One on its way may have been answered before the change)
    void Promise.resolve(listing).then(() => refreshDiagramList());
  }, delayMs);
}

function takeListing(listed: DiagramResponse[]): void {
  const there = new Set(listed.map((d) => d.id));
  const { diagrams, activeDiagramId, diagramPath } = useDiagramStore.getState();
  // Deleted by someone: gone here too, but never from under who's looking at it
  const gone = Array.from(diagrams.values()).filter(
    (d) =>
      known.has(d.id) &&
      !there.has(d.id) &&
      !creating.has(d.id) &&
      !diagramPath.includes(d.id) &&
      d.id !== activeDiagramId,
  );
  const missing = listed.filter((d) => !diagrams.has(d.id));
  const added = missing.map(toDiagram);
  for (const d of added) {
    known.add(d.id);
    recordSavedMeta(d);
  }
  if (added.length > 0 || gone.length > 0) {
    for (const d of gone) known.delete(d.id);
    useDiagramStore.setState((s) => {
      const next = new Map(s.diagrams);
      for (const d of added) if (!next.has(d.id)) next.set(d.id, d);
      for (const d of gone) next.delete(d.id);
      return { diagrams: next };
    });
  }
  applyTitles(
    listed.filter((d) => {
      const mine = diagrams.get(d.id);
      return !!mine && !hasUnsavedMeta(mine) && !creating.has(d.id);
    }),
  );
  // Levels a teammate has moved to another
  const moved = listed.filter((d) => {
    const mine = diagrams.get(d.id);
    if (!mine?.parentDiagramId || !d.parentDiagramId) return false;
    if (creating.has(d.id) || unsentMoves.has(d.id)) return false;
    return mine.parentDiagramId !== d.parentDiagramId;
  });
  if (moved.length === 0) return;
  useDiagramStore
    .getState()
    .moveLevels(
      new Map(
        moved.map(({ id, parentDiagramId, parentPortalId }) => [
          id,
          { parentDiagramId, parentPortalId },
        ]),
      ),
    );
}

/**
 * Titles the server changed (a rename): applied as already saved, so this tab
 * doesn't send them back as its own edit.
 */
export function applyTitles(titles: Array<{ id: string; title: string }>): void {
  useDiagramStore.setState((prev) => {
    let next: Map<string, Diagram> | null = null;
    for (const { id, title } of titles) {
      const current = prev.diagrams.get(id);
      if (!current || current.title === title) continue;
      next ??= new Map(prev.diagrams);
      next.set(id, { ...current, title });
    }
    return next ? { diagrams: next } : prev;
  });
}

/** True once the diagram is in the store, fetching the project's list if needed. */
export async function ensureDiagramKnown(diagramId: string): Promise<boolean> {
  if (useDiagramStore.getState().diagrams.has(diagramId)) return true;
  await refreshDiagramList();
  return useDiagramStore.getState().diagrams.has(diagramId);
}

/**
 * Open a diagram of the current project (any level), loading its contents
 * first. False when it doesn't exist (anymore).
 */
export async function goToDiagram(diagramId: string): Promise<boolean> {
  if (!(await ensureDiagramKnown(diagramId))) return false;
  const diagrams = useDiagramStore.getState();
  if (diagrams.activeDiagramId !== diagramId) {
    diagrams.navigateToDiagram(diagramId);
    await loadDiagramElements(diagramId).catch(() => undefined);
    // Let the canvas pick up the new diagram before anything moves the viewport
    await new Promise((r) => requestAnimationFrame(r));
  }
  return true;
}

/**
 * A child diagram was just created in the editor (e.g. by drawing a portal):
 * nothing to load, track it for saving, and create it on the server now.
 */
export function registerNewDiagram(diagram: Diagram): void {
  loaded.add(diagram.id);
  recordSaved(diagram.id, [], diagram.updatedAt);
  // Until the server has it, the device does (drawn offline, it outlives the tab)
  journalNewDiagram(diagram);
  ensureDiagramOnServer(diagram).catch((err) => {
    // Autosave retries the create on its next save of this diagram
    console.error('Failed to create nested diagram on the server:', err);
  });
}

/** A diagram made here that came to nothing: gone from the server too, if a save took it there. */
export async function forgetNewDiagram(id: string): Promise<void> {
  await whenCreated(id);
  if (!known.delete(id)) return;
  await apiDeleteDiagram(id).catch((err) => console.warn('[levels] left behind:', id, err));
}

/**
 * Nested diagrams made on this device that the server never got (drawn
 * offline, the tab closed before reconnecting): put back into the project,
 * parents first, so the edits made in them have somewhere to go. Returns
 * the ones put back (they're created on the server as usual).
 */
export function recreateDiagrams(journaled: Diagram[]): Diagram[] {
  const recreated: Diagram[] = [];
  let waiting = journaled.filter((d) => !useDiagramStore.getState().diagrams.has(d.id));
  // A child can only come back once its parent is there
  for (let progress = true; progress && waiting.length > 0;) {
    progress = false;
    const still: Diagram[] = [];
    for (const d of waiting) {
      const diagrams = useDiagramStore.getState().diagrams;
      if (d.parentDiagramId && !diagrams.has(d.parentDiagramId)) {
        still.push(d);
        continue;
      }
      useDiagramStore.setState({ diagrams: new Map(diagrams).set(d.id, d) });
      registerNewDiagram(d);
      recreated.push(d);
      progress = true;
    }
    waiting = still;
  }
  return recreated;
}
