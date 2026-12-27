import { create } from 'zustand';
import type { MavisElement } from '@mavisdraw/types';
import {
  apiGetDiagram,
  apiGetSnapshot,
  apiListSnapshots,
  apiRestoreSnapshot,
  apiSaveDiagram,
  type SnapshotSummary,
} from '../services/api';
import { useElementsStore } from './elementsStore';
import { useDiagramStore } from './diagramStore';
import { isLiveSynced } from './collaborationStore';
import { flushPendingSaves } from '../services/saveTracker';
import { isDiagramLoaded, replaceDiagramElements } from '../services/diagramSync';
import { refreshDiagramTitles } from '../services/modelSync';
import { toast } from './toastStore';

/**
 * Shared, server-side version history of the diagram on screen. Everyone on
 * the project sees the same versions; restoring one updates every connected
 * collaborator (the server writes it into the live document).
 */
interface VersionState {
  diagramId: string | null;
  snapshots: SnapshotSummary[];
  isLoading: boolean;

  load: (diagramId: string) => Promise<void>;
  saveSnapshot: (label: string) => Promise<void>;
  /** Called by the auto-snapshot hook after bursts of edits. */
  autoSnapshot: (diagramId?: string) => Promise<void>;
  /**
   * Put the diagram back to a version, and the ones nested in it that were
   * saved with it (unless `nested` is false). True if it worked.
   */
  restoreSnapshot: (snapshotId: string, options?: { nested?: boolean }) => Promise<boolean>;

  /** A version being looked at, before anything is restored. */
  preview: { diagramId: string; snapshotId: string } | null;
  startPreview: (snapshotId: string) => void;
  stopPreview: () => void;

  /** A version being compared with what's on the canvas now. */
  compare: {
    diagramId: string;
    snapshotId: string;
    title: string;
    createdAt: string;
    elements: MavisElement[];
  } | null;
  startCompare: (snapshotId: string) => Promise<void>;
  stopCompare: () => void;
}

export const useVersionStore = create<VersionState>((set, get) => ({
  diagramId: null,
  snapshots: [],
  isLoading: false,
  compare: null,
  preview: null,

  startPreview: (snapshotId) =>
    set({ preview: { diagramId: useDiagramStore.getState().activeDiagramId, snapshotId } }),
  stopPreview: () => set({ preview: null }),

  startCompare: async (snapshotId) => {
    const diagramId = useDiagramStore.getState().activeDiagramId;
    try {
      const { snapshot } = await apiGetSnapshot(diagramId, snapshotId);
      if (useDiagramStore.getState().activeDiagramId !== diagramId) return;
      set({
        compare: {
          diagramId,
          snapshotId,
          title: snapshot.label || `Version ${snapshot.version}`,
          createdAt: snapshot.createdAt,
          elements: (snapshot.elements ?? []) as MavisElement[],
        },
      });
    } catch (err) {
      toast(`Couldn't load that version: ${(err as Error).message}`, 'error');
    }
  },

  stopCompare: () => set({ compare: null }),

  load: async (diagramId) => {
    set({ diagramId, isLoading: true });
    try {
      const { snapshots } = await apiListSnapshots(diagramId);
      if (get().diagramId === diagramId) set({ snapshots: snapshots ?? [], isLoading: false });
    } catch (err) {
      console.error('Failed to load versions:', err);
      set({ isLoading: false });
    }
  },

  saveSnapshot: async (label) => {
    const diagramId = useDiagramStore.getState().activeDiagramId;
    // Without a live room the server snapshots what's saved, so save first
    if (!isLiveSynced(diagramId)) await flushPendingSaves();
    await apiSaveDiagram(diagramId, 'manual', label);
    toast(`Saved version "${label}"`, 'success');
    await get().load(diagramId);
  },

  autoSnapshot: async (target) => {
    const diagramId = target ?? useDiagramStore.getState().activeDiagramId;
    try {
      if (!isLiveSynced(diagramId)) await flushPendingSaves();
      await apiSaveDiagram(diagramId, 'auto', 'Auto-save');
      if (get().diagramId === diagramId) await get().load(diagramId);
    } catch (err) {
      console.error('Auto snapshot failed:', err);
    }
  },

  restoreSnapshot: async (snapshotId, options = {}) => {
    const diagramId = useDiagramStore.getState().activeDiagramId;
    try {
      // The backup it takes should hold the last second's edits too
      await flushPendingSaves();
      const { diagram, restored } = await apiRestoreSnapshot(diagramId, snapshotId, options);

      const nested = restored.filter((id) => id !== diagramId);
      const live = isLiveSynced(diagramId);
      // Undo history doesn't span what's replaced here
      if (!live || nested.length > 0) useElementsStore.setState({ history: [], historyIndex: -1 });
      // Live rooms deliver the restore over Y.js; otherwise apply it here
      if (!live) {
        replaceDiagramElements(diagramId, (diagram.elements ?? []) as MavisElement[]);
      }
      // The nested ones this tab has loaded
      if (nested.length > 0) {
        await Promise.all(
          nested.filter(isDiagramLoaded).map(async (id) => {
            const level = await apiGetDiagram(id);
            replaceDiagramElements(id, (level.diagram.elements ?? []) as MavisElement[]);
          }),
        );
        await refreshDiagramTitles();
      }
      toast(
        nested.length > 0
          ? `Restored, with ${nested.length} nested ${nested.length === 1 ? 'diagram' : 'diagrams'}. What was there is saved as a version.`
          : 'Version restored. What was there is saved as a version.',
        'success',
      );
      await get().load(diagramId);
      return true;
    } catch (err) {
      toast(`Couldn't restore that version: ${(err as Error).message}`, 'error');
      return false;
    }
  },
}));
