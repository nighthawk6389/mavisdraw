import { useEffect, useRef, useCallback, useState } from 'react';
import type { Diagram, MavisElement } from '@mavisdraw/types';
import { diagramTitle } from '@mavisdraw/math';
import {
  deletedHere,
  findDirtyDiagrams,
  isMetaDirty,
  recordSaved,
  recordSavedMeta,
  registerSaveFlusher,
  savedVersions,
  unsavedDiagram,
} from '../services/saveTracker';
import { toast } from '../stores/toastStore';
import { acknowledge } from '../services/offlineJournal';
import { isLiveSynced, useCollaborationStore } from '../stores/collaborationStore';
import { useElementsStore, applyRemoteChanges, onceSettled } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useAuthStore } from '../stores/authStore';
import { ApiError, apiUpdateDiagram, apiSaveDiagram } from '../services/api';
import { ensureDiagramOnServer, noteTaken, noteTold, whenCreated } from '../services/diagramSync';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const DEBOUNCE_MS = 1500;

/** How long after a failed save to try again by itself, longer each time. */
const RETRY_MS = [5_000, 15_000, 30_000, 60_000];

/**
 * After the network is back, how long the live room gets to rejoin (it then
 * sends the edits itself) before they're saved the other way.
 */
const REJOIN_MS = 3_000;
/** A large map drawn from code is hundreds of levels: this many are saved at a time. */
const SAVES_AT_ONCE = 4;

/** Worth trying again unasked: a dropped connection or a busy server, not a refusal. */
function mayPassLater(err: unknown): boolean {
  if (!(err instanceof ApiError)) return true;
  return err.statusCode >= 500 || err.statusCode === 408 || err.statusCode === 429;
}

/** Save a diagram's own fields alone. */
async function saveMeta(id: string, meta: Parameters<typeof apiUpdateDiagram>[1]): Promise<void> {
  await apiUpdateDiagram(id, meta);
  noteTold(id);
}

/** Save one diagram (exported for tests). */
export async function saveDiagram(diagram: Diagram, elements: MavisElement[]): Promise<void> {
  const base = savedVersions(diagram.id);
  // (a level just drawn is still being created: what's in it goes after it)
  const creating = whenCreated(diagram.id);
  if (creating) await creating;

  // Its own fields go only when they changed here: a name a teammate has
  // given it meanwhile isn't undone by the next shape drawn on it
  const meta = isMetaDirty(diagram)
    ? {
        title: diagramTitle(diagram.title),
        viewBackgroundColor: diagram.viewBackgroundColor,
        gridEnabled: diagram.gridEnabled,
        gridSize: diagram.gridSize,
        renderMode: diagram.renderMode,
        layers: diagram.layers,
      }
    : null;
  // Renamed from the list of levels, never opened: there's nothing else to send
  if (!base && elements.length === 0) {
    if (meta) await saveMeta(diagram.id, meta);
    recordSavedMeta(diagram);
    return;
  }

  // A live collaboration room persists the elements itself (and merges
  // everyone's edits); writing them over REST too would just race it.
  if (isLiveSynced(diagram.id)) {
    if (meta) await saveMeta(diagram.id, meta);
    recordSaved(diagram.id, elements, diagram.updatedAt);
    return;
  }

  // Every element write is checked against the version this tab last got
  // from the server, so an old copy can never overwrite a teammate's newer
  // edit (and deletes are sent explicitly rather than implied by absence)
  const liveIds = new Set(elements.map((el) => el.id));
  const deleted = deletedHere(diagram.id, useElementsStore.getState().elements);
  const body = {
    elements,
    baseVersions: base ? Object.fromEntries(base) : {},
    deletedIds: deleted.filter((id) => !liveIds.has(id)),
    ...meta,
  };
  let response;
  try {
    response = await apiUpdateDiagram(diagram.id, body);
  } catch (err) {
    // A nested diagram that never reached the server: create it, then save
    if (err instanceof ApiError && err.statusCode === 404) {
      await ensureDiagramOnServer(diagram);
      response = await apiUpdateDiagram(diagram.id, body);
    } else {
      throw err;
    }
  }
  const serverElements = (response.diagram?.elements ?? elements) as MavisElement[];
  const conflicts = response.conflicts ?? [];
  if (conflicts.length > 0) adoptServerVersions(conflicts, serverElements);
  // The next save is checked against this base, so the base must describe
  // exactly what this tab holds: take in everything the server has that this
  // tab hasn't touched since sending (a teammate's edits and new shapes),
  // and for anything edited while the save was in flight, the version that
  // edit builds on
  const nextBase = adoptServerState(diagram.id, elements, serverElements, base, conflicts);
  recordSaved(diagram.id, nextBase, diagram.updatedAt);
  noteTaken(diagram.id, response.diagram?.updatedAt);
  if (meta) noteTold(diagram.id);
  acknowledge(diagram.id, serverElements);
}

