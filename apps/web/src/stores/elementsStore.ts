import { create } from 'zustand';
import { nanoid } from 'nanoid';
import type {
  MavisElement,
  ElementType,
  RenderMode,
  RectangleElement,
  EllipseElement,
  DiamondElement,
  TriangleElement,
  CylinderElement,
  QueueElement,
  LinearElement,
  TextElement,
  ImageElement,
  PortalElement,
  FrameElement,
  TableElement,
  Point,
  TrackBinding,
} from '@mavisdraw/types';
import {
  FRAME_STROKE,
  TABLE,
  compareFrames,
  isFrame,
  newGrid,
  withContents,
  BOX_CORNER,
} from '@mavisdraw/math';
import { intoHolders, textById } from '../utils/heldTexts';
import { cellMover } from './cellShapes';
import { nextFrameName, UNNAMED_PORTAL } from '../editor/frameName';
import { wasOnce } from '../editor/movedShapes';
import { useLayerStore } from './layerStore';
import { useDiagramStore } from './diagramStore';
import { componentKeyOf } from '@mavisdraw/llm';
import { levelsUnder, type CopiedLevels } from './copiedLevels';
import {
  boundTextBox,
  isLinear,
  carryBends,
  cascadeDelete,
  attachEnd,
  reglueArrowEndpoints,
  reglueParallels,
  rerouteAroundChanged,
  labelAngleIn,
  labelBoxFor,
  labelSizeIn,
  syncBoundElements,
  withBoundLabels,
} from './elementBindings';
import {
  type HistoryEntry,
  COALESCE_WINDOW_MS,
  MAX_HISTORY,
  applyValues,
  createEntry,
  diffElementMaps,
  isNoopEntry,
  recordChange,
} from './history';
import { withoutOrphans } from './orphans';
import { useSelectionStore } from './selectionStore';
import { styleFor, useStylePrefs } from './stylePrefsStore';
import { useUIStore } from './uiStore';
import {
  alignOffsets,
  arrangeUnits,
  distributeOffsets,
  type ArrangeUnit,
} from '../editor/arrange';
import { zIndexesFor } from '../editor/stacking';
import { LABEL_PADDING } from '@mavisdraw/export/library';
import { savedVersions } from '../services/saveTracker';

export { getBindingEdgePoint } from './elementBindings';
export type { HistoryEntry } from './history';

/**
 * Clamp a bound text element's position and size so its box stays inside the container.
 * Returns clamped { x, y, width, height }.
 */
function clampBoundTextToContainer(
  textX: number,
  textY: number,
  textW: number,
  textH: number,
  container: MavisElement,
): { x: number; y: number; width: number; height: number } {
  const minX = container.x + LABEL_PADDING;
  const minY = container.y + LABEL_PADDING;
  const maxW = Math.max(20, container.width - LABEL_PADDING * 2);
  const maxH = Math.max(20, container.height - LABEL_PADDING * 2);
  const width = Math.max(20, Math.min(textW, maxW));
  const height = Math.max(20, Math.min(textH, maxH));
  const x = Math.max(minX, Math.min(textX, minX + maxW - width));
  const y = Math.max(minY, Math.min(textY, minY + maxH - height));
  return { x, y, width, height };
}

function getElementBounds(el: MavisElement): { minX: number; minY: number; maxX: number; maxY: number } {
  if (el.type === 'line' || el.type === 'arrow' || el.type === 'freedraw') {
    const pts = el.points;
    if (pts.length > 0) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [px, py] of pts) {
        const wx = el.x + px;
        const wy = el.y + py;
        if (wx < minX) minX = wx;
        if (wy < minY) minY = wy;
        if (wx > maxX) maxX = wx;
        if (wy > maxY) maxY = wy;
      }
      return { minX, minY, maxX, maxY };
    }
  }
  return { minX: el.x, minY: el.y, maxX: el.x + el.width, maxY: el.y + el.height };
}


/**
 * Stacking value for new elements: increases monotonically and is unique per
 * client without coordination, so newly drawn shapes land on top for every
 * collaborator. Stays below 2^53.
 */
let zCounter = 0;
export function nextZIndex(): number {
  zCounter = (zCounter + 1) % 1000;
  return Date.now() * 1000 + zCounter;
}

const DEFAULT_STYLE = {
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'none' as const,
  strokeWidth: 2,
  strokeStyle: 'solid' as const,
  roughness: 1,
  renderMode: 'clean' as RenderMode,
  opacity: 100,
  angle: 0,
  layerId: 'default',
  groupIds: [] as string[],
  isLocked: false,
  isDeleted: false,
  boundElements: [] as { id: string; type: string }[],
  version: 1,
};

/**
 * The remembered style for a new element of this type: connectors take no
 * fill, text no outline width; text's font follows the render mode unless
 * one was chosen (clean diagrams got the hand-drawn font).
 */
function preferredStyle(type: ElementType): Partial<MavisElement> & {
  fontFamily?: TextElement['fontFamily'];
  fontSize?: number;
} {
  // The font is chosen separately (preferredFont): it follows the render mode
  const { fontFamily: _font, fontSize: _size, ...style } = styleFor(
    type,
    useStylePrefs.getState().prefs,
  );
  return style as Partial<MavisElement>;
}

/** The font new text gets: the chosen one, else the render mode's. */
export function preferredFont(): TextElement['fontFamily'] {
  return (
    useStylePrefs.getState().prefs.fontFamily ??
    (useUIStore.getState().renderMode === 'sketchy' ? 'hand-drawn' : 'sans-serif')
  );
}

function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

function activeLayerId(): string {
  try {
    return useLayerStore.getState().activeLayerId || 'default';
  } catch {
    return 'default';
  }
}

export type AlignmentType =
  | 'left'
  | 'center-horizontal'
  | 'right'
  | 'top'
  | 'center-vertical'
  | 'bottom';

export type DistributeDirection = 'horizontal' | 'vertical';

export type ZOrderAction = 'front' | 'forward' | 'backward' | 'back';

interface ClipboardData {
  elements: MavisElement[];
  /** What's in the systems among them. */
  levels?: CopiedLevels;
  sourceOffset: Point;
}

/** JSON envelope written to the system clipboard (cross-tab paste). */
export interface ClipboardEnvelope {
  type: 'mavisdraw-clipboard';
  elements: MavisElement[];
  /** What's in the systems among them, for pasting in another project. */
  levels?: CopiedLevels;
}

/** The new systems a paste made. */
export interface CopiedSystems {
  /** Each, and the diagram the one it was copied from opens into. */
  systems: Array<{ id: string; of: string }>;
  /** What each component copied is in its copy. */
  components: ReadonlyMap<string, string>;
  /** All that was pasted: not in a system it was pasted in, as copied. */
  pasted: ReadonlySet<string>;
  /** What was copied with them. */
  levels?: CopiedLevels;
}

/** Told of them, to give each a copy of what's in the one it's from (editor/copiedSystems). */
let fillSystems: ((copies: CopiedSystems) => void) | null = null;

