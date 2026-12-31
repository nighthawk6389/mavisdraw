import React, {
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  useState,
  Suspense,
} from 'react';
import { lazyPanel } from '../../utils/lazyPanel';
import { CanvasRenderer } from './CanvasRenderer';
import type { RenderState, RemoteSelectionInfo } from './CanvasRenderer';
import { InteractionManager } from './InteractionManager';
import { useElementsStore } from '../../stores/elementsStore';
import { renameEverywhere } from '../../services/modelSync';
import { useToolStore } from '../../stores/toolStore';
import { pressCanvas, useSelectionStore } from '../../stores/selectionStore';
import { contentBounds, getVisualBounds, unionVisualBounds } from './HitTesting';
import { shiftOutFromUnder, shiftToKeepInView, turnedView, wasAllInView } from './keepInView';
import {
  createCameraMotion,
  FRAME_MS,
  panInto,
  ZOOM_MS,
  type CameraMotion,
} from './cameraMotion';
import { useUIStore } from '../../stores/uiStore';
import { useLayerStore } from '../../stores/layerStore';
import { useDiagramStore } from '../../stores/diagramStore';
import { othersOnCanvasKey, useCollaborationStore } from '../../stores/collaborationStore';
import { useCollaboration } from '../../hooks/useCollaboration';
import CursorOverlay from '../collaboration/CursorOverlay';
import CommentLayer from '../comments/CommentLayer';
import LinkLayer from '../links/LinkLayer';
import { useVersionStore } from '../../stores/versionStore';
import { usePresentStore } from '../../stores/presentStore';

// Only needed while comparing with a version
const DiffOverlay = lazyPanel(() => import('../version/DiffOverlay'), 'Comparing versions');
import { useCommentsStore } from '../../stores/commentsStore';
import { generateThumbnail } from '../../utils/thumbnailGenerator';
import { installTestHooks } from '../../utils/testHooks';
import { cellCorner } from '../comments/commentUtils';
import { cssFont, onFontsLoaded, whenFontsReady } from '../../utils/fonts';
import { listLines } from '../../utils/textLayout';
import {
  cellAt,
  cellBeside,
  cellKey,
  cellText,
  changeCells,
  connectorLabelRoom,
  FRAME_TITLE,
  fromCorner,
  hasName,
  isFrame,
  isTable,
  linkInk,
  nameText,
  parseCellTextId,
  parseNameTextId,
  PLAIN_FORMAT,
  trimmed,
  type CellRef,
  type Named,
} from '@mavisdraw/math';
import { boundTextBox, isLinear } from '../../stores/elementBindings';
import { labelSideIn } from '../../editor/labelSide';
import { toast } from '../../stores/toastStore';
import { dropFromLibrary, LIBRARY_DRAG_TYPE } from '../../editor/insertFromLibrary';
import ShapeOffer from './ShapeOffer';
import SelectionToolbar from '../toolbar/SelectionToolbar';
import { addConnectedShape, deleteSelection, shapeAtConnectorEnd } from '../../editor/actions';
import { colourDrawnShape } from '../../editor/patternStyle';
import { newShape, sizeOfShape } from '../../editor/shapeChoice';
import { addNoteBeside, isNote, newNote } from '../../editor/notes';
import { placeFiles } from '../../import/importText';
import {
  catchUpAbove,
  ensureDiagramKnown,
  loadDiagramElements,
} from '../../services/diagramSync';
import { usePermissionStore } from '../../stores/permissionStore';
import { useViewportStore } from '../../stores/viewportStore';
import { sortByStacking, withoutHistory, type HistoryEntry } from '../../stores/elementsStore';
import { WheelInterpreter } from './wheel';
import { edgeProximity, edgeScrollStep } from './gestures/edgeScroll';
import { getCanvasController, registerCanvasController } from './canvasController';
import { nameFont } from './drawWords';
import { FRAME_NAME_WEIGHT } from './frameTitle';
import { ViewportManager, type FitFrame } from './ViewportManager';
import ChangeFlash from './ChangeFlash';
import { setPortalContents } from '../elements/PortalRenderer';
import { portalContents } from '@mavisdraw/export/portal-contents';
import { refreshCardPictures } from '../../editor/cardPicture';
import { preloadNestedLevels } from '../../editor/preloadLevels';
import { installUndoReveal } from '../../editor/revealUndo';
import { installCopiedSystems } from '../../editor/copiedSystems';
import { boxOfView, zoomOfView } from '../../present/stopView';
import ContextMenu, { type ContextMenuState } from './ContextMenu';
import ZoomControls from './ZoomControls';
import { shortcutsStandAside } from '../../hooks/useKeyboard';
import { isCompact, useCompact } from '../../hooks/useNarrow';
import UndoRedoControls from './UndoRedoControls';
import Minimap from './Minimap';
import type {
  Viewport,
  LinearElement,
  MavisElement,
  TableElement,
  TextElement,
  PortalElement,
  RenderMode,
  Point,
} from '@mavisdraw/types';
import { useThemeStore } from '../../stores/themeStore';
import { useCanvasStyleStore } from '../../stores/canvasStyleStore';
import { styleColor } from '../../editor/canvasStyle';
import { keptInDark } from '../../editor/darkCanvas';
import CanvasAnnouncer from './CanvasAnnouncer';
import TextFormatBar from '../toolbar/TextFormatBar';
import { RichTextField } from '../../editor/richTextField';
import { readableBox } from '../../editor/pastedText';
import { fittedText, isBlank, isNameText, writtenChange } from '../../editor/textFormat';
import { openTable, pickCell, pickedBoxes, pickedCells, pickedIn, showCell } from '../../editor/cells';
import { cellAfter, fitTracks, isTitle } from '../../editor/tableEdits';
import { forgetMeasuredCells } from '../../utils/tableFit';
import { useCellStore, type CellSelection } from '../../stores/cellStore';
import { isUnnamed } from '../../editor/frameName';
import { giveLevel } from '../../editor/levels';
import { flowUnder, insertStep } from '../../editor/flowStep';
import { keepWordsWhole, makeRoomSince } from '../../editor/makeRoom';
import TableControls from '../table/TableControls';
import { nextTabStop, tabbableShapes } from './keyboardSelection';
import { visibleBounds } from './minimapLayout';

interface TextEditState {
  elementId: string;
  isNew: boolean;
  isShapeBinding: boolean;
  shapeId?: string;
  /** The name something had, and its look: what emptying it puts back, and Escape too… */
  nameBefore?: Partial<Named>;
  /** …unless that's just what it was drawn with: a first name is kept, as any words are. */
  unnamed?: boolean;
  /** On a note Tab brought: with nothing written on it, Escape takes it back to here. */
  nextNote?: { mark: HistoryEntry | null };
  /** A cell's table, and the drawing as it was: it widens for words, and makes room as it grows. */
  inTable?: { id: string; before: ReadonlyMap<string, MavisElement> };
}

interface CanvasProps {
  interactionManagerRef?: React.MutableRefObject<{
    setSpacePressed: (p: boolean) => void;
  } | null>;
}

const DRILL_DOWN_DURATION = 300; // ms

/** How long a name can be. */
const NAME_LENGTH = 200;

/** Focus back to the words being written, unless a field has it by now. */
function focusAgain(editor: HTMLElement | null): void {
  const active = document.activeElement;
  if (active && active !== document.body && !active.closest('canvas')) return;
  editor?.focus({ preventScroll: true });
}

/** Shapes that take a text label inside them. */
const LABELLED_SHAPES = new Set<string>([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
]);