/**
 * After a REST save: bring the store in line with the server's merged copy
 * of the diagram, and return the element list to record as the base for the
 * next save. Exported for tests.
 */
export function adoptServerState(
  diagramId: string,
  sent: MavisElement[],
  server: MavisElement[],
  previousBase: ReadonlyMap<string, number> | undefined,
  conflicts: readonly string[] = [],
): MavisElement[] {
  const conflicted = new Set(conflicts);
  const sentById = new Map(sent.map((el) => [el.id, el]));
  const base: MavisElement[] = [];
  const adopt: MavisElement[] = [];
  const store = useElementsStore.getState().elements;
  for (const theirs of server) {
    if (theirs.diagramId !== diagramId) continue;
    const mine = store.get(theirs.id);
    const sentCopy = sentById.get(theirs.id);
    // (or the store already holds the server's copy: a conflict just adopted it)
    const untouched =
      mine === theirs || (mine === undefined ? sentCopy === undefined : mine === sentCopy);
    if (untouched) {
      // A teammate's new shape, or our own write as the server merged it
      if (mine !== theirs) adopt.push(theirs);
      base.push(theirs);
    } else {
      // Edited here mid-save. If the server took this tab's write as sent, the
      // new edit builds on it. Otherwise the next save goes out against what
      // this edit was based on, so a teammate's change in between is caught
      // as a conflict
      const tookOurs =
        sentCopy !== undefined && !conflicted.has(theirs.id) && sentCopy.version === theirs.version;
      const before = tookOurs ? theirs.version : previousBase?.get(theirs.id);
      if (before !== undefined) base.push({ ...theirs, version: before } as MavisElement);
    }
  }
  if (adopt.length > 0) {
    applyRemoteChanges(() =>
      useElementsStore.setState((prev) => {
        const next = new Map(prev.elements);
        for (const el of adopt) next.set(el.id, el);
        return { elements: next };
      }),
    );
  }
  return base;
}

/**
 * Someone changed these elements after this tab's copy: keep their version
 * (shown immediately) and say so, rather than silently losing either side.
 */
function adoptServerVersions(ids: string[], serverElements: MavisElement[]): void {
  const byId = new Map(serverElements.map((el) => [el.id, el]));
  applyRemoteChanges(() =>
    useElementsStore.setState((prev) => {
      const next = new Map(prev.elements);
      for (const id of ids) {
        const theirs = byId.get(id);
        const mine = next.get(id);
        if (theirs) next.set(id, theirs);
        else if (mine) next.set(id, { ...mine, isDeleted: true } as MavisElement);
      }
      return { elements: next };
    }),
  );
  toast(
    ids.length === 1
      ? 'A teammate changed a shape you also edited — kept their newer version.'
      : `Teammates changed ${ids.length} shapes you also edited — kept their newer versions.`,
    'info',
  );
}

/**
 * Debounced autosave of every diagram with unsaved changes (not just the one
 * on screen, so navigating away mid-debounce never loses work).
 */