export function onSystemsCopied(fill: NonNullable<typeof fillSystems>): () => void {
  fillSystems = fill;
  return () => {
    if (fillSystems === fill) fillSystems = null;
  };
}

interface ElementsState {
  elements: Map<string, MavisElement>;

  // History for undo/redo
  history: HistoryEntry[];
  historyIndex: number;

  // Internal clipboard
  clipboard: ClipboardData | null;

  // CRUD operations
  addElement: (element: MavisElement) => void;
  updateElement: (id: string, updates: Partial<MavisElement>) => void;
  /** Update without pushing history — use when caller already pushed history (e.g. drag/resize). */
  updateElementSilent: (id: string, updates: Partial<MavisElement>) => void;
  deleteElement: (id: string) => void;
  deleteElements: (ids: string[]) => void;
  /** Remove elements that came to nothing: a text left empty, a copy called off. */
  discardElements: (ids: string[]) => void;

  // Bulk operations
  setElements: (elements: MavisElement[]) => void;
  updateElements: (updates: { id: string; changes: Partial<MavisElement> }[]) => void;
  /**
   * Apply many updates as one store change, without opening an undo step —
   * for pointer gestures (drag, resize) that already run inside a history
   * batch. One Map copy and one change notification per call, however many
   * elements move. Labels stay inside their shapes and bound arrows stay
   * attached, including arrows that move while their target stays put.
   */
  updateElementsSilent: (updates: { id: string; changes: Partial<MavisElement> }[]) => void;

  // Query
  /** An element, or (by its text's id) a table cell's words. */
  getElementById: (id: string) => MavisElement | undefined;
  getElementsByDiagram: (diagramId: string) => MavisElement[];
  getVisibleElements: (diagramId: string) => MavisElement[];

  // History
  /** Where the history is now, to come back to (`takeBackTo`). */
  markHistory: () => HistoryEntry | null;
  /** Undo everything since then as if it never was: there's nothing of it to redo. */
  takeBackTo: (mark: HistoryEntry | null) => void;
  undo: () => void;
  redo: () => void;
  /**
   * Start a new undo step. Pushes with the same `coalesceKey` within a short
   * window share one step (e.g. dragging a slider).
   */
  pushHistory: (coalesceKey?: string) => void;
  /** Group everything until `endHistoryBatch` into a single undo step. */
  beginHistoryBatch: () => void;
  endHistoryBatch: () => void;
  /** Run `fn` with its changes appended to the most recent undo step. */
  amendLastHistoryEntry: (fn: () => void) => void;
  canUndo: () => boolean;
  canRedo: () => boolean;

  // Factory - create element with defaults
  createElement: (
    type: ElementType,
    diagramId: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ) => MavisElement;

  // ── Arrow Binding ──────────────────────────────────────────

  /**
   * Bind an arrow endpoint to a shape.
   * Updates the arrow's startBinding/endBinding and the target shape's boundElements.
   */
  bindArrow: (
    arrowId: string,
    endpoint: 'start' | 'end',
    targetId: string,
    gap: number,
    /** A fixed point on the shape (0–1 across its box) the end stays at. */
    anchor?: [number, number],
    /** Kept at a connection dot whichever way the connector goes. */
    fixed?: boolean,
    /** The table's row or column the end is at, and follows. */
    track?: TrackBinding,
  ) => void;

  /**
   * Unbind an arrow endpoint from its current target.
   */
  unbindArrow: (arrowId: string, endpoint: 'start' | 'end', record?: boolean) => void;

  /**
   * Move an element and keep its label and bound arrows attached.
   * Does not push history: the caller owns the gesture's undo step.
   */
  moveElementWithBindings: (id: string, newX: number, newY: number) => void;

  // ── Text-in-Shape Binding ──────────────────────────────────

  /**
   * Create a text element bound inside a shape (container).
   */
  createBoundText: (containerId: string, text: string) => TextElement;

  // ── Grouping ───────────────────────────────────────────────

  groupElements: (elementIds: string[]) => string;
  ungroupElements: (elementIds: string[]) => void;

  // ── Copy/Paste/Duplicate ────────────────────────────────────

  copyElements: (ids: string[]) => ClipboardEnvelope | null;
  /** Paste the internal clipboard. With `at`, the pasted group is centered there. */
  pasteElements: (diagramId: string, at?: Point, offset?: Point) => MavisElement[];
  /** Load elements from a system-clipboard envelope into the internal clipboard. */
  setClipboardFromEnvelope: (envelope: ClipboardEnvelope) => void;
  /** Copy elements (with their labels) offset by `offset` (default 10, 10). */
  duplicateElements: (ids: string[], offset?: Point) => MavisElement[];

  // ── Alignment ──────────────────────────────────────────────

  alignElements: (ids: string[], alignment: AlignmentType) => void;
  distributeElements: (ids: string[], direction: DistributeDirection) => void;

  // ── Stacking & locking ─────────────────────────────────────

  reorderElements: (ids: string[], action: ZOrderAction) => void;
  setElementsLocked: (ids: string[], locked: boolean) => void;
}

// ── History recording state (module-level, never rendered) ─────────────
/** >0 while applying changes that must not be undoable (remote, loads). */
let unrecordedDepth = 0;
/** >0 while a gesture batch is open: pushHistory() calls are absorbed. */
let batchDepth = 0;

/**
 * Apply changes that should never be undone by the local user: edits that
 * arrive from collaborators, server loads, thumbnail refreshes.
 */
export function withoutHistory<T>(fn: () => T): T {
  unrecordedDepth += 1;
  try {
    return fn();
  } finally {
    unrecordedDepth -= 1;
  }
}

/** What waits for the gesture under way to be over. */
let waiting: Array<() => void> = [];

/** Run `fn` now or, during a gesture, once it's over: it can still be called off. */
export function onceSettled(fn: () => void): void {
  if (batchDepth > 0) waiting.push(fn);
  else fn();
}

function leaveBatch(): void {
  batchDepth = Math.max(0, batchDepth - 1);
  if (batchDepth > 0 || waiting.length === 0) return;
  const settled = waiting;
  waiting = [];
  for (const fn of settled) fn();
}

/** Alias used by the collaboration layer for readability. */
export const applyRemoteChanges = withoutHistory;

/** Told which elements an undo or redo just changed (e.g. to rename a component everywhere). */
const historyListeners = new Set<(changedIds: string[]) => void>();

export function onHistoryApplied(listener: (changedIds: string[]) => void): () => void {
  historyListeners.add(listener);
  return () => historyListeners.delete(listener);
}

function notifyHistoryApplied(changedIds: string[]) {
  for (const listener of historyListeners) listener(changedIds);
}

/** True while applying changes that aren't the local user's edits (remote, loads). */
export function isApplyingUnrecorded(): boolean {
  return unrecordedDepth > 0;
}

/**
 * A connector the app routes (`autoRoute`) that someone reshapes by hand,
 * or gives another routing, keeps their shape from then on.
 */
