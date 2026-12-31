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
import { hasUnsavedMeta, recordSaved, recordSavedMeta, savedVersions } from './saveTracker';
import {
  applyDeferred,
  diagramConfirmed,
  isUndelivered,
  journalNewDiagram,
} from './offlineJournal';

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
/** How things were on the server when each level was last taken from it (its clock, ISO). */
const takenAt = new Map<string, string>();
/** …and when it last changed there, as far as this tab has heard. */
const changedAt = new Map<string, string>();
/** Someone has it open: what's there is newer than any time it was stored at. */
const NOW = '~';
/** When this tab's own word on each level (made, renamed, moved) got to the server, as steps. */
const toldAt = new Map<string, number>();
let step = 0;
/** Which opened project this is: a load begun for an earlier one has nowhere to go. */
let opened = 0;

export function resetDiagramSync(serverDiagramIds: Iterable<string> = []): void {
  opened += 1;
  loaded.clear();
  loading.clear();
  creating.clear();
  known.clear();
  takenAt.clear();
  changedAt.clear();
  toldAt.clear();
  unsentMoves.clear();
  for (const id of serverDiagramIds) known.add(id);
}

/** Mark a diagram whose elements are already in the store (root on open, brand-new children). */
export function markDiagramLoaded(id: string, updatedAt?: string): void {
  loaded.add(id);
  noteTaken(id, updatedAt);
}

export function isDiagramLoaded(id: string): boolean {
  return loaded.has(id);
}

/** Loaded, with nothing newer on the server as far as this tab knows. (An open one is live.) */
export function isUpToDate(id: string): boolean {
  if (!loaded.has(id)) return false;
  if (useDiagramStore.getState().activeDiagramId === id) return true;
  return (changedAt.get(id) ?? '') <= (takenAt.get(id) ?? '');
}

/** A level here is as the server had it at this time. */
export function noteTaken(id: string, updatedAt: string | undefined): void {
  if (!updatedAt || updatedAt <= (takenAt.get(id) ?? '')) return;
  takenAt.set(id, updatedAt);
}

/** The server has just taken a level this tab made, or its name or place from here. */
export function noteTold(id: string): void {
  toldAt.set(id, ++step);
}

/** What the server says of a level when what's on it has changed. */
export interface ChangedLevel {
  id: string;
  updatedAt: string;
  /** The levels its nested systems open. */
  opens: string[];
}

/** What's on a level changed. True if it's one this tab has an older copy of. */
export function levelChanged({ id, updatedAt, opens }: ChangedLevel): boolean {
  if (!noteChanged(id, updatedAt)) return false;
  // A system came onto a level above the open one, or went from it: whether
  // the open one is still on the map is seen from there
  if (levelsAbove().includes(id)) {
    const here = new Set<string>();
    for (const el of useElementsStore.getState().elements.values()) {
      if (el.type !== 'portal' || el.isDeleted || el.diagramId !== id) continue;
      if (el.targetDiagramId) here.add(el.targetDiagramId);
    }
    if (here.size !== opens.length || !opens.every((level) => here.has(level))) {
      void catchUp(id, { always: true });
    }
  }
  return true;
}

function noteChanged(id: string, at: string): boolean {
  if (!loaded.has(id) || at <= (takenAt.get(id) ?? '')) return false;
  if (at > (changedAt.get(id) ?? '')) changedAt.set(id, at);
  return true;
}

/** The levels the open one is in, up to the top. */
function levelsAbove(): string[] {
  const { diagrams, activeDiagramId } = useDiagramStore.getState();
  const above = new Set<string>();
  let at = diagrams.get(activeDiagramId)?.parentDiagramId;
  while (at && at !== activeDiagramId && !above.has(at)) {
    above.add(at);
    at = diagrams.get(at)?.parentDiagramId;
  }
  return Array.from(above);
}

/**
 * Have what's above the open diagram here as well: with one opened by a link
 * it wasn't passed on the way, and then nobody could tell it's gone from there.
 */
