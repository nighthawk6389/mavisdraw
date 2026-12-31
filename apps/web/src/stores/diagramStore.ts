import { create } from 'zustand';
import { nanoid } from 'nanoid';
import type { Diagram, Layer, Viewport } from '@mavisdraw/types';
import { diagramTitle } from '@mavisdraw/math';

const ROOT_DIAGRAM_ID = 'root-diagram';

function createDefaultLayer(): Layer {
  return {
    id: nanoid(),
    name: 'Layer 1',
    isVisible: true,
    isLocked: false,
    opacity: 100,
    order: 0,
  };
}

function createDefaultDiagram(overrides: Partial<Diagram> = {}): Diagram {
  const now = Date.now();
  return {
    id: nanoid(),
    projectId: 'default-project',
    parentDiagramId: null,
    parentPortalId: null,
    title: 'Untitled Diagram',
    viewBackgroundColor: '#ffffff',
    gridEnabled: true,
    gridSize: 20,
    renderMode: 'clean',
    layers: [createDefaultLayer()],
    createdBy: 'local-user',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export interface DiagramTreeNode {
  diagram: Diagram;
  children: DiagramTreeNode[];
}

interface DiagramState {
  diagrams: Map<string, Diagram>;
  activeDiagramId: string;
  diagramPath: string[];
  viewportCache: Map<string, Viewport>;

  // Actions
  createDiagram: (
    parentDiagramId: string | null,
    parentPortalId: string | null,
    title: string,
  ) => Diagram;
  navigateToDiagram: (diagramId: string) => void;
  navigateUp: () => void;
  navigateToRoot: () => void;
  navigateToPathIndex: (index: number) => void;
  getDiagram: (id: string) => Diagram | undefined;
  getActiveDiagram: () => Diagram | undefined;
  getChildDiagrams: (parentId: string) => Diagram[];
  getDiagramTree: () => DiagramTreeNode[];
  updateDiagram: (id: string, updates: Partial<Diagram>) => void;
  /**
   * Put levels where they are now. Not a change to save with their other
   * details: the server is told of it by itself, or told us.
   */
  moveLevels: (
    places: ReadonlyMap<string, Pick<Diagram, 'parentDiagramId' | 'parentPortalId'>>,
  ) => void;
  deleteDiagram: (id: string) => void;
  saveViewport: (diagramId: string, viewport: Viewport) => void;
  getViewport: (diagramId: string) => Viewport | undefined;
}

/**
 * Compute the breadcrumb path from root to the given diagram.
 * Walks up the parentDiagramId chain and reverses.
 */
function computePath(diagrams: Map<string, Diagram>, targetId: string): string[] {
  const path: string[] = [];
  let currentId: string | null = targetId;
  while (currentId && !path.includes(currentId)) {
    path.unshift(currentId);
    const diagram = diagrams.get(currentId);
    currentId = diagram?.parentDiagramId ?? null;
  }
  return path;
}

/**
 * Collect all descendant diagram IDs recursively.
 */
function collectDescendantIds(diagrams: Map<string, Diagram>, parentId: string): string[] {
  const result: string[] = [];
  for (const [id, diagram] of diagrams) {
    if (diagram.parentDiagramId === parentId) {
      result.push(id);
      result.push(...collectDescendantIds(diagrams, id));
    }
  }
  return result;
}

export function buildTreeForParent(
  diagrams: Map<string, Diagram>,
  parentId: string | null,
): DiagramTreeNode[] {
  const under = new Map<string | null, Diagram[]>();
  for (const diagram of diagrams.values()) {
    const list = under.get(diagram.parentDiagramId);
    if (list) list.push(diagram);
    else under.set(diagram.parentDiagramId, [diagram]);
  }
  const nodesUnder = (id: string | null): DiagramTreeNode[] =>
    (under.get(id) ?? [])
      .sort((a, b) => BY_NAME.compare(a.title, b.title) || a.createdAt - b.createdAt)
      .map((diagram) => ({ diagram, children: nodesUnder(diagram.id) }));
  return nodesUnder(parentId);
}

/** By name, where someone looks for it (made at once, a map's were in any order): 2 before 10. */
const BY_NAME = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export const useDiagramStore = create<DiagramState>((set, get) => {
  // Initialize with a default root diagram
  const rootDiagram = createDefaultDiagram({
    id: ROOT_DIAGRAM_ID,
    title: 'Root Diagram',
  });

  const initialDiagrams = new Map<string, Diagram>();
  initialDiagrams.set(ROOT_DIAGRAM_ID, rootDiagram);

  return {
    diagrams: initialDiagrams,
    activeDiagramId: ROOT_DIAGRAM_ID,
    diagramPath: [ROOT_DIAGRAM_ID],
    viewportCache: new Map<string, Viewport>(),

    createDiagram: (
      parentDiagramId: string | null,
      parentPortalId: string | null,
      title: string,
    ): Diagram => {
      // Children belong to their parent's project and inherit its look
      const parent = parentDiagramId ? get().diagrams.get(parentDiagramId) : undefined;
      const diagram = createDefaultDiagram({
        parentDiagramId,
        parentPortalId,
        title: diagramTitle(title),
        ...(parent
          ? {
              projectId: parent.projectId,
              createdBy: parent.createdBy,
              renderMode: parent.renderMode,
              gridEnabled: parent.gridEnabled,
              gridSize: parent.gridSize,
              viewBackgroundColor: parent.viewBackgroundColor,
            }
          : {}),
      });

      set((prev) => {
        const next = new Map(prev.diagrams);
        next.set(diagram.id, diagram);
        return { diagrams: next };
      });

      return diagram;
    },

    navigateToDiagram: (diagramId: string) => {
      const state = get();
      const targetDiagram = state.diagrams.get(diagramId);
      if (!targetDiagram) return;

      // Compute the path from root to target
      const newPath = computePath(state.diagrams, diagramId);

      set({
        activeDiagramId: diagramId,
        diagramPath: newPath,
      });
    },

    navigateUp: () => {
      const state = get();
      if (state.diagramPath.length <= 1) return; // Already at root

      const parentId = state.diagramPath[state.diagramPath.length - 2];
      const newPath = state.diagramPath.slice(0, -1);

      set({
        activeDiagramId: parentId,
        diagramPath: newPath,
      });
    },

    navigateToRoot: () => {
      const state = get();
      const rootId = state.diagramPath[0];
      if (!rootId) return;

      set({
        activeDiagramId: rootId,
        diagramPath: [rootId],
      });
    },

    navigateToPathIndex: (index: number) => {
      const state = get();
      if (index < 0 || index >= state.diagramPath.length) return;

      const targetId = state.diagramPath[index];
      const newPath = state.diagramPath.slice(0, index + 1);

      set({
        activeDiagramId: targetId,
        diagramPath: newPath,
      });
    },

    getDiagram: (id: string) => {
      return get().diagrams.get(id);
    },

    getActiveDiagram: () => {
      const state = get();
      return state.diagrams.get(state.activeDiagramId);
    },

    getChildDiagrams: (parentId: string) => {
      const results: Diagram[] = [];
      for (const diagram of get().diagrams.values()) {
        if (diagram.parentDiagramId === parentId) {
          results.push(diagram);
        }
      }
      return results;
    },

    getDiagramTree: () => {
      return buildTreeForParent(get().diagrams, null);
    },

    updateDiagram: (id: string, updates: Partial<Diagram>) => {
      set((prev) => {
        const existing = prev.diagrams.get(id);
        if (!existing) return prev;

        const next = new Map(prev.diagrams);
        next.set(id, {
          ...existing,
          ...updates,
          ...(updates.title === undefined ? {} : { title: diagramTitle(updates.title) }),
          // (Never the same again, or a change right after another looks saved with it)
          updatedAt: Math.max(Date.now(), (existing.updatedAt || 0) + 1),
        });
        return { diagrams: next };
      });
    },

    moveLevels: (places) => {
      set((prev) => {
        const next = new Map(prev.diagrams);
        for (const [id, place] of places) {
          const diagram = next.get(id);
          if (diagram) next.set(id, { ...diagram, ...place });
        }
        return { diagrams: next, diagramPath: computePath(next, prev.activeDiagramId) };
      });
    },

    deleteDiagram: (id: string) => {
      const state = get();
      // Don't delete root diagram
      if (state.diagramPath[0] === id) return;

      const descendantIds = collectDescendantIds(state.diagrams, id);
      const allIdsToDelete = [id, ...descendantIds];

      set((prev) => {
        const next = new Map(prev.diagrams);
        for (const deleteId of allIdsToDelete) {
          next.delete(deleteId);
        }

        // If the active diagram was deleted, navigate to parent or root
        let newActiveId = prev.activeDiagramId;
        let newPath = prev.diagramPath;
        if (allIdsToDelete.includes(prev.activeDiagramId)) {
          const deletedDiagram = prev.diagrams.get(id);
          newActiveId = deletedDiagram?.parentDiagramId ?? prev.diagramPath[0];
          newPath = computePath(next, newActiveId);
        }

        return {
          diagrams: next,
          activeDiagramId: newActiveId,
          diagramPath: newPath,
        };
      });
    },

    saveViewport: (diagramId: string, viewport: Viewport) => {
      set((prev) => {
        const next = new Map(prev.viewportCache);
        next.set(diagramId, { ...viewport });
        return { viewportCache: next };
      });
    },

    getViewport: (diagramId: string) => {
      return get().viewportCache.get(diagramId);
    },
  };
});