function handEdited(current: MavisElement, changes: Partial<MavisElement>): Partial<MavisElement> {
  if (!(current as LinearElement).autoRoute || isApplyingUnrecorded()) return changes;
  if ('autoRoute' in changes || !('points' in changes || 'routingMode' in changes)) return changes;
  return { ...changes, autoRoute: false } as Partial<MavisElement>;
}

/**
 * The map with an undo step taken back (`before`) or done again (`after`).
 * A shape that goes away with it comes back as it was, not as we made it; so
 * does what a teammate has put on it since, which goes away with it too.
 */
function steppedTo(
  elements: Map<string, MavisElement>,
  entry: HistoryEntry,
  to: 'before' | 'after',
): Map<string, MavisElement> {
  const from = to === 'before' ? 'after' : 'before';
  const next = new Map(elements);
  applyValues(next, entry[to], entry[from]);
  const changed = new Set(entry[to].keys());
  const isLive = (el?: MavisElement) => !!el && !el.isDeleted;
  const gone = Array.from(changed).filter(
    (id) => isLive(elements.get(id)) && !isLive(next.get(id)),
  );
  // (As they were, with whatever others have changed on them)
  for (const id of gone) entry[from].set(id, elements.get(id));
  for (const id of withoutOrphans(next, changed, new Set(gone))) {
    entry[from].set(id, elements.get(id));
    entry[to].set(id, next.get(id));
  }
  return next;
}

/** Shared logic for updating a single element (keeps labels and arrows attached). */
function applyElementUpdate(
  set: (fn: (prev: ElementsState) => Partial<ElementsState>) => void,
  id: string,
  updates: Partial<MavisElement>,
) {
  set((prev) => {
    const next = new Map(prev.elements);
    const current = next.get(id);
    if (!current) return prev;

    const cells = cellMover(prev.elements);
    const merged = cells.fit(current, {
      ...current,
      ...handEdited(current, updates),
      version: current.version + 1,
      updatedAt: Date.now(),
    } as MavisElement);

    // Keep bound text inside its container (connector labels re-centre instead)
    let containerToSync: string | null = null;
    if (merged.type === 'text' && merged.containerId) {
      const container = next.get(merged.containerId);
      if (container && !container.isDeleted) {
        if (isLinear(container)) {
          containerToSync = container.id;
        } else if (container.icon || container.labelSide) {
          // Clear of the shape's icon (or beside it), for the words it has now
          Object.assign(merged, labelBoxFor(container, merged as TextElement));
        } else {
          Object.assign(
            merged,
            clampBoundTextToContainer(merged.x, merged.y, merged.width, merged.height, container),
            // On a sticky note, as large as its words leave room for
            labelSizeIn(container, merged as TextElement),
          );
        }
      }
    }

    next.set(id, merged);
    // (A new picture of what's inside a card moves nothing joined to it)
    if (Object.keys(updates).every((key) => key === 'thumbnailDataUrl')) return { elements: next };
    const along = cells.move(next, new Set([id]));
    carryBends(prev.elements, next, [id, ...along]);
    for (const changed of [id, ...along]) syncBoundElements(next, changed);
    if (containerToSync) syncBoundElements(next, containerToSync);
    // A connector switched to elbow (or back) attaches by the new rules, and
    // others joining the same two shapes make room (or close up)
    if ('routingMode' in updates) {
      reglueArrowEndpoints(next, id);
      reglueParallels(next, id);
    }
    // Connectors the app routes find their way around it (or straight again)
    rerouteAroundChanged(prev.elements, next, [id, ...along]);

    return { elements: next };
  });
}

/** Select these again, as far as they still exist (labels count as their shape). */
function restoreSelection(ids: string[] | undefined): void {
  if (!ids) return;
  const elements = useElementsStore.getState().elements;
  const live = ids.filter((id) => {
    const el = elements.get(id);
    return !!el && !el.isDeleted;
  });
  useSelectionStore.getState().selectMultiple(live);
}

/**
 * Move whole units (a group, or a shape) by their offsets in one update and
 * one undo step; labels and connectors follow their shapes.
 */
function moveUnits(
  get: () => ElementsState,
  set: (fn: (prev: ElementsState) => Partial<ElementsState>) => void,
  units: ArrangeUnit[],
  offsets: { dx: number; dy: number }[],
): void {
  if (offsets.every((o) => Math.abs(o.dx) < 0.01 && Math.abs(o.dy) < 0.01)) return;
  get().pushHistory();
  set((prev) => {
    const next = new Map(prev.elements);
    const now = Date.now();
    units.forEach((unit, i) => {
      const { dx, dy } = offsets[i];
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
      for (const id of unit.ids) {
        const el = next.get(id);
        if (!el) continue;
        next.set(id, {
          ...el,
          x: el.x + dx,
          y: el.y + dy,
          version: el.version + 1,
          updatedAt: now,
        } as MavisElement);
      }
    });
    const moved = units.flatMap((unit) => unit.ids);
    carryBends(prev.elements, next, moved);
    for (const id of moved) syncBoundElements(next, id);
    return { elements: next };
  });
}

/** The rows and columns of a table drawn this large: near their usual size, filling it. */
export function tableGridFor(
  width: number,
  height: number,
): { rows: number; columns: number; rowSize: number; columnSize: number } {
  const columns = Math.min(30, Math.max(1, Math.round(width / TABLE.column)));
  const rows = Math.min(60, Math.max(1, Math.round(height / TABLE.row)));
  return {
    rows,
    columns,
    rowSize: Math.max(TABLE.minRow, height / rows),
    columnSize: Math.max(TABLE.minColumn, width / columns),
  };
}