export async function catchUpAbove(): Promise<void> {
  await Promise.all(levelsAbove().map((id) => catchUp(id)));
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
    noteTold(diagram.id);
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
      noteTold(id);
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
      noteTaken(diagramId, diagram.updatedAt);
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
 * A level that isn't open, as the server has it now: its live room tells only
 * those who are in it. What's edited here and not saved yet is left alone, for
 * the save to compare with what's there.
 */
function takeServerCopy(id: string, theirs: MavisElement[]): void {
  const saved = savedVersions(id);
  const { elements } = useElementsStore.getState();
  const isUnsaved = (mine: MavisElement) =>
    isUndelivered(mine.id) ||
    (mine.isDeleted ? saved?.has(mine.id) === true : saved?.get(mine.id) !== mine.version);
  const there = new Set<string>();
  const base: MavisElement[] = [];
  const news: MavisElement[] = [];
  for (const el of theirs) {
    there.add(el.id);
    const mine = elements.get(el.id);
    if (!mine || !isUnsaved(mine)) {
      base.push(el);
      if (!mine || mine.isDeleted || mine.version < el.version) news.push(el);
    } else {
      const from = saved?.get(el.id);
      if (from !== undefined) base.push({ ...el, version: from });
    }
  }
  // Not there any more
  for (const el of elements.values()) {
    if (el.diagramId !== id || el.isDeleted || there.has(el.id) || isUnsaved(el)) continue;
    news.push({ ...el, isDeleted: true });
  }
  if (news.length > 0) {
    withoutHistory(() =>
      useElementsStore.setState((prev) => {
        const next = new Map(prev.elements);
        for (const el of news) next.set(el.id, el);
        return { elements: next };
      }),
    );
  }
  recordSaved(id, base);
}

/**
 * Bring a level that isn't open up to date: loaded if it wasn't, taken again
 * if something there may have changed (or `always`, to be sure of it). Fails
 * if it's never been here; if the server can't be asked now, what's here does.
 */
export function catchUp(id: string, { always = false } = {}): Promise<void> {
  if (!loaded.has(id)) return loadDiagramElements(id);
  if (isUpToDate(id) && !always) return Promise.resolve();
  if (useDiagramStore.getState().activeDiagramId === id || creating.has(id)) {
    return Promise.resolve();
  }
  const pending = loading.get(id);
  // (It may have been answered before the last change)
  if (pending) return pending.then(() => (isUpToDate(id) ? undefined : catchUp(id)));
  const openedFor = opened;
  const promise = (async () => {
    try {
      const heard = changedAt.get(id);
      const { diagram } = await apiGetDiagram(id);
      if (openedFor !== opened) return;
      // Newer than this: its live room, if it's been opened, or a save from here
      if (useDiagramStore.getState().activeDiagramId === id) return;
      if (diagram.updatedAt < (takenAt.get(id) ?? '')) return;
      takeServerCopy(id, (diagram.elements ?? []) as MavisElement[]);
      noteTaken(id, diagram.updatedAt);
      if (heard === NOW && changedAt.get(id) === NOW) changedAt.delete(id);
    } catch (err) {
      // Not there (any more): the list of levels deals with that
      if (openedFor !== opened || (err instanceof ApiError && err.statusCode === 404)) return;
      console.warn('[levels] could not catch up:', err);
    }
  })().finally(() => {
    if (openedFor === opened) loading.delete(id);
  });
  loading.set(id, promise);
  return promise;
}

/** Requests at a time when many levels are asked for. */
const AT_ONCE = 6;

/**
 * Every level of the project, or these, with what's on them now: for what
 * reads more than the diagram that's open (an export, a search, a copy). The
 * rest are taken all the same if some don't load; then it fails.
 */
export async function catchUpLevels(ids?: Iterable<string>): Promise<void> {
  // Levels made since, and which have changed
  await refreshDiagramList();
  const queue = Array.from(ids ?? useDiagramStore.getState().diagrams.keys());
  const failures: unknown[] = [];
  const takeNext = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      await catchUp(id).catch((err) => failures.push(err));
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, takeNext));
  if (failures.length > 0) throw failures[0];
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
    const asked = ++step;
    const { diagrams } = await apiListDiagrams(projectId);
    if (project === opened) takeListing(diagrams, asked);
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

function takeListing(listed: DiagramResponse[], asked: number): void {
  // What this tab has said since it asked may not be in the answer
  const isBehind = (id: string) => (toldAt.get(id) ?? 0) > asked;
  // (With people in it, what's stored is behind what's there)
  for (const d of listed) noteChanged(d.id, d.isLive ? NOW : d.updatedAt);
  const there = new Set(listed.map((d) => d.id));
  const { diagrams, activeDiagramId, diagramPath } = useDiagramStore.getState();
  // Deleted by someone: gone here too, but never from under who's looking at it
  const gone = Array.from(diagrams.values()).filter(
    (d) =>
      known.has(d.id) &&
      !there.has(d.id) &&
      !creating.has(d.id) &&
      !isBehind(d.id) &&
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
      return !!mine && !hasUnsavedMeta(mine) && !creating.has(d.id) && !isBehind(d.id);
    }),
  );
  // Levels a teammate has moved to another
  const moved = listed.filter((d) => {
    const mine = diagrams.get(d.id);
    if (!mine?.parentDiagramId || !d.parentDiagramId) return false;
    if (creating.has(d.id) || unsentMoves.has(d.id) || isBehind(d.id)) return false;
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