export function useAutoSave(activeDiagramId: string | null) {
  const [saveStatus, setStatus] = useState<SaveStatus>('idle');
  // (Also for the store subscriptions below, which mustn't re-render to know it)
  const statusRef = useRef<SaveStatus>('idle');
  const setSaveStatus = useCallback((status: SaveStatus) => {
    statusRef.current = status;
    setStatus(status);
  }, []);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef<Promise<void> | null>(null);
  const againRef = useRef(false);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Failed saves in a row. */
  const failuresRef = useRef(0);
  const mountedRef = useRef(true);

  const showSaved = useCallback(() => {
    failuresRef.current = 0;
    if (retryRef.current) clearTimeout(retryRef.current);
    setSaveStatus('saved');
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => {
      if (statusRef.current === 'saved') setSaveStatus('idle');
    }, 3000);
  }, [setSaveStatus]);

  const saveDirty = useCallback(async (): Promise<void> => {
    if (!useAuthStore.getState().isAuthenticated) return;
    if (savingRef.current) {
      againRef.current = true;
      return savingRef.current;
    }

    const run = async () => {
      do {
        againRef.current = false;
        const dirty = findDirtyDiagrams(
          useElementsStore.getState().elements,
          useDiagramStore.getState().diagrams,
        );
        if (dirty.length === 0) {
          // What couldn't be saved has got there since (or was undone)
          if (statusRef.current === 'error' || statusRef.current === 'saving') showSaved();
          return;
        }

        // (Trying again unasked doesn't blink: it stays "not saved" until it is)
        if (statusRef.current !== 'error') setSaveStatus('saving');
        // Parents before children so server-side parent checks pass. Each
        // diagram on its own: one that can't be saved (too large, gone, no
        // longer ours) mustn't keep every other level's edits from saving
        dirty.sort((a, b) => depth(a.diagram) - depth(b.diagram));
        let failed = false;
        let worthRetrying = false;
        const waiting = dirty.map((d) => d.diagram.id);
        const saveNext = async () => {
          for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) {
            // As it is by now: with hundreds of levels to save, this one may
            // have been opened, and saved live, since
            const now = unsavedDiagram(
              id,
              useElementsStore.getState().elements,
              useDiagramStore.getState().diagrams,
            );
            if (!now) continue;
            try {
              await saveDiagram(now.diagram, now.elements);
            } catch (err) {
              console.error(`Auto-save of diagram ${id} failed:`, err);
              failed = true;
              worthRetrying ||= mayPassLater(err);
            }
          }
        };
        await Promise.all(Array.from({ length: SAVES_AT_ONCE }, saveNext));
        if (failed) {
          // Shown until a later save gets everything through
          setSaveStatus('error');
          if (retryRef.current) clearTimeout(retryRef.current);
          // (Offline, it waits for the network instead: see below)
          if (worthRetrying && navigator.onLine && mountedRef.current) {
            const after = RETRY_MS[Math.min(failuresRef.current++, RETRY_MS.length - 1)];
            retryRef.current = setTimeout(() => void saveDirty(), after);
          }
          return;
        }
        showSaved();
      } while (againRef.current);
    };

    savingRef.current = run().finally(() => {
      savingRef.current = null;
    });
    return savingRef.current;
  }, [setSaveStatus, showSaved]);

  // A save that failed is tried again once something could have changed: the
  // network is back, or the live room is (it sends the edits itself). Without
  // this, "Save failed" stayed up over work the server already had
  useEffect(() => {
    mountedRef.current = true;
    const cameBack = () => {
      if (statusRef.current !== 'error') return;
      if (retryRef.current) clearTimeout(retryRef.current);
      failuresRef.current = 0;
      retryRef.current = setTimeout(() => void saveDirty(), REJOIN_MS);
    };
    const unsubscribe = useCollaborationStore.subscribe((state, prev) => {
      if (!state.syncedDiagramId || state.syncedDiagramId === prev.syncedDiagramId) return;
      if (statusRef.current === 'error') void saveDirty();
    });
    window.addEventListener('online', cameBack);
    return () => {
      mountedRef.current = false;
      unsubscribe();
      window.removeEventListener('online', cameBack);
      if (retryRef.current) clearTimeout(retryRef.current);
    };
  }, [saveDirty]);

  // Let other code (version snapshots) save pending edits immediately
  useEffect(() => {
    const flush = async () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      await saveDirty();
    };
    registerSaveFlusher(flush);
    return () => registerSaveFlusher(null);
  }, [saveDirty]);

  // Debounce after any change to elements or diagram metadata. Subscribed
  // imperatively: re-rendering the editor on every element change (each
  // pointer move of a drag) just to restart a timer was the main cost of
  // dragging in a large diagram.
  useEffect(() => {
    if (!isAuthenticated) return;
    const schedule = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      // (Not in the middle of a drag, which can still be called off: after it)
      timerRef.current = setTimeout(
        () => onceSettled(() => void (mountedRef.current && saveDirty())),
        DEBOUNCE_MS,
      );
    };
    schedule();
    // An edit made while "Saved" is still up isn't: stop saying so at once
    const changed = () => {
      schedule();
      if (statusRef.current !== 'saved') return;
      const { elements } = useElementsStore.getState();
      if (findDirtyDiagrams(elements, useDiagramStore.getState().diagrams).length === 0) return;
      setSaveStatus('idle');
    };
    const unsubscribeElements = useElementsStore.subscribe((state, prev) => {
      if (state.elements !== prev.elements) changed();
    });
    const unsubscribeDiagrams = useDiagramStore.subscribe((state, prev) => {
      if (state.diagrams !== prev.diagrams) changed();
    });
    return () => {
      unsubscribeElements();
      unsubscribeDiagrams();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isAuthenticated, saveDirty, setSaveStatus]);

  // Don't lose the last edits when the tab is hidden or closed
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden') void saveDirty();
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flush);
      // Leaving the editor (back to dashboard): save whatever is pending
      void saveDirty();
    };
  }, [saveDirty]);

  const manualSave = useCallback(async () => {
    if (!activeDiagramId || !isAuthenticated) return;
    // (Asked for: show that it's trying)
    if (statusRef.current === 'error') setSaveStatus('saving');
    await saveDirty();
    try {
      await apiSaveDiagram(activeDiagramId, 'manual');
    } catch (err) {
      console.error('Manual save snapshot failed:', err);
    }
  }, [activeDiagramId, isAuthenticated, saveDirty, setSaveStatus]);

  return { saveStatus, manualSave, saveNow: saveDirty };
}

function depth(diagram: Diagram): number {
  const diagrams = useDiagramStore.getState().diagrams;
  let d = 0;
  let current: Diagram | undefined = diagram;
  while (current?.parentDiagramId && d < 50) {
    current = diagrams.get(current.parentDiagramId);
    d++;
  }
  return d;
}