export const useElementsStore = create<ElementsState>((set, get) => ({
  elements: new Map<string, MavisElement>(),
  history: [],
  historyIndex: -1,
  clipboard: null,

  addElement: (element: MavisElement) => {
    get().pushHistory();
    set((prev) => {
      const next = new Map(prev.elements);
      next.set(element.id, element);
      rerouteAroundChanged(prev.elements, next, [element.id]);
      return { elements: next };
    });
  },

  updateElement: (id: string, updates: Partial<MavisElement>) => {
    const state = get();
    // (A cell's words: a change to its table; a name: to what it's of)
    const [change] = intoHolders(state.elements, [{ id, changes: updates }]);
    if (!change || !state.elements.has(change.id)) return;
    state.pushHistory();
    applyElementUpdate(set, change.id, change.changes);
  },

  updateElementSilent: (id: string, updates: Partial<MavisElement>) => {
    const { elements } = get();
    const [change] = intoHolders(elements, [{ id, changes: updates }]);
    if (!change || !elements.has(change.id)) return;
    applyElementUpdate(set, change.id, change.changes);
  },

  updateElementsSilent: (changes: { id: string; changes: Partial<MavisElement> }[]) => {
    const state = get();
    const updates = intoHolders(state.elements, changes);
    if (!updates.some((u) => state.elements.has(u.id))) return;
    set((prev) => {
      const next = new Map(prev.elements);
      const now = Date.now();
      const changed: string[] = [];
      const cells = cellMover(prev.elements);
      for (const { id, changes } of updates) {
        const current = next.get(id);
        if (!current) continue;
        next.set(
          id,
          cells.fit(current, {
            ...current,
            ...handEdited(current, changes),
            version: current.version + 1,
            updatedAt: now,
          } as MavisElement),
        );
        changed.push(id);
      }
      changed.push(...cells.move(next, new Set(changed)));
      const connectorsWithLabels = new Set<string>();
      for (const id of changed) {
        const el = next.get(id)!;
        // A label moved on its own stays inside its shape (a connector's
        // label is re-centred on it instead)
        if (el.type === 'text' && el.containerId) {
          const container = next.get(el.containerId);
          if (container && !container.isDeleted && isLinear(container)) {
            connectorsWithLabels.add(container.id);
          } else if (
            container &&
            !container.isDeleted &&
            (container.icon || container.labelSide)
          ) {
            // Clear of the shape's icon (or beside it), for the words it has now
            next.set(id, { ...el, ...labelBoxFor(container, el as TextElement) } as MavisElement);
          } else if (container && !container.isDeleted) {
            next.set(id, {
              ...el,
              ...clampBoundTextToContainer(el.x, el.y, el.width, el.height, container),
              ...labelSizeIn(container, el as TextElement),
            } as MavisElement);
          }
        }
      }
      carryBends(prev.elements, next, changed);
      for (const id of changed) syncBoundElements(next, id);
      for (const id of connectorsWithLabels) syncBoundElements(next, id);
      for (const id of changed) reglueArrowEndpoints(next, id);
      // Connectors that changed how they run: others joining the same two
      // shapes make room (or close up), as for one changed on its own
      for (const { id, changes } of updates) {
        if ('routingMode' in changes || 'autoRoute' in changes) reglueParallels(next, id);
      }
      rerouteAroundChanged(prev.elements, next, changed);
      return { elements: next };
    });
  },

  updateElements: (changes: { id: string; changes: Partial<MavisElement> }[]) => {
    const state = get();
    const updates = intoHolders(state.elements, changes);
    if (!updates.some((u) => state.elements.has(u.id))) return;

    state.pushHistory();
    set((prev) => {
      const next = new Map(prev.elements);
      const cells = cellMover(prev.elements);
      for (const { id, changes } of updates) {
        const current = next.get(id);
        if (current) {
          next.set(
            id,
            cells.fit(current, {
              ...current,
              ...handEdited(current, changes),
              version: current.version + 1,
              updatedAt: Date.now(),
            } as MavisElement),
          );
        }
      }
      const changed = updates.map((u) => u.id);
      changed.push(...cells.move(next, new Set(changed)));
      carryBends(prev.elements, next, changed);
      for (const id of changed) syncBoundElements(next, id);
      rerouteAroundChanged(prev.elements, next, changed);
      return { elements: next };
    });
  },

  deleteElement: (id: string) => {
    get().deleteElements([id]);
  },

  deleteElements: (ids: string[]) => {
    const state = get();
    if (!ids.some((id) => state.elements.has(id))) return;

    state.pushHistory();
    set((prev) => {
      const next = new Map(prev.elements);
      const deleted = cascadeDelete(next, ids);
      rerouteAroundChanged(prev.elements, next, deleted);
      return deleted.size > 0 ? { elements: next } : prev;
    });
  },

  discardElements: (ids: string[]) => {
    set((prev) => {
      const next = new Map(prev.elements);
      let changed = false;
      for (const id of ids) {
        const el = next.get(id);
        if (!el) continue;
        // (Saved meanwhile, it's deleted: only that takes it off the server)
        if (savedVersions(el.diagramId)?.has(id)) {
          next.set(id, { ...el, isDeleted: true, version: el.version + 1, updatedAt: Date.now() });
        } else {
          next.delete(id);
        }
        changed = true;
        // Drop back-references from the label's container
        if (el.type === 'text' && el.containerId) {
          const container = next.get(el.containerId);
          if (container) {
            next.set(container.id, {
              ...container,
              boundElements: container.boundElements.filter((b) => b.id !== id),
              version: container.version + 1,
              updatedAt: Date.now(),
            } as MavisElement);
          }
        }
      }
      return changed ? { elements: next } : prev;
    });
  },

  setElements: (elements: MavisElement[]) => {
    const map = new Map<string, MavisElement>();
    for (const el of elements) {
      map.set(el.id, el);
    }
    set({ elements: map, history: [], historyIndex: -1 });
  },

  getElementById: (id: string) => {
    const { elements } = get();
    return elements.get(id) ?? textById(elements, id) ?? undefined;
  },

  getElementsByDiagram: (diagramId: string) => {
    const results: MavisElement[] = [];
    for (const element of get().elements.values()) {
      if (element.diagramId === diagramId) {
        results.push(element);
      }
    }
    return results;
  },

  getVisibleElements: (diagramId: string) => {
    const results: MavisElement[] = [];
    for (const element of get().elements.values()) {
      if (element.diagramId === diagramId && !element.isDeleted) {
        results.push(element);
      }
    }
    return results;
  },

  // ── History ──────────────────────────────────────────────────

  pushHistory: (coalesceKey?: string) => {
    if (batchDepth > 0) return;
    const { history, historyIndex } = get();
    const now = Date.now();
    const top = historyIndex >= 0 ? history[historyIndex] : undefined;
    const atEnd = historyIndex === history.length - 1;

    // Reuse an empty step (e.g. a click that didn't change anything)
    if (top && atEnd && top.before.size === 0) {
      top.key = coalesceKey;
      top.time = now;
      top.selectionBefore = Array.from(useSelectionStore.getState().selectedIds);
      return;
    }

    // Coalesce rapid repeated changes of the same kind into one step
    if (coalesceKey && top && atEnd && top.key === coalesceKey && now - top.time < COALESCE_WINDOW_MS) {
      top.time = now;
      return;
    }

    const trimmed = history.slice(0, historyIndex + 1);
    const entry = createEntry(coalesceKey, now);
    entry.selectionBefore = Array.from(useSelectionStore.getState().selectedIds);
    trimmed.push(entry);
    if (trimmed.length > MAX_HISTORY) trimmed.shift();
    set({ history: trimmed, historyIndex: trimmed.length - 1 });
  },

  beginHistoryBatch: () => {
    if (batchDepth === 0) get().pushHistory();
    batchDepth += 1;
  },

  endHistoryBatch: () => leaveBatch(),

  amendLastHistoryEntry: (fn: () => void) => {
    const { history, historyIndex } = get();
    if (historyIndex < 0 || historyIndex !== history.length - 1) {
      fn();
      return;
    }
    batchDepth += 1;
    try {
      fn();
    } finally {
      leaveBatch();
    }
  },

  markHistory: () => {
    const { history, historyIndex } = get();
    // (An empty step is used for what's next)
    let idx = historyIndex;
    while (idx >= 0 && history[idx].before.size === 0) idx--;
    return history[idx] ?? null;
  },

  takeBackTo: (mark: HistoryEntry | null) => {
    const to = mark ? get().history.indexOf(mark) : -1;
    if (mark && to < 0) return;
    const { history } = get();
    while (history.some((entry, i) => i > to && i <= get().historyIndex && !isNoopEntry(entry))) {
      get().undo();
    }
    set({ history: history.slice(0, to + 1), historyIndex: to });
  },

  undo: () => {
    const { history, historyIndex } = get();
    let idx = historyIndex;
    while (idx >= 0 && isNoopEntry(history[idx])) idx--;
    if (idx < 0) {
      if (historyIndex >= 0) set({ historyIndex: -1 });
      return;
    }
    const entry = history[idx];
    entry.selectionAfter = Array.from(useSelectionStore.getState().selectedIds);
    set((prev) => ({ elements: steppedTo(prev.elements, entry, 'before'), historyIndex: idx - 1 }));
    notifyHistoryApplied(Array.from(entry.before.keys()));
    // What was selected before the change is selected again (Excalidraw, Figma)
    restoreSelection(entry.selectionBefore);
  },

  redo: () => {
    const { history, historyIndex } = get();
    let idx = historyIndex + 1;
    while (idx < history.length && isNoopEntry(history[idx])) idx++;
    if (idx >= history.length) return;
    const entry = history[idx];
    set((prev) => ({ elements: steppedTo(prev.elements, entry, 'after'), historyIndex: idx }));
    notifyHistoryApplied(Array.from(entry.after.keys()));
    restoreSelection(entry.selectionAfter);
  },

  canUndo: () => {
    const { history, historyIndex } = get();
    for (let i = historyIndex; i >= 0; i--) {
      if (!isNoopEntry(history[i])) return true;
    }
    return false;
  },

  canRedo: () => {
    const { history, historyIndex } = get();
    for (let i = historyIndex + 1; i < history.length; i++) {
      if (!isNoopEntry(history[i])) return true;
    }
    return false;
  },

  createElement: (
    type: ElementType,
    diagramId: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ): MavisElement => {
    const now = Date.now();
    const base = {
      id: nanoid(),
      diagramId,
      x,
      y,
      width,
      height,
      ...DEFAULT_STYLE,
      ...preferredStyle(type),
      seed: newSeed(),
      layerId: activeLayerId(),
      zIndex: nextZIndex(),
      updatedAt: now,
    };

    switch (type) {
      case 'rectangle':
        return { ...base, type: 'rectangle', roundness: BOX_CORNER } as RectangleElement;

      case 'ellipse':
        return { ...base, type: 'ellipse' } as EllipseElement;

      case 'diamond':
        return { ...base, type: 'diamond' } as DiamondElement;

      case 'triangle':
        return { ...base, type: 'triangle' } as TriangleElement;

      case 'cylinder':
        return { ...base, type: 'cylinder' } as CylinderElement;

      case 'queue':
        return { ...base, type: 'queue' } as QueueElement;

      case 'line':
        return {
          ...base,
          type: 'line',
          points: [
            [0, 0],
            [width, height],
          ],
          startBinding: null,
          endBinding: null,
          // The routing last picked (preferredStyle)
          routingMode: (base as Partial<LinearElement>).routingMode ?? 'straight',
          startArrowhead: 'none',
          endArrowhead: 'none',
        } as LinearElement;

      case 'arrow':
        return {
          ...base,
          type: 'arrow',
          points: [
            [0, 0],
            [width, height],
          ],
          startBinding: null,
          endBinding: null,
          // The routing and arrowheads last picked (preferredStyle)
          routingMode: (base as Partial<LinearElement>).routingMode ?? 'straight',
          startArrowhead: (base as Partial<LinearElement>).startArrowhead ?? 'none',
          endArrowhead: (base as Partial<LinearElement>).endArrowhead ?? 'arrow',
        } as LinearElement;

      case 'freedraw':
        return {
          ...base,
          type: 'freedraw',
          points: [[0, 0]],
          startBinding: null,
          endBinding: null,
          routingMode: 'straight',
          startArrowhead: 'none',
          endArrowhead: 'none',
        } as LinearElement;

      case 'text':
        return {
          ...base,
          type: 'text',
          text: '',
          fontSize: useStylePrefs.getState().prefs.fontSize ?? 20,
          fontFamily: preferredFont(),
          textAlign: 'left',
          verticalAlign: 'top',
          containerId: null,
          lineHeight: 1.25,
          strokeWidth: 0,
        } as TextElement;

      case 'image':
        return {
          ...base,
          type: 'image',
          imageUrl: '',
          aspectRatio: width / (height || 1),
        } as ImageElement;

      case 'portal':
        return {
          ...base,
          type: 'portal',
          targetDiagramId: '',
          label: UNNAMED_PORTAL,
          thumbnailDataUrl: null,
          portalStyle: 'card',
          githubLink: null,
        } as PortalElement;

      case 'frame':
        // Always the same quiet outline, whatever shapes were last given
        return {
          ...base,
          ...DEFAULT_STYLE,
          type: 'frame',
          strokeColor: FRAME_STROKE,
          strokeWidth: 1,
          name: nextFrameName(get().elements.values(), diagramId),
        } as FrameElement;

      case 'table': {
        // As many cells as fit in what was drawn, sharing it evenly
        const grid = tableGridFor(width, height);
        return {
          ...base,
          ...DEFAULT_STYLE,
          type: 'table',
          strokeColor: TABLE.stroke,
          backgroundColor: TABLE.background,
          fillStyle: 'solid',
          strokeWidth: 1,
          fontSize: TABLE.fontSize,
          fontFamily: preferredFont(),
          ...newGrid(() => nanoid(6), grid, grid),
        } as TableElement;
      }

      default: {
        const _exhaustive: never = type;
        throw new Error(`Unknown element type: ${_exhaustive}`);
      }
    }
  },

  // ── Arrow Binding ──────────────────────────────────────────

  bindArrow: (
    arrowId: string,
    endpoint: 'start' | 'end',
    targetId: string,
    gap: number,
    anchor?: [number, number],
    fixed?: boolean,
    track?: TrackBinding,
  ) => {
    const state = get();
    const arrow = state.elements.get(arrowId);
    const target = state.elements.get(targetId);
    if (!arrow || !target) return;
    if (arrow.type !== 'arrow' && arrow.type !== 'line') return;

    state.pushHistory();
    set((prev) => {
      if (!prev.elements.has(arrowId)) return prev;
      const next = new Map(prev.elements);
      attachEnd(next, arrowId, endpoint, {
        elementId: targetId,
        gap,
        ...(anchor && { anchor }),
        ...(anchor && fixed && { fixed }),
        ...(anchor && track && { track }),
      });
      // Others joining the same two shapes make room for it
      reglueParallels(next, arrowId);
      reglueArrowEndpoints(next, arrowId);
      return { elements: next };
    });
  },

  unbindArrow: (arrowId: string, endpoint: 'start' | 'end', record = true) => {
    const state = get();
    const arrow = state.elements.get(arrowId) as LinearElement | undefined;
    if (!arrow) return;

    const binding = endpoint === 'start' ? arrow.startBinding : arrow.endBinding;
    if (!binding) return;

    const targetId = binding.elementId;
    const otherBinding = endpoint === 'start' ? arrow.endBinding : arrow.startBinding;

    // Inside a gesture the change belongs to the gesture's own undo step
    if (record) state.pushHistory();
    set((prev) => {
      const next = new Map(prev.elements);

      const currentArrow = next.get(arrowId) as LinearElement | undefined;
      if (!currentArrow) return prev;

      next.set(arrowId, {
        ...currentArrow,
        ...(endpoint === 'start' ? { startBinding: null } : { endBinding: null }),
        version: currentArrow.version + 1,
        updatedAt: Date.now(),
      } as LinearElement);

      // Keep the back-reference if the other end is bound to the same shape
      const currentTarget = next.get(targetId);
      if (currentTarget && otherBinding?.elementId !== targetId) {
        next.set(targetId, {
          ...currentTarget,
          boundElements: currentTarget.boundElements.filter((b) => b.id !== arrowId),
          version: currentTarget.version + 1,
          updatedAt: Date.now(),
        } as MavisElement);
      }

      return { elements: next };
    });
  },

  moveElementWithBindings: (id: string, newX: number, newY: number) => {
    if (!get().elements.has(id)) return;

    set((prev) => {
      const next = new Map(prev.elements);
      const current = next.get(id);
      if (!current) return prev;

      let finalX = newX;
      let finalY = newY;
      // Keep bound text inside its container when moving the text itself
      if (current.type === 'text' && current.containerId) {
        const container = next.get(current.containerId);
        if (container?.labelSide && !container.isDeleted) {
          ({ x: finalX, y: finalY } = labelBoxFor(container, current));
        } else if (container && !container.isDeleted) {
          const clamped = clampBoundTextToContainer(
            newX,
            newY,
            current.width,
            current.height,
            container,
          );
          finalX = clamped.x;
          finalY = clamped.y;
        }
      }

      next.set(id, {
        ...current,
        x: finalX,
        y: finalY,
        version: current.version + 1,
        updatedAt: Date.now(),
      } as MavisElement);

      syncBoundElements(next, id);
      return { elements: next };
    });
  },

  // ── Text-in-Shape Binding ──────────────────────────────────

  createBoundText: (containerId: string, text: string): TextElement => {
    const state = get();
    const container = state.elements.get(containerId);
    if (!container) throw new Error(`Container ${containerId} not found`);

    const connector = isLinear(container);
    const textEl: TextElement = {
      id: nanoid(),
      type: 'text',
      diagramId: container.diagramId,
      ...boundTextBox(container),
      text,
      fontSize: connector ? 16 : (useStylePrefs.getState().prefs.fontSize ?? 20),
      fontFamily: preferredFont(),
      textAlign: 'center',
      verticalAlign: 'middle',
      containerId,
      lineHeight: 1.25,
      ...DEFAULT_STYLE,
      // Turned with its shape from the start (a connector's stays level)
      angle: labelAngleIn(container),
      seed: newSeed(),
      layerId: container.layerId,
      zIndex: container.zIndex,
      strokeWidth: 0,
      updatedAt: Date.now(),
    };
    Object.assign(textEl, labelSizeIn(container, textEl));

    state.pushHistory();
    set((prev) => {
      const next = new Map(prev.elements);
      next.set(textEl.id, textEl);

      const currentContainer = next.get(containerId);
      if (currentContainer) {
        next.set(containerId, {
          ...currentContainer,
          boundElements: [...currentContainer.boundElements, { id: textEl.id, type: 'text' }],
          version: currentContainer.version + 1,
          updatedAt: Date.now(),
        } as MavisElement);
      }

      return { elements: next };
    });

    return textEl;
  },

  // ── Grouping ───────────────────────────────────────────────

  groupElements: (elementIds: string[]): string => {
    if (elementIds.length < 2) return '';

    const groupId = nanoid();
    get().pushHistory();

    set((prev) => {
      const next = new Map(prev.elements);
      for (const id of elementIds) {
        const el = next.get(id);
        if (el && !el.isDeleted) {
          next.set(id, {
            ...el,
            groupIds: [groupId, ...el.groupIds],
            version: el.version + 1,
            updatedAt: Date.now(),
          } as MavisElement);
        }
      }
      return { elements: next };
    });

    return groupId;
  },

  ungroupElements: (elementIds: string[]) => {
    const state = get();

    const groupCounts = new Map<string, number>();
    for (const id of elementIds) {
      const el = state.elements.get(id);
      if (el && el.groupIds.length > 0) {
        const outermostGroup = el.groupIds[0];
        groupCounts.set(outermostGroup, (groupCounts.get(outermostGroup) || 0) + 1);
      }
    }

    if (groupCounts.size === 0) return;

    let targetGroupId = '';
    let maxCount = 0;
    for (const [gid, count] of groupCounts) {
      if (count > maxCount) {
        maxCount = count;
        targetGroupId = gid;
      }
    }

    if (!targetGroupId) return;

    state.pushHistory();
    set((prev) => {
      const next = new Map(prev.elements);
      for (const [id, el] of next) {
        if (el.groupIds.includes(targetGroupId)) {
          next.set(id, {
            ...el,
            groupIds: el.groupIds.filter((gid) => gid !== targetGroupId),
            version: el.version + 1,
            updatedAt: Date.now(),
          } as MavisElement);
        }
      }
      return { elements: next };
    });
  },

  // ── Copy/Paste/Duplicate ────────────────────────────────────

  copyElements: (ids: string[]): ClipboardEnvelope | null => {
    const state = get();
    const elementsToCopy: MavisElement[] = [];
    let minX = Infinity;
    let minY = Infinity;

    // Labels travel with their shapes, and what's in a frame with it
    for (const id of withBoundLabels(state.elements, withContents(state.elements, ids))) {
      const el = state.elements.get(id);
      if (el && !el.isDeleted) {
        elementsToCopy.push({ ...el });
        minX = Math.min(minX, el.x);
        minY = Math.min(minY, el.y);
      }
    }

    if (elementsToCopy.length === 0) return null;

    const inside = levelsUnder(elementsToCopy, useDiagramStore.getState().diagrams, state.elements);
    const levels = inside.diagrams.length > 0 ? { levels: inside } : {};
    set({
      clipboard: {
        elements: elementsToCopy,
        ...levels,
        sourceOffset: { x: minX, y: minY },
      },
    });

    return { type: 'mavisdraw-clipboard', elements: elementsToCopy, ...levels };
  },

  setClipboardFromEnvelope: (envelope: ClipboardEnvelope) => {
    const known = <T extends { id: string }>(items: T[]) =>
      items.filter((item) => item && typeof item.id === 'string');
    const elements = known(envelope.elements);
    if (elements.length === 0) return;
    let minX = Infinity;
    let minY = Infinity;
    for (const el of elements) {
      minX = Math.min(minX, el.x);
      minY = Math.min(minY, el.y);
    }
    const { diagrams, elements: inside } = envelope.levels ?? {};
    const levels =
      Array.isArray(diagrams) && Array.isArray(inside)
        ? { levels: { diagrams: known(diagrams), elements: known(inside) } }
        : {};
    set({ clipboard: { elements, ...levels, sourceOffset: { x: minX, y: minY } } });
  },

  pasteElements: (diagramId: string, at?: Point, offset?: Point): MavisElement[] => {
    const state = get();
    const clipData = state.clipboard;
    if (!clipData || clipData.elements.length === 0) return [];

    // Where to put the pasted group: centered on `at`, or nudged from the source
    let dx = offset?.x ?? 10;
    let dy = offset?.y ?? 10;
    if (at) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const el of clipData.elements) {
        const b = getElementBounds(el);
        minX = Math.min(minX, b.minX);
        minY = Math.min(minY, b.minY);
        maxX = Math.max(maxX, b.maxX);
        maxY = Math.max(maxY, b.maxY);
      }
      dx = at.x - (minX + maxX) / 2;
      dy = at.y - (minY + maxY) / 2;
    }

    const idMap = new Map<string, string>();
    const groupIdMap = new Map<string, string>();
    for (const original of clipData.elements) {
      idMap.set(original.id, nanoid());
    }

    // Keep relative stacking but land on top of existing content
    const sortedByZ = [...clipData.elements].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
    const zFor = new Map<string, number>();
    for (const el of sortedByZ) zFor.set(el.id, nextZIndex());

    const newElements: MavisElement[] = clipData.elements.map((original) => {
      const newGroupIds = original.groupIds.map((gid) => {
        if (!groupIdMap.has(gid)) groupIdMap.set(gid, nanoid());
        return groupIdMap.get(gid)!;
      });

      const el = {
        ...original,
        id: idMap.get(original.id)!,
        diagramId,
        x: original.x + dx,
        y: original.y + dy,
        groupIds: newGroupIds,
        isDeleted: false,
        isLocked: false,
        zIndex: zFor.get(original.id),
        version: 1,
        updatedAt: Date.now(),
        // Only references to elements that were pasted along survive
        boundElements: original.boundElements
          .filter((b) => idMap.has(b.id))
          .map((b) => ({ id: idMap.get(b.id)!, type: b.type })),
      } as MavisElement;

      // Cut and pasted, it's still the one that was there; a copy isn't
      if (state.elements.get(original.id)?.isDeleted) el.was = wasOnce(original);
      else delete el.was;

      if (el.type === 'arrow' || el.type === 'line' || el.type === 'freedraw') {
        const start = el.startBinding ? idMap.get(el.startBinding.elementId) : undefined;
        const end = el.endBinding ? idMap.get(el.endBinding.elementId) : undefined;
        el.startBinding = start && el.startBinding ? { ...el.startBinding, elementId: start } : null;
        el.endBinding = end && el.endBinding ? { ...el.endBinding, elementId: end } : null;
      }

      if (el.type === 'text' && el.containerId) {
        el.containerId = idMap.get(el.containerId) ?? null;
      }

      return el;
    });

    // Identity (docs/model-layer.md): a copy on another diagram shows the same
    // component; a second copy on the same diagram is a new one. A cut and
    // paste is a move, so it keeps its component.
    const clipById = new Map(clipData.elements.map((e) => [e.id, e]));
    const onTarget = new Set<string>();
    const systems: CopiedSystems['systems'] = [];
    const components = new Map<string, string>();
    for (const el of state.elements.values()) {
      if (el.diagramId !== diagramId || el.isDeleted) continue;
      const key = componentKeyOf(el, state.elements);
      if (key) onTarget.add(key);
    }
    clipData.elements.forEach((original, i) => {
      const copy = newElements[i];
      const key = componentKeyOf({ ...original, isDeleted: false } as MavisElement, clipById);
      const target = original.type === 'portal' ? original.targetDiagramId : null;
      // (Put in itself, it would open where it is)
      const same = !!key && !onTarget.has(key) && target !== diagramId;
      if (same) {
        copy.componentId = key;
        onTarget.add(key);
      } else {
        delete copy.componentId;
      }
      if (key && !components.has(key)) components.set(key, copy.componentId ?? copy.id);
      if (copy.type === 'portal') {
        // The same component opens into the same diagram (if it's in this
        // project); a new one has a copy of what's in it
        const shared = same && target && useDiagramStore.getState().diagrams.has(target);
        copy.targetDiagramId = shared ? target : '';
        if (target && !shared) systems.push({ id: copy.id, of: target });
      }
    });

    state.pushHistory();
    set((prev) => {
      const next = new Map(prev.elements);
      for (const el of newElements) {
        next.set(el.id, el);
      }
      return { elements: next };
    });
    if (systems.length === 0) return newElements;

    const pasted = new Set(newElements.map((el) => el.id));
    fillSystems?.({ systems, components, pasted, levels: clipData.levels });
    const { elements } = get();
    return newElements.map((el) => elements.get(el.id) ?? el);
  },

  duplicateElements: (ids: string[], offset?: Point): MavisElement[] => {
    const state = get();
    const previousClipboard = state.clipboard;
    const envelope = state.copyElements(ids);
    if (!envelope) return [];
    const diagramId = envelope.elements[0].diagramId;
    const pasted = get().pasteElements(diagramId, undefined, offset);
    // Duplicating shouldn't clobber what the user copied
    set({ clipboard: previousClipboard });
    return pasted;
  },

  // ── Alignment ──────────────────────────────────────────────

  alignElements: (ids: string[], alignment: AlignmentType) => {
    const units = arrangeUnits(get().elements, ids);
    if (units.length < 2) return;
    moveUnits(get, set, units, alignOffsets(units, alignment));
  },

  distributeElements: (ids: string[], direction: DistributeDirection) => {
    const units = arrangeUnits(get().elements, ids);
    if (units.length < 3) return;
    moveUnits(get, set, units, distributeOffsets(units, direction));
  },

  // ── Stacking & locking ─────────────────────────────────────

  reorderElements: (ids: string[], action: ZOrderAction) => {
    const state = get();
    // (Frames are always beneath the rest: nothing to reorder)
    const targets = ids
      .map((id) => state.elements.get(id))
      .filter((el): el is MavisElement => !!el && !el.isDeleted && !isFrame(el));
    if (targets.length === 0) return;
    const diagramId = targets[0].diagramId;

    // Current stacking order of the diagram (labels excluded: they follow their shape)
    const ordered = sortByStacking(
      Array.from(state.elements.values()).filter(
        (el) =>
          el.diagramId === diagramId &&
          !el.isDeleted &&
          !isFrame(el) &&
          !(el.type === 'text' && el.containerId),
      ),
    );
    const moving = new Set(targets.filter((t) => !(t.type === 'text' && t.containerId)).map((t) => t.id));
    if (moving.size === 0) return;

    const result = reorder(ordered.map((el) => el.id), moving, action);
    if (result.every((id, i) => id === ordered[i].id)) return;

    // Only what moved gets a new value, between its new neighbours; if the
    // values can't fit (ties, too close), the diagram is renumbered
    const current = new Map(ordered.map((el) => [el.id, el.zIndex ?? 0]));
    const newZ =
      zIndexesFor(result, current, moving) ?? new Map(result.map((id, index) => [id, index]));

    state.pushHistory();
    set((prev) => {
      const next = new Map(prev.elements);
      const now = Date.now();
      for (const [id, z] of newZ) {
        const el = next.get(id);
        if (!el || el.zIndex === z) continue;
        next.set(id, { ...el, zIndex: z, version: el.version + 1, updatedAt: now } as MavisElement);
        // Labels ride along with their shape
        for (const bound of el.boundElements) {
          if (bound.type !== 'text') continue;
          const label = next.get(bound.id);
          if (label && !label.isDeleted) {
            next.set(label.id, {
              ...label,
              zIndex: z,
              version: label.version + 1,
              updatedAt: now,
            } as MavisElement);
          }
        }
      }
      return { elements: next };
    });
  },

  setElementsLocked: (ids: string[], locked: boolean) => {
    const state = get();
    const affected = withBoundLabels(state.elements, ids).filter((id) => {
      const el = state.elements.get(id);
      return el && el.isLocked !== locked;
    });
    if (affected.length === 0) return;

    state.pushHistory();
    set((prev) => {
      const next = new Map(prev.elements);
      for (const id of affected) {
        const el = next.get(id);
        if (el) {
          next.set(id, { ...el, isLocked: locked, version: el.version + 1, updatedAt: Date.now() } as MavisElement);
        }
      }
      return { elements: next };
    });
  },
}));