export default function Canvas({ interactionManagerRef }: CanvasProps) {
  const staticCanvasRef = useRef<HTMLCanvasElement>(null);
  const interactiveCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const textEditorRef = useRef<HTMLDivElement>(null);
  /** What's written in it, while text is being edited. */
  const textFieldRef = useRef<RichTextField | null>(null);
  const [textField, setTextField] = useState<RichTextField | null>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const interactionRef = useRef<InteractionManager | null>(null);
  /** Zooming into a nested diagram, which opens at the end of it. */
  const animatingRef = useRef(false);

  // Text editing state
  const [textEditState, setTextEditState] = useState<TextEditState | null>(null);
  /** A connector let go over empty canvas: what to put at its end (ShapeOffer). */
  const [shapeOffer, setShapeOffer] = useState<{
    connectorId: string;
    x: number;
    y: number;
  } | null>(null);
  const closeShapeOffer = useCallback(() => setShapeOffer(null), []);
  const textEditStartTimeRef = useRef<number>(0);

  // Context menu (opened by a right-click without dragging)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const canEdit = usePermissionStore((s) => s.canEdit);
  const compact = useCompact();
  /** The selection's menu, from its toolbar. */
  const openSelectionMenu = useCallback((x: number, y: number) => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const canvasPoint = renderer.getViewport().screenToCanvas(x, y);
    setContextMenu({ x, y, canvasPoint, onElement: true });
  }, []);

  // Pointer tracking: last canvas position (paste anchor) and active touches (pinch)
  const lastPointerCanvasRef = useRef<Point | null>(null);
  /** The pointer over the canvas, in screen pixels (null once it leaves). */
  const lastPointerScreenRef = useRef<Point | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ distance: number; midX: number; midY: number } | null>(null);

  // ─── Store subscriptions ──────────────────────────────────

  // No subscription to the whole elements Map: the render loop reads the
  // store directly and a store subscription invalidates the static layer, so
  // a drag doesn't re-render this component on every pointer move. Only the
  // element being text-edited is watched (its editor overlay follows it).
  const editingElement = useElementsStore((s) =>
    textEditState ? s.getElementById(textEditState.elementId) : undefined,
  );
  const addElement = useElementsStore((s) => s.addElement);
  const updateElement = useElementsStore((s) => s.updateElement);
  const deleteElements = useElementsStore((s) => s.deleteElements);
  const createElement = useElementsStore((s) => s.createElement);
  const pushHistory = useElementsStore((s) => s.pushHistory);
  const bindArrow = useElementsStore((s) => s.bindArrow);
  const unbindArrow = useElementsStore((s) => s.unbindArrow);
  const moveElementWithBindings = useElementsStore((s) => s.moveElementWithBindings);
  const createBoundText = useElementsStore((s) => s.createBoundText);

  const activeTool = useToolStore((s) => s.activeTool);
  const comparing = useVersionStore((s) => s.compare !== null);
  // Presenting, or following a presenter: the map, without the editor's controls
  const presenting = usePresentStore((s) => s.presenting || s.following);
  const isToolLocked = useToolStore((s) => s.isToolLocked);
  const resetToSelect = useToolStore((s) => s.resetToSelect);

  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const hoveredId = useSelectionStore((s) => s.hoveredId);
  const selectionBox = useSelectionStore((s) => s.selectionBox);
  const select = useSelectionStore((s) => s.select);
  const addToSelection = useSelectionStore((s) => s.addToSelection);
  const clearSelection = useSelectionStore((s) => s.clearSelection);
  const selectMultiple = useSelectionStore((s) => s.selectMultiple);
  const setHovered = useSelectionStore((s) => s.setHovered);
  const startSelectionBox = useSelectionStore((s) => s.startSelectionBox);
  const updateSelectionBox = useSelectionStore((s) => s.updateSelectionBox);
  const endSelectionBox = useSelectionStore((s) => s.endSelectionBox);

  const renderMode = useUIStore((s) => s.renderMode);
  const canvasStyle = useCanvasStyleStore((s) => s.style);
  const theme = useThemeStore((s) => s.theme);
  const showGrid = useUIStore((s) => s.showGrid);
  const gridSize = useUIStore((s) => s.gridSize);

  const activeDiagramId = useDiagramStore((s) => s.activeDiagramId);
  const layers = useLayerStore((s) => s.layers);
  const navigateToDiagram = useDiagramStore((s) => s.navigateToDiagram);

  // ─── Collaboration ──────────────────────────────────────
  const { handleMouseMove: handleCollabMouseMove, handleViewportChange, followedViewport } =
    useCollaboration(activeDiagramId);
  const handleViewportChangeRef = useRef(handleViewportChange);
  handleViewportChangeRef.current = handleViewportChange;
  // Not the users themselves: they change on every pointer move of theirs
  const othersKey = useCollaborationStore((s) => othersOnCanvasKey(s.connectedUsers));

  // Shapes teammates are drawing on this diagram, kept off React's render
  // path (they change many times a second): the render loop reads them
  const remoteDrawingsRef = useRef<MavisElement[]>([]);
  useEffect(
    () =>
      useCollaborationStore.subscribe((s, prev) => {
        if (s.connectedUsers === prev.connectedUsers) return;
        const here = activeDiagramIdRef.current;
        const drawings = s.connectedUsers
          .filter((u) => u.drawing && u.diagramId === here)
          .map((u) => u.drawing!);
        if (drawings.length === 0 && remoteDrawingsRef.current.length === 0) return;
        remoteDrawingsRef.current = drawings;
        rendererRef.current?.invalidateInteractive();
        rendererRef.current?.wake();
      }),
    [],
  );
  // ...and what's drawn here, for them (sent when it changes, null when done)
  const sentDrawingRef = useRef('');
  const shareDrawing = (element: MavisElement | null) => {
    const linear = element as LinearElement | null;
    const last = linear?.points?.[linear.points.length - 1];
    const key = element
      ? [element.id, element.x, element.y, element.width, element.height]
          .concat([linear?.points?.length ?? 0, last?.[0] ?? 0, last?.[1] ?? 0])
          .join(':')
      : '';
    if (key === sentDrawingRef.current) return;
    sentDrawingRef.current = key;
    useCollaborationStore.getState().updateDrawing(element);
  };
  const saveViewport = useDiagramStore((s) => s.saveViewport);
  const getViewport = useDiagramStore((s) => s.getViewport);

  // ─── Refs for render loop (avoid stale closures) ──────────

  const motionRef = useRef<CameraMotion | null>(null);
  const activeDiagramIdRef = useRef(activeDiagramId);
  activeDiagramIdRef.current = activeDiagramId;

  const stateRef = useRef<RenderState>({
    renderMode,
    selectedIds,
    hoveredId: presenting ? null : hoveredId,
    selectionBox,
    creatingElement: null,
    showGrid,
    gridSize,
  });

  // Others' selections (soft-lock borders) and who is in which portal:
  // rebuilt only when they change, so the overlay isn't redrawn for nothing
  const { remoteSelections, portalActiveUsers } = useMemo(() => {
    const others = JSON.parse(othersKey) as [
      string,
      string,
      string,
      string[],
      string | null,
      string | null,
      boolean,
      CellSelection | null,
    ][];
    const selections: RemoteSelectionInfo[] = [];
    const inPortals = new Map<string, number>();
    for (const [userId, userName, color, selected, diagramId, editingId, cursor, cells] of others) {
      // What they're typing into shows as theirs, selected or not
      const elementIds =
        editingId && !selected.includes(editingId) ? [...selected, editingId] : selected;
      if (elementIds.length > 0) {
        // Their cursor, here, already says who they are
        const hasCursor = cursor && diagramId === activeDiagramIdRef.current;
        selections.push({ userId, userName, color, elementIds, editingId, hasCursor, cells });
      }
      if (diagramId) inPortals.set(diagramId, (inPortals.get(diagramId) ?? 0) + 1);
    }
    return { remoteSelections: selections, portalActiveUsers: inPortals };
  }, [othersKey]);

  // Update state ref on each render (cheap)
  const interactionMgr = interactionRef.current;
  stateRef.current = {
    renderMode,
    selectedIds,
    hoveredId: presenting ? null : hoveredId,
    selectionBox,
    creatingElement: interactionMgr?.getCreatingElement() ?? null,
    showGrid,
    gridSize,
    smartGuides: interactionMgr?.getSmartGuides() ?? [],
    remoteSelections,
    portalActiveUsers,
    anchorTarget: interactionMgr?.getAnchorTarget() ?? null,
    hoveredAnchor: interactionMgr?.getHoveredAnchor() ?? null,
    anchorNear: interactionMgr?.getAnchorNear() ?? null,
    quickAddTarget: interactionMgr?.getQuickAddTarget() ?? null,
    quickAddSpots: interactionMgr?.getQuickAddSpots(),
    hoveredQuickAdd: interactionMgr?.getHoveredQuickAdd() ?? null,
    snapTarget: interactionMgr?.getSnapTarget() ?? null,
    selectionLook: interactionMgr?.getSelectionLook(),
    dotsOnOutline: interactionMgr?.dotsOnOutline(),
  };

  // ─── Memoized, stacking-sorted element lists ──────────────
  // Recomputed only when elements, diagram or layers change — not per frame.

  const renderListRef = useRef<{ key: unknown[]; result: MavisElement[] }>({ key: [], result: [] });
  /** The text being edited: hidden on the canvas while its editor shows it. */
  const editingIdRef = useRef<string | null>(null);
  editingIdRef.current = textEditState?.elementId ?? null;
  const editingInTableRef = useRef(textEditState?.inTable);
  editingInTableRef.current = textEditState?.inTable;
  const interactListRef = useRef<{ key: unknown[]; result: MavisElement[] }>({ key: [], result: [] });

  const computeElementList = useCallback((excludeLockedLayers: boolean): MavisElement[] => {
    const cacheRef = excludeLockedLayers ? interactListRef : renderListRef;
    const layers = useLayerStore.getState().layers;
    // What the eraser has passed over is drawn faded (only in what's drawn)
    const erasing = excludeLockedLayers ? null : (interactionRef.current?.getErasing() ?? null);
    // The text being edited isn't drawn: its editor is in its place
    const editingId = excludeLockedLayers ? null : editingIdRef.current;
    const key = [
      useElementsStore.getState().elements,
      activeDiagramIdRef.current,
      layers,
      erasing?.version ?? 0,
      editingId,
    ];
    const cached = cacheRef.current;
    if (cached.key.length === key.length && key.every((k, i) => k === cached.key[i])) {
      return cached.result;
    }
    const known = new Set(layers.map((l) => l.id));
    const hidden = new Set(layers.filter((l) => !l.isVisible).map((l) => l.id));
    const locked = new Set(layers.filter((l) => l.isLocked).map((l) => l.id));
    const diagramId = activeDiagramIdRef.current;
    const editingCell = editingId ? parseCellTextId(editingId) : null;
    const editingName = editingId ? parseNameTextId(editingId) : null;
    const els: MavisElement[] = [];
    for (const el of useElementsStore.getState().elements.values()) {
      if (el.isDeleted || el.diagramId !== diagramId) continue;
      // Elements on layers this client doesn't know about stay visible
      if (known.has(el.layerId) && hidden.has(el.layerId)) continue;
      if (excludeLockedLayers && locked.has(el.layerId)) continue;
      if (el.id === editingId) continue;
      const shown =
        el.id === editingName && hasName(el)
          ? withoutName(el)
          : el.id === editingCell?.tableId && isTable(el)
            ? withoutWords(el, editingCell.cell)
            : el;
      els.push(erasing?.ids.has(el.id) ? fadedForEraser(shown) : shown);
    }
    const result = sortByStacking(els);
    cacheRef.current = { key, result };
    return result;
  }, []);

  // ─── Text editing callbacks ────────────────────────────────

  // Characters typed between "start editing" (e.g. a double-click) and the
  // editor actually having focus. Without this, fast typing loses the first
  // letters, and they trigger tool shortcuts instead ("A" → arrow tool).
  const typeaheadRef = useRef<{ text: string; since: number } | null>(null);
  /** The editor opening now replaces the words (typing onto a selected shape). */
  const replaceOnOpenRef = useRef(false);
  /**
   * The press now in progress opened the text editor (a double-click's
   * second press). Its mousedown must not move focus to the page, or keys
   * typed before the editor is re-focused a frame later are lost.
   */
  const editorOpenedByPressRef = useRef(false);
  /** Something has been pressed since the editor opened: only that leaves it for nowhere. */
  const pressedSinceOpenRef = useRef(false);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // The editor is open but briefly lost focus: the click that opened it
      // can blur it until it's refocused on the next frame. A letter typed in
      // that gap belongs to the editor, not to the canvas's tool shortcuts.
      const editor = textEditorRef.current;
      const active = document.activeElement;
      if (
        !typeaheadRef.current &&
        editor?.isConnected &&
        active !== editor &&
        (active === document.body || active === null || !!active?.closest?.('canvas')) &&
        !(e.ctrlKey || e.metaKey || e.altKey) &&
        e.key.length === 1
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        editor.focus({ preventScroll: true });
        const selection = window.getSelection();
        if (selection && !editor.contains(selection.anchorNode)) {
          const range = document.createRange();
          range.selectNodeContents(editor);
          range.collapse(false);
          selection.removeAllRanges();
          selection.addRange(range);
        }
        if (!document.execCommand('insertText', false, e.key)) {
          editor.textContent = (editor.textContent ?? '') + e.key;
        }
        return;
      }
      const pending = typeaheadRef.current;
      if (!pending) return;
      if (Date.now() - pending.since > 1000) {
        typeaheadRef.current = null; // the editor never opened; stop capturing
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      pending.text += e.key;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const onPress = () => {
      pressedSinceOpenRef.current = true;
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPress, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPress, true);
    };
  }, []);

  const startTextEditing = useCallback(
    (target: MavisElement, isNew: boolean) => {
      // What a nested system or a frame is called is written as a text is
      const element = hasName(target) ? nameText(target) : target;
      // Only text, shapes and connectors have a label edited here: anything
      // else would hold back the next keys for an editor that never opens
      if (
        element.type !== 'text' &&
        element.type !== 'arrow' &&
        element.type !== 'line' &&
        !LABELLED_SHAPES.has(element.type)
      ) {
        return;
      }
      // Locked: its words stay as they are (unlock it to change them)
      const containerId = element.type === 'text' ? (element as TextElement).containerId : null;
      const container = containerId ? useElementsStore.getState().elements.get(containerId) : null;
      if (element.isLocked || container?.isLocked) return;
      textEditStartTimeRef.current = Date.now();
      const capture = { text: '', since: Date.now() };
      typeaheadRef.current = capture;
      // And if no editor shows up after all, stop holding keys back at once
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (typeaheadRef.current === capture && !textEditorRef.current?.isConnected) {
            typeaheadRef.current = null;
          }
        }),
      );
      editorOpenedByPressRef.current = true;
      pressedSinceOpenRef.current = false;

      // A table's cell: it's picked too, and stays so once it's written
      const inTable = parseCellTextId(element.id);
      if (inTable && isTable(container ?? undefined)) {
        const { selectedIds: selection, select: selectOnly } = useSelectionStore.getState();
        if (selection.size !== 1 || !selection.has(container!.id)) selectOnly(container!.id);
        pickCell(container as TableElement, inTable.cell);
        showCell(container as TableElement, inTable.cell);
      }

      if (hasName(target)) {
        const { runs } = target;
        setTextEditState({
          elementId: element.id,
          isNew,
          isShapeBinding: false,
          nameBefore: isFrame(target)
            ? { name: target.name, runs }
            : { label: target.label, runs },
          unnamed: isUnnamed(target),
        });
        return;
      }

      // Connectors: edit the existing label or start a new one at the midpoint
      if (element.type === 'arrow' || element.type === 'line') {
        const existing = element.boundElements
          .filter((b) => b.type === 'text')
          .map((b) => useElementsStore.getState().elements.get(b.id))
          .find((el) => el && !el.isDeleted);
        if (existing) {
          useSelectionStore.getState().select(element.id);
          setTextEditState({ elementId: existing.id, isNew: false, isShapeBinding: false });
          return;
        }
        const label = createBoundText(element.id, '');
        setTextEditState({
          elementId: label.id,
          isNew: true,
          isShapeBinding: true,
          shapeId: element.id,
        });
        return;
      }

      // If element is a shape (not text), we need to create bound text
      if (LABELLED_SHAPES.has(element.type)) {
        // Create a bound text element
        const textEl = createBoundText(element.id, '');
        setTextEditState({
          elementId: textEl.id,
          isNew: true,
          isShapeBinding: true,
          shapeId: element.id,
        });
        return;
      }

      setTextEditState({
        elementId: element.id,
        isNew,
        isShapeBinding: false,
        ...(inTable && {
          inTable: { id: inTable.tableId, before: useElementsStore.getState().elements },
        }),
      });
    },
    [createBoundText],
  );

  // The editing session that has already been committed (guards double commits
  // when a pointerdown commit is followed by the editor's blur event).
  const committedEditRef = useRef<TextEditState | null>(null);

  // What's typed reaches teammates as it's typed (Figma, Miro, tldraw): the
  // text is written to the drawing a few times a second while editing, into
  // the undo step the edit ends in
  const streamTimerRef = useRef<number | null>(null);
  const streamTextEdit = useCallback(() => {
    if (streamTimerRef.current !== null) return;
    streamTimerRef.current = window.setTimeout(() => {
      streamTimerRef.current = null;
      const id = editingIdRef.current;
      const field = textFieldRef.current;
      if (!id || !field) return;
      const value = field.value();
      const store = useElementsStore.getState();
      const el = store.getElementById(id);
      if (!el || el.isDeleted || el.type !== 'text') return;
      // (A name is never nothing: it's as it was until there's another)
      if (isNameText(el) && !value.text.trim()) return;
      const same = el.text === value.text && JSON.stringify(el.runs) === JSON.stringify(value.runs);
      if (same) return;
      store.updateElementSilent(id, writtenChange(el, value) as Partial<MavisElement>);
      const table = editingInTableRef.current;
      if (table) keepWordsWhole(table.id, table.before);
    }, 150);
  }, []);

  /**
   * Focus went to nothing at all, and nobody pressed anything: on a busy
   * computer that's the click that opened the editor, long after it. (A
   * phone's keyboard has a key to be done with it.)
   */
  const leftForNothing = (to: Element | null) =>
    !to &&
    !pressedSinceOpenRef.current &&
    document.hasFocus() &&
    !window.matchMedia?.('(pointer: coarse)').matches;

  const finalizeTextEdit = useCallback((reason: 'blur' | 'explicit' | 'cancel' = 'explicit') => {
    if (!textEditState || committedEditRef.current === textEditState) return;

    // Ignore the spurious blur right after opening the editor (the mouseup of
    // the click that created it steals focus). Explicit commits (Enter,
    // Escape, clicking elsewhere) are never ignored.
    const elapsed = Date.now() - textEditStartTimeRef.current;
    if (reason === 'blur' && elapsed < 150) {
      requestAnimationFrame(() => focusAgain(textEditorRef.current));
      return;
    }

    const field = textFieldRef.current;
    if (!field) return;
    committedEditRef.current = textEditState;
    interactionRef.current?.resetClickTracking();

    const named = parseNameTextId(textEditState.elementId);
    const value = named === null ? field.value() : trimmed(field.value());
    const blank = named === null ? isBlank(value.text) : !value.text;

    const store = useElementsStore.getState();
    // The whole edit is one undo step: a new label's creation, or the step
    // opened when editing began, with the text written while typing
    const commit = (fn: () => void) => store.amendLastHistoryEntry(fn);
    if (streamTimerRef.current !== null) {
      clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }

    const inTable = parseCellTextId(textEditState.elementId);
    const { nameBefore } = textEditState;
    const putBack = blank || (reason === 'cancel' && !textEditState.unnamed);
    if (named !== null && nameBefore && putBack) {
      // Escape, or nothing typed: the name it had (part of what was streamed)
      commit(() => store.updateElementSilent(named, nameBefore as Partial<MavisElement>));
    } else if (blank && inTable) {
      // A cell is there with or without words
      const empty = { text: '', runs: undefined } as Partial<MavisElement>;
      commit(() => store.updateElementSilent(textEditState.elementId, empty));
    } else if (blank && reason === 'cancel' && textEditState.nextNote) {
      store.takeBackTo(textEditState.nextNote.mark);
    } else if (blank && textEditState.isNew) {
      // Nothing typed: the draft never existed
      commit(() => store.discardElements([textEditState.elementId]));
    } else if (blank) {
      // Cleared an existing label: delete it
      commit(() => deleteElements([textEditState.elementId]));
    } else {
      commit(() => {
        const el = useElementsStore.getState().getElementById(textEditState.elementId);
        if (!el || el.type !== 'text') return;
        // (With the room it needs: its box, or its shape, grows to fit)
        useElementsStore
          .getState()
          .updateElementsSilent(fittedText(el, writtenChange(el, value)));
      });
      // A shape's label is its component's name: if that component is drawn
      // elsewhere (or opens into a diagram), it's renamed there too
      const edited = useElementsStore.getState().getElementById(textEditState.elementId);
      const shapeId =
        (edited?.type === 'text' ? (edited as TextElement).containerId : null) ??
        textEditState.shapeId;
      if (shapeId && !inTable) renameEverywhere(shapeId);
    }

    const written = textEditState.inTable;
    if (written) {
      commit(() => {
        keepWordsWhole(written.id, written.before);
        makeRoomSince(written.id, written.before);
      });
    }

    setTextEditState(null);
    rendererRef.current?.invalidateStatic();
  }, [textEditState, deleteElements]);

  const finalizeTextEditRef = useRef(finalizeTextEdit);
  finalizeTextEditRef.current = finalizeTextEdit;

  // ─── Thumbnail generation helper ──────────────────────────

  const generateThumbnailForDiagram = useCallback(
    (diagramId: string) => {
      const renderer = rendererRef.current;
      if (!renderer) return null;

      const visibleElements: MavisElement[] = [];
      for (const el of useElementsStore.getState().elements.values()) {
        if (el.diagramId === diagramId && !el.isDeleted) {
          visibleElements.push(el);
        }
      }

      const currentRenderMode = useUIStore.getState().renderMode;

      const dataUrl = generateThumbnail(
        visibleElements,
        currentRenderMode,
        (ctx: CanvasRenderingContext2D, element: MavisElement, mode: RenderMode) => {
          // In the default look: a thumbnail is kept on the map, seen by everyone
          renderer.renderElement(ctx, element, mode, undefined, 'paper', 1);
        },
      );

      return dataUrl;
    },
    [],
  );

  // ─── Portal drill-down handler ────────────────────────────

  const handlePortalDrillDown = useCallback(
    (portalElement: MavisElement) => {
      if (portalElement.type !== 'portal') return;
      const portal = portalElement as PortalElement;
      if (!portal.targetDiagramId) return;

      // A teammate's new portal: learn about its diagram first
      if (!useDiagramStore.getState().diagrams.has(portal.targetDiagramId)) {
        void ensureDiagramKnown(portal.targetDiagramId).then((ok) => {
          if (ok) handlePortalDrillDownRef.current(portalElement);
        });
        return;
      }

      const renderer = rendererRef.current;
      const container = containerRef.current;
      if (!renderer || !container) return;
      // Still zooming out of the level just left: that gives way (on its way
      // into another level already: this is a stray click)
      if (animatingRef.current) return;

      const viewport = renderer.getViewport();
      const currentDiagramId = activeDiagramIdRef.current;

      // Save current viewport
      saveViewport(currentDiagramId, motionRef.current?.destination() ?? viewport.getViewport());

      refreshCardPictures(currentDiagramId, () => generateThumbnailForDiagram(currentDiagramId));

      // Clear selection before navigation
      clearSelection();

      // Animate zoom into portal bounds
      animatingRef.current = true;
      const startVP = viewport.getViewport();
      const { width: containerW, height: containerH } = container.getBoundingClientRect();

      // Compute target zoom that fills the viewport with the portal element
      const targetZoom = Math.min(
        containerW / portal.width,
        containerH / portal.height,
      ) * 0.8;
      const targetScrollX = containerW / 2 - (portal.x + portal.width / 2) * targetZoom;
      const targetScrollY = containerH / 2 - (portal.y + portal.height / 2) * targetZoom;

      const startTime = performance.now();

      const animate = (time: number) => {
        const elapsed = time - startTime;
        const t = Math.min(elapsed / DRILL_DOWN_DURATION, 1);
        // Ease-in-out
        const ease = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;

        viewport.setViewport({
          scrollX: startVP.scrollX + (targetScrollX - startVP.scrollX) * ease,
          scrollY: startVP.scrollY + (targetScrollY - startVP.scrollY) * ease,
          zoom: startVP.zoom + (targetZoom - startVP.zoom) * ease,
        });
        renderer.invalidateStatic();

        if (t < 1) {
          requestAnimationFrame(animate);
        } else {
          // Animation complete — switch diagrams
          animatingRef.current = false;

          // Navigate to child diagram (this handler owns the viewport change)
          drillingRef.current = true;
          navigateToDiagram(portal.targetDiagramId);

          // Restore cached viewport for child, or reset
          const cachedVP = useDiagramStore.getState().getViewport(portal.targetDiagramId);
          if (cachedVP) {
            viewport.setViewport(cachedVP);
          } else {
            // Zoom-to-fit child diagram content
            const childElements: MavisElement[] = [];
            for (const el of useElementsStore.getState().elements.values()) {
              if (el.diagramId === portal.targetDiagramId && !el.isDeleted) {
                childElements.push(el);
              }
            }
            if (childElements.length > 0) {
              const bounds = contentBounds(
                childElements,
                useElementsStore.getState().elements,
              );
              viewport.zoomToFit(
                bounds,
                containerW,
                containerH,
                fitMargin(containerW),
                fitFrame(container, containerW),
              );
            } else {
              viewport.reset();
            }
          }
          renderer.invalidateStatic();
        }
      };

      requestAnimationFrame(animate);
    },
    [clearSelection, navigateToDiagram, saveViewport, generateThumbnailForDiagram],
  );

  const startTextEditingRef = useRef(startTextEditing);
  startTextEditingRef.current = startTextEditing;

  const handlePortalDrillDownRef = useRef(handlePortalDrillDown);
  handlePortalDrillDownRef.current = handlePortalDrillDown;

  // ─── Portal creation handler ──────────────────────────────

  const handlePortalCreated = useCallback((created: MavisElement) => {
    if (created.type === 'portal') giveLevel(created as PortalElement);
  }, []);

  // ─── Leaving a diagram (any navigation path) ────────────────
  // Drill-down animates itself before navigating; for every other route
  // (Ctrl/Cmd+↑, breadcrumb, tree, ⌘K) remember where we were, refresh the
  // portal preview, and when going up a level, zoom out of the portal.

  const previousDiagramRef = useRef<string | null>(null);
  const drillingRef = useRef(false);

  useEffect(() => {
    const previous = previousDiagramRef.current;
    previousDiagramRef.current = activeDiagramId;
    const renderer = rendererRef.current;
    const container = containerRef.current;
    if (!previous || previous === activeDiagramId || !renderer || !container) return;

    const viewport = renderer.getViewport();
    if (drillingRef.current) {
      // Drill-down already saved state and set the child's viewport
      drillingRef.current = false;
      return;
    }

    saveViewport(previous, motionRef.current?.destination() ?? viewport.getViewport());
    refreshCardPictures(previous, () => generateThumbnailForDiagram(previous));
    // Keep a selection made for the destination (e.g. ⌘K jump); drop the rest
    const selection = useSelectionStore.getState().selectedIds;
    const kept = Array.from(selection).filter(
      (id) => useElementsStore.getState().elements.get(id)?.diagramId === activeDiagramId,
    );
    if (kept.length !== selection.size) useSelectionStore.getState().selectMultiple(kept);

    const { width: w, height: h } = container.getBoundingClientRect();
    const cached = useDiagramStore.getState().getViewport(activeDiagramId);
    const target = (() => {
      if (cached) return cached;
      const probe = new ViewportManager();
      const els = Array.from(useElementsStore.getState().elements.values()).filter(
        (el) => el.diagramId === activeDiagramId && !el.isDeleted,
      );
      if (els.length > 0) {
        const bounds = contentBounds(els, useElementsStore.getState().elements);
        probe.zoomToFit(bounds, w, h, fitMargin(w), fitFrame(container, w));
      }
      return probe.getViewport();
    })();

    // Going up one level: start "inside" the portal and pull back out
    const left = useDiagramStore.getState().diagrams.get(previous);
    const portal =
      left?.parentDiagramId === activeDiagramId
        ? (Array.from(useElementsStore.getState().elements.values()).find(
            (el) =>
              el.type === 'portal' &&
              !el.isDeleted &&
              (el as PortalElement).targetDiagramId === previous,
          ) as PortalElement | undefined)
        : undefined;

    viewport.setViewport(target);
    renderer.invalidateStatic();
    if (!portal || animatingRef.current) return;

    const insideZoom = Math.min(w / portal.width, h / portal.height) * 0.8;
    viewport.setViewport({
      zoom: insideZoom,
      scrollX: w / 2 - (portal.x + portal.width / 2) * insideZoom,
      scrollY: h / 2 - (portal.y + portal.height / 2) * insideZoom,
    });
    // (We're already there: a pan, or a jump to a shape, takes over)
    void motionRef.current?.glideTo(target, DRILL_DOWN_DURATION);
  }, [activeDiagramId, saveViewport, generateThumbnailForDiagram]);


  // ─── Initialize renderer + interaction manager ────────────

  useEffect(() => {
    const staticCanvas = staticCanvasRef.current;
    const interactiveCanvas = interactiveCanvasRef.current;
    const container = containerRef.current;
    if (!staticCanvas || !interactiveCanvas || !container) return;

    const renderer = new CanvasRenderer(staticCanvas, interactiveCanvas);
    rendererRef.current = renderer;
    renderer.setDarkMode(useThemeStore.getState().theme === 'dark');
    renderer.setCanvasStyle(useCanvasStyleStore.getState().style);

    const { width, height } = container.getBoundingClientRect();
    renderer.resize(width, height);

    // Expose editor state for e2e tests (dev builds only)
    // Undoing a change made on another level goes there to show it
    const uninstallUndoReveal = installUndoReveal();
    const uninstallCopiedSystems = installCopiedSystems();
    const uninstallTestHooks = installTestHooks({
      getViewport: () => renderer.getViewport().getViewport(),
      getActiveElements: () => {
        const diagramId = activeDiagramIdRef.current;
        const result: MavisElement[] = [];
        for (const el of useElementsStore.getState().elements.values()) {
          if (el.diagramId === diagramId && !el.isDeleted) result.push(el);
        }
        return result;
      },
      getActiveDiagramId: () => activeDiagramIdRef.current,
      getSelectedIds: () => Array.from(useSelectionStore.getState().selectedIds),
      seedRectangles: (count: number) => {
        const store = useElementsStore.getState();
        const cols = Math.ceil(Math.sqrt(count));
        withoutHistory(() =>
          useElementsStore.setState((prev) => {
            const next = new Map(prev.elements);
            for (let i = 0; i < count; i++) {
              const el = store.createElement(
                'rectangle',
                activeDiagramIdRef.current,
                (i % cols) * 140,
                Math.floor(i / cols) * 100,
                120,
                80,
              );
              next.set(el.id, el);
            }
            return { elements: next };
          }),
        );
      },
      getDrawnCount: () => renderer.lastDrawnCount,
      getLastStaticMs: () => renderer.lastStaticMs,
      getLastStaticPath: () => renderer.lastStaticPath,
      redrawStatic: () => renderer.invalidateStatic(true),
      getConnectionStatus: () => useCollaborationStore.getState().connectionStatus,
      isRenderLoopAwake: () => renderer.isAwake(),
      getConnectionDots: () => {
        const mgr = interactionRef.current;
        const target = mgr?.getQuickAddTarget() ?? mgr?.getAnchorTarget();
        return target ? { id: target.id, x: target.x, y: target.y } : null;
      },
      getQuickAddSpots: () => [...(interactionRef.current?.getQuickAddSpots() ?? [])],
      getSnapTarget: () => {
        const target = interactionRef.current?.getSnapTarget();
        return target ? { id: target.element.id, pin: target.pin } : null;
      },
      getPeople: () =>
        useCollaborationStore.getState().connectedUsers.map((u) => ({
          name: u.name,
          editingElementId: u.editingElementId ?? null,
          drawing: u.drawing?.type ?? null,
          pickedCells: u.pickedCells ?? null,
        })),
    });

    // Publish pan/zoom to React UI (zoom readout) and collaborators
    renderer.onViewportChange = (vp) => {
      useViewportStore.getState().setViewport(vp);
      handleViewportChangeRef.current(vp);
      // The shape offer belongs where the connector ended on screen
      setShapeOffer(null);
    };

    // Repaint once the bundled hand-drawn font has loaded
    const redrawText = () => {
      renderer.clearTextLayoutCache();
      forgetMeasuredCells();
      renderer.invalidateStatic(true);
    };
    whenFontsReady().then(redrawText);
    // …and any other, once something in the diagram uses it
    const stopFonts = onFontsLoaded(redrawText);

    renderer.startRenderLoop(
      () => computeElementList(false),
      () => {
        const mgr = interactionRef.current;
        const state = stateRef.current;
        state.creatingElement = mgr?.getCreatingElement() ?? null;
        state.moving = mgr?.isGestureActive() ?? false;
        shareDrawing(state.creatingElement);
        state.remoteDrawings = remoteDrawingsRef.current;
        state.smartGuides = mgr?.getSmartGuides() ?? [];
        state.anchorTarget = mgr?.getAnchorTarget() ?? null;
        state.hoveredAnchor = mgr?.getHoveredAnchor() ?? null;
        state.anchorNear = mgr?.getAnchorNear() ?? null;
        state.quickAddTarget = mgr?.getQuickAddTarget() ?? null;
        state.quickAddSpots = mgr?.getQuickAddSpots();
        state.hoveredQuickAdd = mgr?.getHoveredQuickAdd() ?? null;
        state.snapTarget = mgr?.getSnapTarget() ?? null;
        state.selectionLook = mgr?.getSelectionLook();
        state.dotsOnOutline = mgr?.dotsOnOutline();
        state.frameTarget = mgr?.getFrameTarget() ?? null;
        state.cellTargets = mgr?.getCellTargets() ?? [];
        state.stepTarget = mgr?.getStepTarget() ?? null;
        state.eraserTrail = mgr?.getEraserTrail() ?? [];
        state.lassoPath = mgr?.getLassoPath() ?? [];
        state.pickedCells = pickedNow();
        return state;
      },
    );

    const containerSize = () => {
      const rect = container.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    };
    const viewport = renderer.getViewport();
    const motion = createCameraMotion({
      get: () => viewport.getViewport(),
      set: (vp) => {
        viewport.setViewport(vp);
        renderer.invalidateStatic();
      },
    });
    motionRef.current = motion;
    const zoomAtCenter = (factor: number) => {
      const { width: w, height: h } = containerSize();
      const from = motion.destination();
      const probe = new ViewportManager();
      probe.setViewport(from);
      probe.zoomAt(w / 2, h / 2, factor);
      void motion.glideTo(probe.getViewport(), ZOOM_MS);
    };
    /** The view that frames these elements. */
    const viewOf = (els: MavisElement[]): Viewport => {
      const { width: w, height: h } = containerSize();
      const probe = new ViewportManager();
      if (els.length === 0) {
        probe.reset();
      } else {
        probe.zoomToFit(
          contentBounds(els, useElementsStore.getState().elements),
          w,
          h,
          fitMargin(w),
          fitFrame(container, w),
        );
      }
      return probe.getViewport();
    };
    const fitBounds = (els: MavisElement[], durationMs = FRAME_MS) => {
      void motion.glideTo(viewOf(els), durationMs);
    };

    // Opening a diagram for the first time: frame its content
    if (!useDiagramStore.getState().getViewport(activeDiagramIdRef.current)) {
      const initial = computeElementList(false);
      if (initial.length > 0) fitBounds(initial, 0);
    }

    // Nested systems' cards list what's inside them
    setPortalContents((id) => portalContents(useElementsStore.getState().elements, id));
    registerCanvasController({
      zoomIn: () => zoomAtCenter(1.2),
      zoomOut: () => zoomAtCenter(1 / 1.2),
      resetZoom: () => {
        zoomAtCenter(1 / motion.destination().zoom);
      },
      zoomToFit: (options) =>
        fitBounds(computeElementList(false), options?.instant ? 0 : FRAME_MS),
      zoomToSelection: () => {
        const ids = useSelectionStore.getState().selectedIds;
        const selected = computeElementList(false).filter((el) => ids.has(el.id));
        fitBounds(selected.length > 0 ? selected : computeElementList(false));
      },
      // Where the pointer is now (the view may have moved since it last
      // did), or the middle of the view when it's not over the canvas
      getPasteAnchor: () => {
        const pointer = lastPointerScreenRef.current;
        if (pointer) return renderer.getViewport().screenToCanvas(pointer.x, pointer.y);
        const { width: w, height: h } = containerSize();
        return renderer.getViewport().screenToCanvas(w / 2, h / 2);
      },
      getViewCenter: () => {
        const { width: w, height: h } = containerSize();
        return renderer.getViewport().screenToCanvas(w / 2, h / 2);
      },
      invalidate: () => renderer.invalidateStatic(),
      pictureOf: (diagramId) => generateThumbnailForDiagram(diagramId),
      getViewport: () => renderer.getViewport().getViewport(),
      saveView: () => {
        const { width, height } = containerSize();
        return { ...renderer.getViewport().getViewport(), width, height };
      },
      flyTo: (target, durationMs = 450) => {
        const els = computeElementList(false);
        if (!target) return motion.glideTo(viewOf(els), durationMs);
        const { width: w, height: h } = containerSize();
        const content =
          els.length > 0 ? contentBounds(els, useElementsStore.getState().elements) : null;
        const box = boxOfView(target, content);
        if (!box) return motion.glideTo(target, durationMs);
        const probe = new ViewportManager();
        const maxZoom = zoomOfView(target, w, h);
        probe.zoomToFit(box, w, h, 0, { ...fitFrame(container, w), maxZoom });
        return motion.glideTo(probe.getViewport(), durationMs);
      },
      flyToBox: (box, durationMs = 450) => {
        const { width: w, height: h } = containerSize();
        const probe = new ViewportManager();
        probe.zoomToFit(box, w, h, 48, { ...fitFrame(container, w), maxZoom: 1.5 });
        return motion.glideTo(probe.getViewport(), durationMs);
      },
      reveal: (bounds) => {
        const { width: w, height: h } = containerSize();
        const vp = motion.destination();
        const frame = fitFrame(container, w);
        const margin = 48;
        // Already in view, clear of the tools and the inspector: leave it be
        const left = bounds.x * vp.zoom + vp.scrollX;
        const top = bounds.y * vp.zoom + vp.scrollY;
        const right = left + bounds.width * vp.zoom;
        const bottom = top + bounds.height * vp.zoom;
        if (
          left >= (frame.left ?? 0) + margin / 2 &&
          right <= w - (frame.right ?? 0) - margin / 2 &&
          top >= margin / 2 &&
          bottom <= h - (frame.bottom ?? 0) - margin / 2
        ) {
          return;
        }
        // Into view, closer only if it was already that close
        const probe = new ViewportManager();
        probe.zoomToFit(bounds, w, h, margin, { ...frame, maxZoom: Math.min(1.5, vp.zoom) });
        void motion.glideTo(probe.getViewport(), FRAME_MS);
      },
      panInto: (bounds) => {
        const { width: w, height: h } = containerSize();
        const { left = 0, right = 0, bottom = 0 } = fitFrame(container, w);
        const from = motion.destination();
        const to = panInto(from, bounds, { left, top: 0, right: w - right, bottom: h - bottom });
        if (to !== from) void motion.glideTo(to, ZOOM_MS);
      },
      centerOn: (point: Point) => {
        const { width: w, height: h } = containerSize();
        const vp = motion.destination();
        void motion.glideTo(
          {
            ...vp,
            scrollX: w / 2 - point.x * vp.zoom,
            scrollY: h / 2 - point.y * vp.zoom,
          },
          FRAME_MS,
        );
      },
      grab: (id, press) => grabRef.current(id, press),
      openPortal: (portalId: string) => {
        const portal = useElementsStore.getState().elements.get(portalId);
        if (portal) handlePortalDrillDownRef.current(portal);
      },
      editLabel: (elementId: string, typed?: string, isNew = false) => {
        const el = useElementsStore.getState().getElementById(elementId);
        if (!el || el.isDeleted || el.isLocked) return;
        // Typed onto the selection: the words replace what was there
        replaceOnOpenRef.current = typed !== undefined;
        const start = (target: MavisElement, isNew: boolean) => {
          startTextEditingRef.current(target, isNew);
          if (typed !== undefined && typeaheadRef.current) {
            typeaheadRef.current.text = typed + typeaheadRef.current.text;
          }
        };
        if (el.type === 'text' || hasName(el)) {
          start(el, isNew);
          return;
        }
        const label = el.boundElements
          .filter((b) => b.type === 'text')
          .map((b) => useElementsStore.getState().elements.get(b.id))
          .find((t) => t && !t.isDeleted);
        if (label && el.type !== 'arrow' && el.type !== 'line') {
          start(label, false);
        } else {
          start(el, !label);
        }
      },
    });

    // The render loop sleeps when nothing changes: input wakes it (previews,
    // hover, guides are drawn from the interaction manager's state)
    const wake = () => renderer.wake();
    const inputEvents = ['pointermove', 'pointerdown', 'pointerup', 'wheel'] as const;
    for (const type of inputEvents) container.addEventListener(type, wake, { passive: true });
    window.addEventListener('keydown', wake);
    window.addEventListener('keyup', wake);
    const pointerLeft = () => {
      lastPointerScreenRef.current = null;
    };
    container.addEventListener('pointerleave', pointerLeft);
    const pressed = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'CANVAS') pressCanvas(true);
    };
    const released = () => pressCanvas(false);
    const releases = ['pointerup', 'pointercancel', 'blur'] as const;
    container.addEventListener('pointerdown', pressed);
    for (const type of releases) window.addEventListener(type, released);

    return () => {
      container.removeEventListener('pointerdown', pressed);
      for (const type of releases) window.removeEventListener(type, released);
      released();
      container.removeEventListener('pointerleave', pointerLeft);
      for (const type of inputEvents) container.removeEventListener(type, wake);
      window.removeEventListener('keydown', wake);
      window.removeEventListener('keyup', wake);
      registerCanvasController(null);
      setPortalContents(null);
      renderer.onViewportChange = null;
      uninstallTestHooks();
      uninstallUndoReveal();
      uninstallCopiedSystems();
      // Left in the middle of a drag: it's over
      if (activePointersRef.current.size > 0) useElementsStore.getState().endHistoryBatch();
      activePointersRef.current.clear();
      stopFonts();
      renderer.destroy();
      rendererRef.current = null;
    };
  }, []);

  // The levels behind the nested systems on this diagram load in the
  // background, so their cards say what's inside without opening them
  useEffect(() => {
    let left = false;
    void loadDiagramElements(activeDiagramId)
      .catch(() => undefined)
      .then(() => {
        if (left) return;
        void preloadNestedLevels(activeDiagramId);
        void catchUpAbove().catch(() => undefined);
      });
    return () => {
      left = true;
    };
  }, [activeDiagramId]);

  // Whatever re-rendered the canvas (selection, hover, collaborators,
  // settings) may change what's drawn: make sure the loop looks
  useEffect(() => {
    rendererRef.current?.wake();
  });

  // Create interaction manager (separate effect to avoid dependency issues)
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;

    const mgr = new InteractionManager(
      {
        onCursorChange: () => {
          const canvas = interactiveCanvasRef.current;
          if (canvas) canvas.style.cursor = mgr.getCursor();
        },
        getElements: () => computeElementList(true),
        getActiveTool: () => useToolStore.getState().activeTool,
        getSelectedIds: () => useSelectionStore.getState().selectedIds,
        getViewport: () => renderer.getViewport(),
        select,
        selectMade: (id) => useSelectionStore.getState().selectMade(id),
        clickedSelected: () => useSelectionStore.getState().clickedMade(),
        onHeld: () => navigator.vibrate?.(10),
        selectMultiple,
        addToSelection,
        clearSelection,
        selectElementsInBox: (ids) => selectMultiple(ids),
        setHovered,
        startSelectionBox,
        updateSelectionBox,
        endSelectionBox: () => { endSelectionBox(); },
        createElement: (type, _diagramId, x, y, w, h) => {
          if (type === 'note') return newNote(activeDiagramIdRef.current, x, y, w, h);
          if (type === 'shape') {
            return newShape(useToolStore.getState().shape, activeDiagramIdRef.current, x, y, w, h);
          }
          const elementType = type as Parameters<typeof createElement>[0];
          const made = useElementsStore
            .getState()
            .createElement(elementType, activeDiagramIdRef.current, x, y, w, h);
          colourDrawnShape(made);
          return made;
        },
        addElement,
        updateElement,
        updateElementSilent: (id, updates) => {
          useElementsStore.getState().updateElementSilent(id, updates);
        },
        updateElementsSilent: (updates) => {
          useElementsStore.getState().updateElementsSilent(updates);
        },
        duplicateElements: (ids) =>
          useElementsStore.getState().duplicateElements(ids, { x: 0, y: 0 }),
        discardElements: (ids) => useElementsStore.getState().discardElements(ids),
        getGridSnap: () => {
          const ui = useUIStore.getState();
          return ui.snapToGrid ? ui.gridSize : null;
        },
        isObjectSnapEnabled: () => useUIStore.getState().snapToObjects,
        getVisibleBounds: () => {
          const container = containerRef.current;
          if (!container) return null;
          const { width: w, height: h } = container.getBoundingClientRect();
          const vp = renderer.getViewport();
          const topLeft = vp.screenToCanvas(0, 0);
          const bottomRight = vp.screenToCanvas(w, h);
          return {
            x: topLeft.x,
            y: topLeft.y,
            width: bottomRight.x - topLeft.x,
            height: bottomRight.y - topLeft.y,
          };
        },
        flowUnder: (shape) => flowUnder(shape, useElementsStore.getState().elements),
        insertStep,
        eraseElements: (ids) => {
          deleteElements(ids);
          const selected = useSelectionStore.getState().selectedIds;
          if (ids.some((id) => selected.has(id))) clearSelection();
        },
        deleteSelectedElements: deleteSelection,
        pushHistory,
        bindArrow: (...end) => useElementsStore.getState().bindArrow(...end),
        unbindArrow: (arrowId, endpoint, record) => {
          useElementsStore.getState().unbindArrow(arrowId, endpoint, record);
        },
        moveElementWithBindings: (id, newX, newY) => {
          useElementsStore.getState().moveElementWithBindings(id, newX, newY);
        },
        startTextEditing: (element, isNew) => {
          startTextEditing(element, isNew);
        },
        resetToSelect: () => useToolStore.getState().resetToSelect(),
        isToolLocked: () => useToolStore.getState().isToolLocked,
        newShapeSize: (tool) =>
          tool === 'shape' ? sizeOfShape(useToolStore.getState().shape) : null,
        isEditingText: () => editingIdRef.current !== null,
        invalidateStatic: () => renderer.invalidateStatic(),
        onPortalDrillDown: (portalElement: MavisElement) => {
          handlePortalDrillDown(portalElement);
        },
        onPortalCreated: (portalElement: MavisElement) => {
          handlePortalCreated(portalElement);
        },
        // A presentation shows the map: nothing to hover, connect or move
        isReadOnly: () => {
          const { presenting, following } = usePresentStore.getState();
          return presenting || following || !usePermissionStore.getState().canEdit;
        },
        pickedCell: (table) => pickedIn(table)?.from ?? null,
        pickCells: (table, from, to) => pickCell(table, from, to),
        fitTrack: (table, axis, id) => fitTracks(table, axis, [id]),
        notify: (message) => toast(message, 'info'),
        offerShapeAtEnd: (connectorId, at) => {
          const screen = renderer.getViewport().canvasToScreen(at.x, at.y);
          setShapeOffer({ connectorId, x: screen.x, y: screen.y });
        },
        addConnectedShape: (sourceId, direction) => {
          addConnectedShape(direction, sourceId);
          renderer.invalidateStatic();
        },
      },
      activeDiagramIdRef.current,
    );
    interactionRef.current = mgr;

    // Expose setSpacePressed to the keyboard hook
    if (interactionManagerRef) {
      interactionManagerRef.current = mgr;
    }

    // Another tool picked while a connector is drawn point by point: it ends
    // there, with the points clicked so far (as Escape ends it)
    const unsubscribeTool = useToolStore.subscribe((state, prev) => {
      if (state.activeTool !== prev.activeTool) mgr.finishPolyline({ toolChanged: true });
    });

    return () => {
      unsubscribeTool();
      interactionRef.current = null;
      if (interactionManagerRef) {
        interactionManagerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Update interaction manager when active diagram changes ─

  useEffect(() => {
    interactionRef.current?.setDiagramId(activeDiagramId);
    rendererRef.current?.invalidateStatic();
  }, [activeDiagramId]);

  // ─── Apply followed user's viewport ────────────────────────

  useEffect(() => {
    if (!followedViewport) return;
    const renderer = rendererRef.current;
    if (!renderer) return;
    renderer.getViewport().setViewport(followedViewport);
    renderer.invalidateStatic();
  }, [followedViewport]);

  // ─── Invalidate static layer on data changes ─────────────

  useEffect(() => {
    rendererRef.current?.invalidateStatic();
  }, [renderMode, showGrid, gridSize, layers]);

  // The dark theme inverts the canvas; images are drawn to survive that
  useEffect(() => {
    rendererRef.current?.setDarkMode(theme === 'dark');
  }, [theme]);

  // Paper or board: this person's look (the map's colours stay as stored)
  useEffect(() => {
    rendererRef.current?.setCanvasStyle(canvasStyle);
  }, [canvasStyle]);

  useEffect(
    () =>
      useElementsStore.subscribe((state, prev) => {
        if (state.elements !== prev.elements) rendererRef.current?.invalidateStatic();
      }),
    [],
  );

  const computeElementListRef = useRef(computeElementList);
  computeElementListRef.current = computeElementList;

  // ─── ResizeObserver ───────────────────────────────────────

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let lastWidth = container.clientWidth;
    let lastHeight = container.clientHeight;
    let reframed: { from: Viewport; to: Viewport } | null = null;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        const renderer = rendererRef.current;
        renderer?.resize(width, height);
        // A column opening beside the canvas (layers, comments, history)
        // mustn't cover what's selected: scroll it back into view (never in
        // the middle of a drag, which moves the view itself)
        const motion = motionRef.current;
        if (renderer && motion && !interactionRef.current?.isGestureActive()) {
          // Where the view is, or is on its way to: another panel may open
          // while it's still moving for the last one
          const vp = motion.destination();
          const all = computeElementListRef.current(false);
          const selected = all.filter((el) => useSelectionStore.getState().selectedIds.has(el.id));
          const bounds = selected.length > 0 ? unionVisualBounds(selected) : null;
          const content = all.length > 0 ? unionVisualBounds(all) : null;
          // (Both change: not a keyboard coming up, or a window's edge dragged)
          const turned =
            width !== lastWidth && width > height !== lastWidth > lastHeight && isCompact();
          if (turned) {
            const before = { width: lastWidth, height: lastHeight };
            const picked = bounds && onScreen(bounds, vp);
            void motion.glideTo(turnedView(vp, before, { width, height }, picked), 0);
          } else if (width < lastWidth) {
            const shift = bounds
              ? shiftToKeepInView(
                  {
                    left: bounds.x * vp.zoom + vp.scrollX,
                    right: (bounds.x + bounds.width) * vp.zoom + vp.scrollX,
                  },
                  lastWidth,
                  width,
                )
              : 0;
            if (shift > 0) {
              void motion.glideTo({ ...vp, scrollX: vp.scrollX - shift }, FRAME_MS);
            } else if (!bounds && content && wasAllInView(content, vp, lastWidth, width)) {
              // The whole diagram was in view: it still is, beside the panel
              const from = reframed && sameView(vp, reframed.to) ? reframed.from : vp;
              getCanvasController()?.zoomToFit();
              reframed = { from, to: motion.destination() };
            }
          } else if (width > lastWidth && reframed) {
            // The panel closed and nobody has moved the view since: as it was
            const { from, to } = reframed;
            if (sameView(vp, to)) void motion.glideTo(from, FRAME_MS);
            reframed = null;
          }
        }
        lastWidth = width;
        lastHeight = height;
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // On a phone the style sheet comes up over the canvas's lower part: what's
  // being styled goes where it can be seen
  const clearSheet = () => {
    const container = containerRef.current;
    const vp = motionRef.current?.destination();
    if (!container || !vp || !useUIStore.getState().showStylePanel) return;
    const { elements } = useElementsStore.getState();
    const selected = [...useSelectionStore.getState().settledSelectedIds]
      .map((id) => elements.get(id))
      .filter((el): el is MavisElement => !!el && !el.isDeleted);
    const bounds = selected.length > 0 ? unionVisualBounds(selected) : null;
    const sheet = document.querySelector('[data-testid="inspector"]')?.getBoundingClientRect();
    if (!bounds || !sheet || sheet.height === 0) return;
    const canvas = container.getBoundingClientRect();
    const cover = {
      left: sheet.left - canvas.left,
      top: sheet.top - canvas.top,
      right: sheet.right - canvas.left,
      bottom: sheet.bottom - canvas.top,
    };
    const area = { left: 0, top: 0, right: canvas.width, bottom: canvas.height };
    const { x, y } = shiftOutFromUnder(onScreen(bounds, vp), cover, area);
    if (x === 0 && y === 0) return;
    const to = { ...vp, scrollX: vp.scrollX + x, scrollY: vp.scrollY + y };
    void motionRef.current?.glideTo(to, FRAME_MS);
  };
  // (Once it's there to measure)
  const clearSheetRef = useRef(() => {});
  clearSheetRef.current = () => requestAnimationFrame(() => setTimeout(clearSheet));
  useEffect(
    () =>
      useUIStore.subscribe((ui, prev) => {
        if (ui.showStylePanel && !prev.showStylePanel && isCompact()) clearSheetRef.current();
      }),
    [],
  );

  // The floating inspector opens on the right once a selection settles: if
  // it would cover what was just selected, the view slides over just enough
  // (as a docked panel narrows the canvas in Figma). Not mid-gesture.
  useEffect(
    () =>
      useSelectionStore.subscribe((s, prev) => {
        // (It may come after the selection: once a shape is named, or clicked)
        const comes =
          s.settledSelectedIds !== prev.settledSelectedIds ||
          (s.settledSelectedIds === s.selectedIds &&
            ((prev.made !== null && s.made === null) || (prev.naming && !s.naming)));
        if (!comes) return;
        const renderer = rendererRef.current;
        const container = containerRef.current;
        if (!renderer || !container || interactionRef.current?.isGestureActive()) return;
        const inset = inspectorInset();
        if (inset === 0) {
          if (isCompact()) clearSheetRef.current();
          return;
        }
        const selected = Array.from(s.settledSelectedIds)
          .map((id) => useElementsStore.getState().elements.get(id))
          .filter((el): el is MavisElement => !!el && !el.isDeleted);
        const bounds = selected.length > 0 ? unionVisualBounds(selected) : null;
        if (!bounds) return;
        const vp = renderer.getViewport().getViewport();
        const width = container.clientWidth;
        const shift = shiftToKeepInView(
          {
            left: bounds.x * vp.zoom + vp.scrollX,
            right: (bounds.x + bounds.width) * vp.zoom + vp.scrollX,
          },
          width,
          width - inset,
        );
        if (shift > 0) {
          void motionRef.current?.glideTo({ ...vp, scrollX: vp.scrollX - shift }, FRAME_MS);
        }
      }),
    [],
  );

  // ─── Focus text editor when editing ────────────────────────

  // The edited text leaves the canvas while its editor shows it, and comes back
  // after (it may be in a cached bitmap: draw everything)
  useEffect(() => {
    rendererRef.current?.invalidateStatic(true);
  }, [textEditState]);

  // Editing existing words opens their undo step now: the text written while
  // typing belongs to it, not to whatever was done before
  useEffect(() => {
    if (textEditState && !textEditState.isNew) useElementsStore.getState().pushHistory();
  }, [textEditState]);

  useEffect(() => {
    if (!textEditState?.isNew) return;
    useSelectionStore.getState().setNaming(true);
    return () => useSelectionStore.getState().setNaming(false);
  }, [textEditState]);

  // Teammates see who is typing into what
  useEffect(() => {
    if (!textEditState) return;
    const el = useElementsStore.getState().getElementById(textEditState.elementId);
    const target =
      (el?.type === 'text' ? (el as TextElement).containerId : null) ?? textEditState.elementId;
    const collab = useCollaborationStore.getState();
    collab.updateEditing(target);
    return () => collab.updateEditing(null);
  }, [textEditState]);

  // The shape being labelled was deleted by someone else: the editor closes
  // rather than floating over nothing, and what was typed can be put back
  const editingContainerGone = useElementsStore((s) => {
    if (!textEditState) return false;
    const label = s.getElementById(textEditState.elementId);
    if (!label || label.isDeleted) return true;
    const containerId = label.type === 'text' ? (label as TextElement).containerId : null;
    const container = containerId ? s.elements.get(containerId) : undefined;
    return !!containerId && (!container || container.isDeleted);
  });
  useEffect(() => {
    // (Not when this edit removed it itself: an empty label is dropped on commit)
    if (!textEditState || !editingContainerGone || committedEditRef.current === textEditState) {
      return;
    }
    const value = textFieldRef.current?.value() ?? { text: '' };
    committedEditRef.current = textEditState;
    if (streamTimerRef.current !== null) {
      clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    const labelId = textEditState.elementId;
    // (A cell whose row or column is gone has nowhere to go back to)
    const label = useElementsStore.getState().getElementById(labelId) as TextElement | undefined;
    const containerId = label?.containerId ?? null;
    setTextEditState(null);
    toast(
      'Someone else deleted this while you were typing',
      'info',
      label
        ? {
            label: 'Restore',
            run: () =>
              useElementsStore.getState().updateElements([
                ...(containerId ? [{ id: containerId, changes: { isDeleted: false } }] : []),
                {
                  id: labelId,
                  changes: { isDeleted: false, ...value } as Partial<MavisElement>,
                },
              ]),
          }
        : undefined,
      10_000,
    );
  }, [textEditState, editingContainerGone]);

  useEffect(() => {
    const editor = textEditorRef.current;
    if (!textEditState || !editor) return;
    const { elementId, isNew } = textEditState;
    const labelNow = () => {
      const el = useElementsStore.getState().getElementById(elementId);
      return el?.type === 'text' ? el : null;
    };
    const ofName = parseNameTextId(elementId) !== null;
    const field = new RichTextField(editor, {
      onChange: streamTextEdit,
      // A paragraph pasted in free text wraps, rather than run off the screen
      onPaste: () => {
        const text = labelNow();
        const renderer = rendererRef.current;
        if (!text || text.containerId || text.autoResize === false || !renderer) return;
        const width = containerRef.current?.clientWidth ?? window.innerWidth;
        const box = readableBox(
          { ...text, ...field.value() },
          width / renderer.getViewport().getViewport().zoom,
        );
        if (box) useElementsStore.getState().updateElementSilent(text.id, box);
      },
      ink: (color, role) => {
        const on = labelNow()?.containerId;
        const paper = !!on && isNote(useElementsStore.getState().elements.get(on));
        return shownInk(color, role, paper);
      },
      placeLists: (value) => {
        const label = ofName ? null : labelNow();
        const zoom = rendererRef.current?.getViewport().getViewport().zoom ?? 1;
        if (!label) return [];
        return listLines({ ...label, ...value }, wrapWidthOf(label)).map(
          (l) => l && { ...l, indent: l.indent * zoom, hang: l.hang * zoom },
        );
      },
      ...(ofName && {
        oneLine: { longest: NAME_LENGTH, done: () => finalizeTextEditRef.current() },
      }),
    });
    const label = labelNow();
    field.setValue(label ?? { text: '' });
    textFieldRef.current = field;
    setTextField(field);

    editor.focus({ preventScroll: true });
    const typedAhead = typeaheadRef.current?.text ?? '';
    typeaheadRef.current = null;
    // The caret at the end of what's there; or all of it, to be typed over
    if (isNew || ofName || replaceOnOpenRef.current) field.selectAll();
    else field.toEnd();
    replaceOnOpenRef.current = false;
    // An empty title starts in bold, as the others are
    const inTable = parseCellTextId(elementId);
    const table = inTable && useElementsStore.getState().elements.get(inTable.tableId);
    if (label && !label.text && isTable(table ?? undefined)) {
      if (isTitle(table as TableElement, inTable!.cell)) field.setLook({ bold: true });
    }
    // What was typed while the editor was opening
    if (typedAhead) field.insertText(typedAhead);
    return () => {
      field.destroy();
      if (textFieldRef.current === field) textFieldRef.current = null;
      setTextField(null);
    };
  }, [textEditState, streamTextEdit]);

  // List lines are placed by the zoom and the box they're in
  useLayoutEffect(() => textFieldRef.current?.refresh());

  // ─── Pointer Events ──────────────────────────────────────
  // Pointer events cover mouse, pen and touch; pointer capture keeps a drag
  // alive when the cursor leaves the canvas. Each gesture is one undo step.

  const getCanvasOffset = useCallback((e: { clientX: number; clientY: number }) => {
    const rect = interactiveCanvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  // ─── Auto-pan at the canvas edge ───────────────────────────
  // While a drag, resize, marquee or draw is in progress, holding the pointer
  // near (or past) the edge scrolls the view and the gesture follows it.
  const edgeScrollRef = useRef<{ raf: number | null; inBandSince: number | null; last: number }>({
    raf: null,
    inBandSince: null,
    last: 0,
  });

  const stopEdgeScroll = useCallback(() => {
    const state = edgeScrollRef.current;
    if (state.raf !== null) cancelAnimationFrame(state.raf);
    state.raf = null;
    state.inBandSince = null;
  }, []);

  const startEdgeScroll = useCallback(() => {
    const state = edgeScrollRef.current;
    if (state.raf !== null) return;
    state.last = performance.now();
    state.inBandSince = null;
    const tick = (now: number) => {
      const mgr = interactionRef.current;
      const renderer = rendererRef.current;
      const container = containerRef.current;
      if (!mgr || !renderer || !container) {
        state.raf = null;
        return;
      }
      const elapsed = now - state.last;
      state.last = now;
      if (mgr.wantsEdgeScroll()) {
        const pointer = mgr.getLastScreenPoint();
        const rect = container.getBoundingClientRect();
        const size = { width: rect.width, height: rect.height };
        const near = edgeProximity(pointer, size);
        if (near.x !== 0 || near.y !== 0) {
          state.inBandSince ??= now;
          const step = edgeScrollStep(pointer, size, now - state.inBandSince, elapsed);
          if (step.x !== 0 || step.y !== 0) {
            renderer.getViewport().pan(-step.x, -step.y);
            // Same screen point, new canvas point: the dragged shape follows
            mgr.onPointerMove(pointer.x, pointer.y);
            renderer.invalidateStatic();
          }
        } else {
          state.inBandSince = null;
        }
      } else {
        state.inBandSince = null;
      }
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  }, []);

  const applyCursor = useCallback(() => {
    const canvas = interactiveCanvasRef.current;
    const mgr = interactionRef.current;
    if (!canvas || !mgr) return;
    canvas.style.cursor = mgr.getCursor();
  }, []);
  // Another tool picked from the keyboard: its cursor at once, not at the next move
  useEffect(applyCursor, [activeTool, applyCursor]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      editorOpenedByPressRef.current = false;
      if (textEditState) finalizeTextEdit();
      setContextMenu(null);

      const mgr = interactionRef.current;
      if (!mgr) return;
      const pos = getCanvasOffset(e);
      e.currentTarget.setPointerCapture?.(e.pointerId);
      // (Its last release never got here: that gesture is over all the same)
      if (activePointersRef.current.has(e.pointerId)) useElementsStore.getState().endHistoryBatch();
      activePointersRef.current.set(e.pointerId, pos);

      // Second finger: turn the gesture into a pinch (zoom + pan)
      if (e.pointerType === 'touch' && activePointersRef.current.size === 2) {
        mgr.cancelGesture();
        useElementsStore.getState().endHistoryBatch();
        const [a, b] = Array.from(activePointersRef.current.values());
        pinchRef.current = {
          distance: Math.hypot(a.x - b.x, a.y - b.y),
          midX: (a.x + b.x) / 2,
          midY: (a.y + b.y) / 2,
        };
        return;
      }
      if (activePointersRef.current.size > 1) return;

      // Comment mode: a click drops a pin (on the shape under it, if any).
      // On a shape, the pin goes on its top-right corner, clear of its label,
      // and in a table on its cell's; on a connector or the canvas, where the
      // click was
      if (useToolStore.getState().activeTool === 'comment' && e.button === 0) {
        activePointersRef.current.delete(e.pointerId);
        const clicked = rendererRef.current!.getViewport().screenToCanvas(pos.x, pos.y);
        const hit = mgr.hitTestAt(pos.x, pos.y);
        const onShape = !!hit && hit.type !== 'arrow' && hit.type !== 'line';
        const spot = isTable(hit) ? fromCorner(hit, clicked) : null;
        const cell = spot && cellAt(hit as TableElement, spot.x, spot.y);
        const corner = cell && cellCorner(hit as TableElement, cell);
        const at = corner ?? (onShape ? { x: hit.x + hit.width, y: hit.y } : clicked);
        useCommentsStore.getState().startDraft({
          diagramId: activeDiagramIdRef.current,
          x: at.x,
          y: at.y,
          elementId: hit?.id ?? null,
          cell: cell && cellKey(cell.row, cell.column),
          offsetX: hit ? at.x - hit.x : 0,
          offsetY: hit ? at.y - hit.y : 0,
        });
        return;
      }

      useElementsStore.getState().beginHistoryBatch();
      mgr.onPointerDown(pos.x, pos.y, {
        // On a Mac, Ctrl+click is a right-click (the context menu)
        button: IS_APPLE && e.ctrlKey && e.button === 0 ? 2 : e.button,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        pointerType: e.pointerType,
      });
      // A hand closes as it takes hold (a right press may only want the menu)
      if (e.button !== 2) applyCursor();
      startEdgeScroll();
    },
    [getCanvasOffset, textEditState, finalizeTextEdit, startEdgeScroll, applyCursor],
  );

  // A press on something of an element's outside the canvas (a table's
  // corner): the canvas takes the pointer from there, and it's a drag
  const grabRef = useRef<(id: string, press: PointerEvent) => void>(() => undefined);
  grabRef.current = (id, press) => {
    const canvas = interactiveCanvasRef.current;
    const mgr = interactionRef.current;
    if (!canvas || !mgr || activePointersRef.current.size > 0) return;
    if (textEditState) finalizeTextEdit();
    const pos = getCanvasOffset(press);
    canvas.setPointerCapture(press.pointerId);
    canvas.focus({ preventScroll: true });
    activePointersRef.current.set(press.pointerId, pos);
    useElementsStore.getState().beginHistoryBatch();
    mgr.grab(id, pos.x, pos.y, press.pointerType);
    startEdgeScroll();
  };

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const mgr = interactionRef.current;
      const renderer = rendererRef.current;
      if (!mgr || !renderer) return;
      const pos = getCanvasOffset(e);

      if (activePointersRef.current.has(e.pointerId)) {
        activePointersRef.current.set(e.pointerId, pos);
      }

      const pinch = pinchRef.current;
      if (pinch && activePointersRef.current.size >= 2) {
        const [a, b] = Array.from(activePointersRef.current.values());
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const viewport = renderer.getViewport();
        viewport.pan(midX - pinch.midX, midY - pinch.midY);
        if (pinch.distance > 0) viewport.zoomAt(midX, midY, distance / pinch.distance);
        pinchRef.current = { distance, midX, midY };
        renderer.invalidateStatic();
        return;
      }

      const mods = { shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey };
      if (mgr.getMode() === 'drawing-freedraw') {
        // Ink wants every sample the browser coalesced into this frame (tldraw does the same)
        const samples = e.nativeEvent.getCoalescedEvents?.() ?? [];
        for (const sample of samples.length > 1 ? samples.slice(0, -1) : []) {
          const p = getCanvasOffset(sample);
          mgr.onPointerMove(p.x, p.y, mods);
        }
      }
      mgr.onPointerMove(pos.x, pos.y, mods);
      applyCursor();

      const canvasPos = renderer.getViewport().screenToCanvas(pos.x, pos.y);
      lastPointerCanvasRef.current = canvasPos;
      lastPointerScreenRef.current = pos;
      handleCollabMouseMove(canvasPos.x, canvasPos.y);
    },
    [getCanvasOffset, handleCollabMouseMove, applyCursor],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const mgr = interactionRef.current;
      if (!mgr) return;
      const wasTracked = activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size === 0) stopEdgeScroll();

      if (pinchRef.current) {
        if (activePointersRef.current.size >= 2) return;
        pinchRef.current = null;
        const [left] = activePointersRef.current.values();
        if (left) mgr.panOn(left.x, left.y);
        return;
      }
      if (!wasTracked) return;

      const pos = getCanvasOffset(e);
      mgr.onPointerUp(pos.x, pos.y);
      useElementsStore.getState().endHistoryBatch();
      applyCursor();

      if (mgr.consumeContextMenuRequest()) {
        // Right-click on an unselected element selects it first (like every desktop app)
        const hit = mgr.hitTestAt(pos.x, pos.y);
        const selected = useSelectionStore.getState().selectedIds;
        if (hit && !selected.has(hit.id)) {
          useSelectionStore.getState().selectMultiple(mgr.getSelectionFor(hit));
        } else if (!hit) {
          useSelectionStore.getState().clearSelection();
        }
        const canvasPoint = rendererRef.current!.getViewport().screenToCanvas(pos.x, pos.y);
        pickCellForMenu(hit, canvasPoint);
        lastPointerCanvasRef.current = canvasPoint;
        setContextMenu({ x: pos.x, y: pos.y, canvasPoint, onElement: !!hit });
      }
    },
    [getCanvasOffset, applyCursor, stopEdgeScroll],
  );

  // Holding or releasing Shift / Alt / Ctrl mid-gesture takes effect at once,
  // without waiting for the pointer to move (axis lock, from-centre, no-snap)
  useEffect(() => {
    const onModifierKey = (e: KeyboardEvent) => {
      if (e.key !== 'Shift' && e.key !== 'Alt' && e.key !== 'Control' && e.key !== 'Meta') return;
      const mgr = interactionRef.current;
      if (!mgr || !mgr.isGestureActive()) return;
      // Alt on its own would focus the browser menu bar on Windows/Linux
      if (e.key === 'Alt') e.preventDefault();
      mgr.onModifiersChange({
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
      });
    };
    window.addEventListener('keydown', onModifierKey);
    window.addEventListener('keyup', onModifierKey);
    return () => {
      window.removeEventListener('keydown', onModifierKey);
      window.removeEventListener('keyup', onModifierKey);
    };
  }, []);

  useEffect(() => stopEdgeScroll, [stopEdgeScroll]);

  // Shift+F10 or the Menu key: the context menu from the keyboard, on the
  // selection (or the middle of the canvas)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) return;
      if (shortcutsStandAside(e)) return;
      const renderer = rendererRef.current;
      const container = containerRef.current;
      if (!renderer || !container) return;
      e.preventDefault();
      const elements = useElementsStore.getState().elements;
      const selected = Array.from(useSelectionStore.getState().selectedIds)
        .map((id) => elements.get(id))
        .filter((el): el is MavisElement => !!el && !el.isDeleted);
      const bounds = selected.length > 0 ? unionVisualBounds(selected) : null;
      const viewport = renderer.getViewport();
      const w = container.clientWidth;
      const h = container.clientHeight;
      let { x, y } = { x: w / 2, y: h / 2 };
      if (bounds) {
        const centre = viewport.canvasToScreen(
          bounds.x + bounds.width / 2,
          bounds.y + bounds.height / 2,
        );
        x = Math.min(Math.max(centre.x, 16), w - 16);
        y = Math.min(Math.max(centre.y, 16), h - 16);
      }
      setContextMenu({
        x,
        y,
        canvasPoint: viewport.screenToCanvas(x, y),
        onElement: selected.length > 0,
      });
    };
    // The Menu key also sends the browser's own context menu event (not a
    // right-click: button 0); the canvas's menu is already open
    const onNativeMenu = (e: MouseEvent) => {
      // (A Mac Ctrl+click is a mouse button 0 too: leave it alone)
      if (e.button !== 0 || e.ctrlKey) return;
      const target = e.target as HTMLElement | null;
      const field = 'input, textarea, select, [contenteditable="true"], [aria-modal="true"]';
      if (target?.closest(field)) return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('contextmenu', onNativeMenu);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('contextmenu', onNativeMenu);
    };
  }, []);

  const handleContextMenu = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    // Our own menu opens on right-button release (so right-drag can pan)
    e.preventDefault();
  }, []);

  // Wheel must be a non-passive native listener, otherwise preventDefault()
  // is ignored and pinch-zoom zooms the whole page instead of the canvas.
  useEffect(() => {
    const canvas = interactiveCanvasRef.current;
    if (!canvas) return;
    // 'auto': a mouse wheel zooms, a trackpad scrolls; or both scroll
    const behaviour = () => (useUIStore.getState().mouseWheel === 'scroll' ? 'pan' : 'auto');
    const interpreter = new WheelInterpreter(behaviour());
    const unsubscribeWheel = useUIStore.subscribe((ui, prev) => {
      if (ui.mouseWheel !== prev.mouseWheel) interpreter.setBehavior(behaviour());
    });
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const mgr = interactionRef.current;
      if (!mgr) return;
      const rect = canvas.getBoundingClientRect();
      const intent = interpreter.interpret({
        deltaX: e.deltaX,
        deltaY: e.deltaY,
        deltaMode: e.deltaMode,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        timeStamp: e.timeStamp,
        wheelDeltaY: (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY,
      });
      mgr.onWheel(e.clientX - rect.left, e.clientY - rect.top, intent);
      setContextMenu(null);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      unsubscribeWheel();
      canvas.removeEventListener('wheel', onWheel);
    };
  }, []);

  // ─── Image Drop ────────────────────────────────────────────

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const renderer = rendererRef.current;
    if (!renderer) return;
    const pos = getCanvasOffset(e);
    const at = renderer.getViewport().screenToCanvas(pos.x, pos.y);
    // A shape dragged in from the library lands where it was dropped
    const fromLibrary = e.dataTransfer.getData(LIBRARY_DRAG_TYPE);
    if (fromLibrary && dropFromLibrary(fromLibrary, at)) return;
    if (!usePermissionStore.getState().canEdit) return;
    void placeFiles(Array.from(e.dataTransfer.files), at);
  }, [getCanvasOffset]);

  // ─── Text Editor Key Handling ──────────────────────────────

  const handleTextEditorKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      // An input method is composing (Japanese, Chinese, Korean): its keys,
      // Enter included, are its own
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      // A name: Enter keeps it, Escape leaves the one it was given (as in a list of files)
      if (textEditState?.nameBefore && (e.key === 'Escape' || e.key === 'Enter')) {
        e.preventDefault();
        e.stopPropagation();
        finalizeTextEdit(e.key === 'Escape' ? 'cancel' : 'explicit');
        return;
      }
      // Escape or Ctrl/Cmd+Enter finish; Enter adds a line, as in Excalidraw,
      // tldraw, Figma and Miro (clicking away finishes too)
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        e.stopPropagation();
        finalizeTextEdit(e.key === 'Escape' ? 'cancel' : 'explicit');
        return;
      }
      // Tab in a list: an item inside the one above (Shift: back out)
      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (textFieldRef.current?.indent(e.shiftKey ? -1 : 1)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }
      // In a table: Tab goes on to the next cell (Shift: back), Enter to the
      // one below; Shift+Enter, or Enter in a list, is a new line
      const inTable = textEditState && parseCellTextId(textEditState.elementId);
      const onwards =
        (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) ||
        (e.key === 'Enter' && !e.shiftKey && !textFieldRef.current?.format().list);
      if (inTable && onwards) {
        e.preventDefault();
        e.stopPropagation();
        finalizeTextEdit();
        const table = openTable();
        if (!table) return;
        const next =
          e.key === 'Tab'
            ? cellAfter(table, inTable.cell, e.shiftKey)
            : cellBeside(table, inTable.cell, 1, 0);
        // (Nothing further that way: it stays picked)
        if (!next || (next.row === inTable.cell.row && next.column === inTable.cell.column)) return;
        // (After the last cell, in a row that wasn't there a moment ago)
        const text = cellText(openTable() ?? table, next);
        // (What's in it already is selected: typing goes over it, as in a document's tables)
        replaceOnOpenRef.current = true;
        if (text) startTextEditing(text, false);
        return;
      }
      // Tab on a sticky note: another beside it, ready to write on (Miro)
      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && textEditState) {
        const { elements } = useElementsStore.getState();
        const label = elements.get(textEditState.elementId);
        const noteId = label?.type === 'text' ? (label as TextElement).containerId : null;
        if (!noteId || !isNote(elements.get(noteId))) return;
        e.preventDefault();
        e.stopPropagation();
        finalizeTextEdit();
        const nextNote = { mark: useElementsStore.getState().markHistory() };
        const next = addNoteBeside(noteId, { x: e.shiftKey ? -1 : 1, y: 0 }, { inRows: true });
        const note = next ? useElementsStore.getState().elements.get(next) : undefined;
        if (!note) return;
        startTextEditing(note, true);
        setTextEditState((state) => state && { ...state, nextNote });
      }
    },
    [finalizeTextEdit, startTextEditing, textEditState],
  );

  // ─── Cursor ───────────────────────────────────────────────

  const getCursorClass = (): string => {
    if (activeTool === 'hand') return 'cursor-grab';
    if (activeTool === 'select') return 'cursor-default';
    if (activeTool === 'text') return 'cursor-text';
    if (activeTool === 'eraser') return 'cursor-eraser';
    return 'cursor-crosshair';
  };

  // ─── Keyboard: Tab moves between shapes ────────────────────

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    // (From cell to cell while a table's are picked: hooks/useKeyboard.ts)
    if (pickedCells()) return;
    const shapes = tabbableShapes(computeElementList(true));
    const next = nextTabStop(shapes, useSelectionStore.getState().selectedIds, e.shiftKey);
    if (!next) {
      // Past the last shape: leave the canvas (nothing selected behind)
      useSelectionStore.getState().clearSelection();
      return;
    }
    e.preventDefault();
    useSelectionStore.getState().select(next);
    const el = useElementsStore.getState().elements.get(next);
    const renderer = rendererRef.current;
    const container = containerRef.current;
    if (el && renderer && container) {
      // Bring it on screen if it isn't
      const { width, height } = container.getBoundingClientRect();
      const view = visibleBounds(renderer.getViewport().getViewport(), { width, height });
      const b = getVisualBounds(el);
      const inside =
        b.x >= view.x && b.y >= view.y && b.x + b.width <= view.x + view.width && b.y + b.height <= view.y + view.height;
      if (!inside) getCanvasController()?.centerOn?.({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
    }
    rendererRef.current?.invalidateStatic();
  };

  // ─── Text Editor Positioning ───────────────────────────────

  /**
   * Where the editor goes and how it looks: in the label's own box, aligned
   * and wrapped as the canvas will draw it (a shape's label in its box; a
   * connector's label, and free text, on one line that grows as you type).
   */
  const getTextEditorStyles = (): {
    frame: React.CSSProperties;
    editor: React.CSSProperties & { '--link-ink': string };
  } | null => {
    if (!textEditState) return null;

    const el = editingElement;
    if (!el || el.type !== 'text') return null;

    const textEl = el as TextElement;
    const renderer = rendererRef.current;
    if (!renderer) return null;

    const zoom = renderer.getViewport().getViewport().zoom;
    const container = textEl.containerId
      ? useElementsStore.getState().elements.get(textEl.containerId)
      : undefined;
    // Beside its shape, it's as wide as it gets while it's written
    const beside = !!container && labelSideIn(container) !== null;
    const box = beside ? boundTextBox(container, textEl) : textEl;
    const screenPos = renderer.getViewport().canvasToScreen(box.x, box.y);
    if (hasName(container)) return nameEditorStyles(container, textEl, zoom, screenPos);
    // Free text with a width of its own wraps at it, as in a shape
    const inShape =
      (!!container && !isLinear(container)) || (!container && textEl.autoResize === false);
    const onConnector = !!container && isLinear(container);
    const vertical = textEl.verticalAlign ?? 'top';
    const ink = shownInk(textEl.strokeColor, 'stroke', isNote(container));
    // Written on it as it is, not on a form: a note's paper, a table's cell
    const onPaper = isNote(container) || isTable(container);

    return {
      frame: {
        position: 'absolute',
        left: `${screenPos.x}px`,
        top: `${screenPos.y}px`,
        width: inShape || onConnector ? `${box.width * zoom}px` : undefined,
        height: inShape ? `${box.height * zoom}px` : undefined,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: !inShape
          ? 'flex-start'
          : vertical === 'middle'
            ? 'center'
            : vertical === 'bottom'
              ? 'flex-end'
              : 'flex-start',
        alignItems: onConnector ? 'center' : 'stretch',
        // Turned as its shape is, about the same middle
        ...(textEl.angle &&
          !onConnector && {
            transform: `rotate(${textEl.angle}rad)`,
            transformOrigin: `${(box.width / 2) * zoom}px ${(box.height / 2) * zoom}px`,
          }),
        pointerEvents: 'none',
        zIndex: 100,
      },
      editor: {
        pointerEvents: 'auto',
        // Taller than its box, it overflows evenly about the middle (as the
        // shape will grow), never squeezed into the box
        flexShrink: 0,
        width: inShape ? '100%' : 'auto',
        // A connector's label wraps at the width it's drawn at
        maxWidth: onConnector ? `${labelWrap(container as LinearElement) * zoom}px` : undefined,
        minWidth: inShape ? undefined : `${Math.max(4, textEl.fontSize * zoom * 0.6)}px`,
        minHeight: `${textEl.fontSize * textEl.lineHeight * zoom}px`,
        font: cssFont(textEl.fontSize * zoom, textEl.fontFamily),
        color: ink,
        '--link-ink': linkInk(ink),
        textAlign: textEl.textAlign,
        outline: 'none',
        // An edge that takes no room: the text wraps at exactly the label's width
        border: 'none',
        boxShadow: onPaper ? 'none' : '0 0 0 1px rgba(37, 99, 235, 0.4)',
        borderRadius: '2px',
        background: onPaper ? 'transparent' : 'rgba(255, 255, 255, 0.8)',
        padding: '0',
        margin: '0',
        // Wrapped at the label's width like the canvas (long words kept whole)
        whiteSpace: inShape || onConnector ? 'pre-wrap' : 'pre',
        wordBreak: 'normal',
        // A word too long for the shape breaks, as the canvas draws it (wrapLines)
        overflowWrap: inShape || onConnector ? 'anywhere' : 'normal',
        lineHeight: `${textEl.lineHeight}`,
        caretColor: ink,
      },
    };
  };

  const textEditorStyles = getTextEditorStyles();
  /** The nested system or the frame whose name is being written. */
  const nameHolder =
    textEditState?.nameBefore && editingElement?.type === 'text'
      ? useElementsStore.getState().elements.get(editingElement.containerId ?? '')
      : undefined;

  // ─── Render ───────────────────────────────────────────────

  return (
    <div
      ref={containerRef}
      data-canvas-container
      // clip, not hidden: nothing (a focused menu or editor near the edge)
      // can scroll the canvas out from under the pointer
      className={`relative flex-1 overflow-clip ${getCursorClass()}`}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <canvas
        ref={staticCanvasRef}
        className="mavis-canvas-layer absolute inset-0"
        style={{ pointerEvents: 'none' }}
      />
      <canvas
        ref={interactiveCanvasRef}
        className="mavis-canvas-layer absolute inset-0"
        style={{ touchAction: 'none' }}
        tabIndex={0}
        role="application"
        aria-roledescription="diagram canvas"
        aria-label="Diagram canvas. Tab moves between shapes, Enter edits a label or opens a nested diagram, arrow keys move the selection, Delete removes it."
        onKeyDown={handleCanvasKeyDown}
        onPointerDown={(e) => {
          // Keyboard focus follows the pointer here (unless typing somewhere)
          const active = document.activeElement as HTMLElement | null;
          if (!active || active === document.body || active.tagName === 'CANVAS') {
            e.currentTarget.focus({ preventScroll: true });
          }
          handlePointerDown(e);
        }}
        onMouseDown={(e) => {
          // Keep focus in the editor this press just opened (see editorOpenedByPressRef)
          if (editorOpenedByPressRef.current) e.preventDefault();
          editorOpenedByPressRef.current = false;
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={(e) => {
          // The system took the pointer away (a touch turned into a scroll,
          // a palm): put back what the gesture changed, don't commit it
          const mgr = interactionRef.current;
          if (mgr?.isGestureActive()) mgr.cancelGesture();
          handlePointerUp(e);
        }}
        onTouchEnd={(e) => {
          // The pointer events did what the touch was for. The browser's click
          // after it would press whatever came up under the finger: a menu's item
          if (e.cancelable) e.preventDefault();
        }}
        onContextMenu={handleContextMenu}
      />
      {comparing && (
        <Suspense fallback={null}>
          <DiffOverlay />
        </Suspense>
      )}
      <ChangeFlash />
      <CanvasAnnouncer />
      <LinkLayer editingId={textEditState?.elementId ?? null} />
      <CommentLayer />
      {!presenting && !comparing && canEdit && !contextMenu && (
        <TableControls canvasRef={containerRef} onMenu={openSelectionMenu} />
      )}
      <CursorOverlay />
      {/* Editing controls; a presentation shows the map alone */}
      {!presenting && (
        <>
          <Minimap />
          {/* Bottom right: undo and redo, then the zoom. On a phone, above
              the tools (upright), or beside them */}
          <div
            data-over-canvas
            className={`pointer-events-none absolute z-20 flex items-end gap-2 ${
              compact
                ? 'inset-x-2 bottom-[68px] justify-between sm:bottom-2 sm:left-auto'
                : 'bottom-3 right-3'
            }`}
          >
            <UndoRedoControls />
            <ZoomControls />
          </div>
        </>
      )}
      {!presenting && canEdit && !textEditState && !contextMenu && !shapeOffer && (
        <SelectionToolbar canvasRef={containerRef} onMore={openSelectionMenu} />
      )}
      {shapeOffer && (
        <ShapeOffer
          x={shapeOffer.x}
          y={shapeOffer.y}
          onClose={closeShapeOffer}
          onPick={(choice) => {
            shapeAtConnectorEnd(shapeOffer.connectorId, choice);
            setShapeOffer(null);
            rendererRef.current?.invalidateStatic();
          }}
        />
      )}
      {contextMenu && (
        <ContextMenu state={contextMenu} onClose={() => setContextMenu(null)} />
      )}
      {textEditState && textEditorStyles && (
        <div style={textEditorStyles.frame} data-testid="text-editor-frame">
          <div
            ref={textEditorRef}
            className="mavis-canvas-editor"
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline={!nameHolder}
            aria-label={!nameHolder ? 'Text' : isFrame(nameHolder) ? 'Frame name' : 'Name'}
            style={textEditorStyles.editor}
            onKeyDown={handleTextEditorKeyDown}
            onBlur={(e) => {
              // (To its own toolbar, for a link's address: it's still being written)
              const to = e.relatedTarget as Element | null;
              if (to?.closest('[data-keeps-text-editor]')) return;
              const editor = e.currentTarget;
              if (leftForNothing(to)) requestAnimationFrame(() => focusAgain(editor));
              else finalizeTextEdit('blur');
            }}
          />
        </div>
      )}
      {textEditState && textField && editingElement && (
        <TextFormatBar
          field={textField}
          aroundId={(editingElement as TextElement).containerId ?? editingElement.id}
          oneLine={!!nameHolder}
          canvasRef={containerRef}
          onLeave={finalizeTextEdit}
        />
      )}
    </div>
  );
}

// ─── Utility ──────────────────────────────────────────────────

/**
 * Where a name is written, and how it looks: on the line it's drawn on, as
 * large (a frame's is at any zoom), and on past its end when it's longer.
 */
function nameEditorStyles(
  holder: Named,
  name: TextElement,
  zoom: number,
  at: Point,
): { frame: React.CSSProperties; editor: React.CSSProperties & { '--link-ink': string } } {
  const ofFrame = isFrame(holder);
  const k = ofFrame ? 1 : zoom;
  const { height, gap } = FRAME_TITLE;
  // (A frame's own corner: its name keeps the same distance from it)
  const top = ofFrame ? at.y + (holder.y - name.y) * zoom - gap - height : at.y;
  const ink = shownInk(name.strokeColor, 'stroke', false);
  const width = ofFrame ? 0 : name.width * k;
  return {
    frame: {
      position: 'absolute',
      left: `${at.x}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${name.height * k}px`,
      display: 'flex',
      alignItems: 'center',
      ...(name.angle && { transform: `rotate(${name.angle}rad)` }),
      pointerEvents: 'none',
      zIndex: 100,
    },
    editor: {
      pointerEvents: 'auto',
      flexShrink: 0,
      minWidth: ofFrame ? '72px' : '100%',
      font: nameFont(name.fontSize * k, PLAIN_FORMAT, ofFrame ? FRAME_NAME_WEIGHT : undefined),
      lineHeight: `${name.lineHeight}`,
      color: ink,
      '--link-ink': linkInk(ink),
      textAlign: 'left',
      outline: 'none',
      border: 'none',
      boxShadow: '0 0 0 1px rgba(37, 99, 235, 0.6)',
      borderRadius: '2px',
      background: 'transparent',
      padding: '0',
      margin: '0',
      whiteSpace: 'pre',
      caretColor: ink,
    },
  };
}

/** A nested system or a frame as it's drawn while its name is written: the editor shows that. */
const withoutName = (el: Named): Named =>
  // (One with none at all is drawn as "Nested diagram")
  isFrame(el) ? { ...el, name: '' } : { ...el, label: ' ' };

/** A table as it's drawn while one of its cells is written in: the editor shows those words. */
function withoutWords(table: TableElement, cell: CellRef): TableElement {
  const key = cellKey(cell.row, cell.column);
  if (!table.cells[key]?.text) return table;
  return { ...table, ...changeCells(table, { [key]: { text: '', runs: undefined } }) };
}

/** A right-click on a table is on the cell there, unless it's one of those picked. */
function pickCellForMenu(hit: MavisElement | null, at: Point): void {
  const table = openTable();
  if (!table || hit?.id !== table.id) return;
  const on = fromCorner(table, at);
  const cell = cellAt(table, on.x, on.y);
  const picked = pickedIn(table);
  if (!cell || (picked?.rows.includes(cell.row) && picked.columns.includes(cell.column))) return;
  pickCell(table, cell);
}

/** The picked cells' boxes: the same object until they, or their table, change. */
const pickedNow = (() => {
  let from: { table: TableElement; picked: unknown } | null = null;
  let boxes: ReturnType<typeof pickedBoxes> | null = null;
  return () => {
    const { picked } = useCellStore.getState();
    const table = picked ? openTable() : null;
    if (!table) return (from = null);
    if (from?.table !== table || from.picked !== picked) {
      from = { table, picked };
      const cells = pickedIn(table);
      boxes = cells && pickedBoxes(cells);
    }
    return boxes;
  };
})();

/** A colour of the text being written, as the canvas draws it for this person now. */
function shownInk(color: string, role: 'stroke' | 'fill', onNote: boolean): string {
  const styled = styleColor(color, role, useCanvasStyleStore.getState().style);
  const kept = onNote && useThemeStore.getState().theme === 'dark';
  return kept ? keptInDark(styled, role) : styled;
}

/** The width a connector's label wraps at (canvas units). */
const labelWrap = (connector: LinearElement) => connectorLabelRoom(connector).width;

/** The width a text wraps at (canvas units): none for free text as wide as its words. */
function wrapWidthOf(text: TextElement): number {
  const container = text.containerId
    ? useElementsStore.getState().elements.get(text.containerId)
    : undefined;
  if (container && isLinear(container)) return labelWrap(container as LinearElement);
  return container || text.autoResize === false ? text.width : Infinity;
}

const IS_APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** The same element, faded: about to be erased. One copy per version of it. */
const fadedCopies = new WeakMap<MavisElement, MavisElement>();
/** The floating inspector's width plus its margins. */
const INSPECTOR_INSET = 240 + 24;

const sameView = (a: Viewport, b: Viewport): boolean =>
  a.zoom === b.zoom && a.scrollX === b.scrollX && a.scrollY === b.scrollY;

/** Where bounds on the canvas are on screen. */
const onScreen = (b: NonNullable<ReturnType<typeof unionVisualBounds>>, vp: Viewport) => ({
  left: b.x * vp.zoom + vp.scrollX,
  top: b.y * vp.zoom + vp.scrollY,
  right: (b.x + b.width) * vp.zoom + vp.scrollX,
  bottom: (b.y + b.height) * vp.zoom + vp.scrollY,
});

/**
 * Where content is framed when the canvas fits it: clear of the tools on the
 * left (or along the bottom of a phone), the card of a presentation, and the
 * inspector on the right (with something selected it floats there), and never
 * closer than 150%, so a level with one box isn't shown huge.
 */
function fitFrame(container: HTMLElement, width: number): FitFrame {
  const box = container.getBoundingClientRect();
  const boxOf = (id: string) =>
    document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
  const card = boxOf('presentation-card');
  if (card) return { bottom: Math.min(box.bottom - card.top, box.height / 2), maxZoom: 1.5 };
  const tools = boxOf('toolbar');
  if (tools && tools.width > tools.height) {
    // A phone: the tools along the bottom, and undo and zoom above them
    const top = Math.min(tools.top, boxOf('zoom-controls')?.top ?? tools.top);
    return { bottom: Math.min(Math.max(0, box.bottom - top), box.height / 3), maxZoom: 1.5 };
  }
  const left =
    tools && tools.width > 0 && tools.left < box.left + box.width / 2
      ? Math.max(0, tools.right - box.left)
      : 0;
  // Never squeezed into less than half the canvas
  const right = Math.min(inspectorInset(), width / 2);
  return { left: Math.min(left, width / 4), right, maxZoom: 1.5 };
}

/** The room left around content that's fitted: a phone hasn't as much to spare. */
const fitMargin = (width: number): number => Math.min(64, Math.round(width / 16));

/** How much of the canvas's right side the inspector covers (it shows for a selection). */
function inspectorInset(): number {
  // (A phone's comes up from the bottom, when it's asked for)
  if (isCompact()) return 0;
  const { selectedIds } = useSelectionStore.getState();
  if (!usePermissionStore.getState().canEdit || selectedIds.size === 0) return 0;
  if (useUIStore.getState().showStylePanel) return INSPECTOR_INSET;
  // Closed, a shape with a name still shows what it stands for there
  if (selectedIds.size > 1) return 0;
  const [id] = selectedIds;
  const el = useElementsStore.getState().elements.get(id);
  if (!el || el.type === 'arrow' || el.type === 'line' || el.type === 'text') return 0;
  if (isNote(el)) return 0;
  if (useSelectionStore.getState().made === id && el.type !== 'portal') return 0;
  const named = el.type === 'portal' || el.boundElements.some((b) => b.type === 'text');
  return named ? INSPECTOR_INSET : 0;
}

function fadedForEraser(el: MavisElement): MavisElement {
  let faded = fadedCopies.get(el);
  if (!faded) {
    faded = { ...el, opacity: Math.round(el.opacity * 0.3) } as MavisElement;
    fadedCopies.set(el, faded);
  }
  return faded;
}