// ── Stacking helpers ───────────────────────────────────────────

/**
 * Sort elements bottom-to-top. Elements without an explicit zIndex keep their
 * insertion order beneath those that have one; a label always sits directly
 * above its container, and frames are beneath everything.
 */
export function sortByStacking(elements: MavisElement[]): MavisElement[] {
  const byId = new Map<string, MavisElement>();
  elements.forEach((el) => byId.set(el.id, el));
  const decorated = elements.map((el, index) => {
    let z = el.zIndex ?? Number.NEGATIVE_INFINITY;
    let isLabel = 0;
    if (el.type === 'text' && el.containerId) {
      const container = byId.get(el.containerId);
      if (container) {
        z = container.zIndex ?? Number.NEGATIVE_INFINITY;
        isLabel = 1;
      }
    }
    return { el, z, isLabel, index };
  });
  // Labels sort right after their container: compare by container insertion index
  const indexOf = new Map<string, number>();
  decorated.forEach((d) => indexOf.set(d.el.id, d.index));
  decorated.sort((a, b) => {
    const frames = compareFrames(a.el, b.el);
    if (frames !== 0) return frames;
    if (a.z !== b.z) return a.z < b.z ? -1 : 1;
    const aAnchor =
      a.isLabel && a.el.type === 'text' && a.el.containerId
        ? indexOf.get(a.el.containerId) ?? a.index
        : a.index;
    const bAnchor =
      b.isLabel && b.el.type === 'text' && b.el.containerId
        ? indexOf.get(b.el.containerId) ?? b.index
        : b.index;
    if (aAnchor !== bAnchor) return aAnchor - bAnchor;
    if (a.isLabel !== b.isLabel) return a.isLabel - b.isLabel;
    return a.index - b.index;
  });
  return decorated.map((d) => d.el);
}

/** Move the `moving` ids within `order` (bottom-to-top) per the action. */
export function reorder(order: string[], moving: Set<string>, action: ZOrderAction): string[] {
  const kept = order.filter((id) => !moving.has(id));
  const moved = order.filter((id) => moving.has(id));

  if (action === 'front') return [...kept, ...moved];
  if (action === 'back') return [...moved, ...kept];

  const result = [...order];
  if (action === 'forward') {
    for (let i = result.length - 2; i >= 0; i--) {
      if (moving.has(result[i]) && !moving.has(result[i + 1])) {
        [result[i], result[i + 1]] = [result[i + 1], result[i]];
      }
    }
  } else {
    for (let i = 1; i < result.length; i++) {
      if (moving.has(result[i]) && !moving.has(result[i - 1])) {
        [result[i], result[i - 1]] = [result[i - 1], result[i]];
      }
    }
  }
  return result;
}

// ── Read-only mode (viewers) ───────────────────────────────────
// Every local mutation becomes a no-op; remote updates (setState via
// applyRemoteChanges) still flow in so viewers watch edits live.
let readOnly = false;

export function setElementsReadOnly(value: boolean): void {
  readOnly = value;
}

export function isElementsReadOnly(): boolean {
  return readOnly;
}

const MUTATORS = [
  'addElement',
  'updateElement',
  'updateElementSilent',
  'updateElements',
  'updateElementsSilent',
  'deleteElement',
  'deleteElements',
  'discardElements',
  'bindArrow',
  'unbindArrow',
  'moveElementWithBindings',
  'groupElements',
  'ungroupElements',
  'pasteElements',
  'duplicateElements',
  'alignElements',
  'distributeElements',
  'reorderElements',
  'setElementsLocked',
  'undo',
  'takeBackTo',
  'redo',
] as const;

{
  const original = useElementsStore.getState();
  const guarded: Partial<ElementsState> = {};
  for (const name of MUTATORS) {
    const fn = original[name] as (...args: unknown[]) => unknown;
    const fallback = name === 'pasteElements' || name === 'duplicateElements' ? [] : name === 'groupElements' ? '' : undefined;
    (guarded as Record<string, unknown>)[name] = (...args: unknown[]) =>
      readOnly ? fallback : fn(...args);
  }
  useElementsStore.setState(guarded);
}

// ── History recorder ───────────────────────────────────────────
// Observe every elements change and attribute it to the open undo step.
// Store operations that manage history themselves (undo/redo/reset) change
// `history`/`historyIndex` in the same update and are skipped.
useElementsStore.subscribe((state, prev) => {
  if (state.elements === prev.elements) return;
  if (unrecordedDepth > 0) return;
  if (state.history !== prev.history || state.historyIndex !== prev.historyIndex) return;

  const changed = diffElementMaps(prev.elements, state.elements);
  if (changed.length === 0) return;

  let { history, historyIndex } = state;
  let entry = historyIndex >= 0 ? history[historyIndex] : undefined;
  if (!entry || historyIndex !== history.length - 1) {
    // Change without an explicit step (or after an undo): open a new step
    entry = createEntry();
    history = [...history.slice(0, historyIndex + 1), entry];
    if (history.length > MAX_HISTORY) history = history.slice(history.length - MAX_HISTORY);
    historyIndex = history.length - 1;
    useElementsStore.setState({ history, historyIndex });
  }

  for (const id of changed) {
    recordChange(entry, id, prev.elements.get(id), state.elements.get(id));
  }
});
