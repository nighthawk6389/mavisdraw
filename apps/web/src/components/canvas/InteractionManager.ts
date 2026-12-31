import type {
  MavisElement,
  Point,
  Bounds,
  LinearElement,
  TableElement,
  TextElement,
  TrackBinding,
} from '@mavisdraw/types';
import type { Tool } from '../../stores/toolStore';
import { anchoredPoint, labelledShapeMinHeight } from '../../stores/elementBindings';
import { outlineSpot } from '../../stores/shapeOutline';
import { wrappedTextHeight } from '../../utils/textLayout';
import { fitTable, type CellRoom } from '../../utils/tableFit';
import {
  cellTarget,
  cellUnits,
  joinedTo,
  raisedAbove,
  settleInCells,
  tablesAmong,
  type CellTarget,
} from '../../utils/cellDrops';
import {
  cellAt,
  cellKey,
  cellText,
  dividerAt,
  fromCorner,
  heldAt,
  isFrame,
  isFreeText,
  isHolder,
  isTable,
  moveSquareEnd,
  resizeTracks,
  roomNeeded,
  scaleTable,
  shapesInCells,
  tableLayout,
  withContents,
  withoutContents,
  type Axis,
  type CellRef,
} from '@mavisdraw/math';
import { MIN_ZOOM, type ViewportManager } from './ViewportManager';
import {
  hitTestElements,
  hitTestSelectionBox,
  hitTestTransformHandle,
  hitTestElement,
  hitTestElementsWithGroups,
  getGroupElementIds,
  hitTestEraser,
  hitTestLasso,
  hitTestAnchorPoint,
  getQuickAddPoints,
  hitTestQuickAdd,
  offersQuickAdd,
  isBindable,
  passThrough,
  findNearbyShapeForAnchors,
  hitTestEndpointHandle,
  hitTestMidpointHandle,
  hitTestWaypoint,
  getAnchorPoints,
  ANCHOR_DOT_OFFSET_PX,
  setHitTestZoom,
  hitTestElbowSegment,
  computeElbowPoints,
  labelDraggedTo,
  connectorLabelPoint,
  distanceToSegment,
  getVisualBounds,
  selectionFrame,
  frameContainsPoint,
  unionVisualBounds,
  type AnchorPosition,
  type AnchorSpot,
  type ResizeHandle,
  type SelectionFrame,
} from './HitTesting';
import { simplifyTuplePoints, applyElbowSegmentDrag } from '@mavisdraw/math';
import type { WheelIntent } from './wheel';
import {
  asSettled,
  atDot,
  atOtherRow,
  endTargetAt,
  settledConnector,
  surrounds,
  trackJoined,
  type EndTarget,
  type SnapTarget,
} from './connectorEnds';
import {
  creationBox,
  dominantAxis,
  exceedsDragThreshold,
  handleSides,
  lockToAxis,
  placedBox,
  resizeBox,
  resizeRotatedBox,
  resizeSnapCandidates,
  rotationDelta,
  scaleElementBox,
  snapVectorAngle,
  turnedAbout,
} from './gestures/transform';
import {
  SNAP_DISTANCE_PX,
  alignmentGuides,
  createSnapContext,
  snapMovingBox,
  snapToGrid,
  snapValues,
  type SnapContext,
  type SnapGuide,
} from './gestures/snapping';

export type InteractionMode =
  | 'idle'
  | 'panning'
  /** A finger is down, and may yet be a tap, a look around or a hold. */
  | 'finger'
  | 'creating'
  /** The text tool, pressed over nothing: a click writes there, a drag draws the text's width. */
  | 'placing-text'
  | 'creating-from-anchor'
  | 'dragging'
  | 'resizing'
  | 'rotating'
  | 'selecting'
  | 'drawing-freedraw'
  | 'rebinding-endpoint'
  | 'moving-waypoint'
  | 'pending-waypoint'
  | 'dragging-elbow-segment'
  /** A connector's label slid along it. */
  | 'sliding-label'
  /** A line between two of a table's rows or columns, dragged. */
  | 'sizing-track'
  /** Dragging over a table's cells picks them. */
  | 'picking-cells'
  | 'erasing'
  | 'lasso'
  /** A connector drawn point by point: click, click…; double-click, Enter or Escape ends it. */
  | 'polyline';

/** Keyboard modifiers held during a pointer gesture. */
const NO_SPOTS: readonly AnchorSpot[] = [];

export interface PointerModifiers {
  shiftKey: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}

export interface PointerDownInfo extends PointerModifiers {
  button: number;
  /** 'mouse' | 'pen' | 'touch' — coarse pointers get a larger drag threshold. */
  pointerType?: string;
}

export interface ElementUpdate {
  id: string;
  changes: Partial<MavisElement>;
}

export interface InteractionCallbacks {
  /** The cursor changed with nothing moving (Space held to pan, or let go). */
  onCursorChange?: () => void;
  getElements: () => MavisElement[];
  getActiveTool: () => Tool;
  getSelectedIds: () => Set<string>;
  getViewport: () => ViewportManager;

  // Selection
  select: (id: string) => void;
  /** Select what was only just made: its details wait until it's clicked. */
  selectMade?: (id: string) => void;
  /** A click on what was already all that's selected. */
  clickedSelected?: () => void;
  /** A finger stayed where it was: it has hold of what's there. */
  onHeld?: () => void;
  selectMultiple: (ids: string[]) => void;
  addToSelection: (id: string) => void;
  clearSelection: () => void;
  selectElementsInBox: (ids: string[]) => void;
  setHovered: (id: string | null) => void;

  // Selection box visual
  startSelectionBox: (point: Point) => void;
  updateSelectionBox: (point: Point) => void;
  endSelectionBox: () => void;

  // Element CRUD
  createElement: (
    type: Tool,
    diagramId: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ) => MavisElement;
  addElement: (element: MavisElement) => void;
  updateElement: (id: string, updates: Partial<MavisElement>) => void;
  updateElementSilent: (id: string, updates: Partial<MavisElement>) => void;
  /** Many updates as one store change, no undo step of its own (drag, resize). */
  updateElementsSilent: (updates: ElementUpdate[]) => void;
  deleteSelectedElements: () => void;
  /** Delete these elements as one undo step (the eraser). */
  eraseElements?: (ids: string[]) => void;
  /** The connector a shape put down as it is would become a step of. */
  flowUnder?: (shape: MavisElement) => LinearElement | null;
  /** Make a shape a step of the connector it was put on, in the same undo step. */
  insertStep?: (shapeId: string, connectorId?: string) => void;
  pushHistory: () => void;
  /** Copy elements in place, labels included (Alt-drag). Returns the copies. */
  duplicateElements?: (ids: string[]) => MavisElement[];
  /** Remove never-committed elements entirely (a cancelled Alt-drag's copies). */
  discardElements?: (ids: string[]) => void;

  // Binding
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
  /** `record: false`: part of the gesture's undo step, not one of its own. */
  unbindArrow: (arrowId: string, endpoint: 'start' | 'end', record?: boolean) => void;
  moveElementWithBindings: (id: string, newX: number, newY: number) => void;

  // Text editing
  startTextEditing: (element: MavisElement, isNew: boolean) => void;

  // Tool
  resetToSelect: () => void;
  isToolLocked: () => boolean;
  /** The size a click with this tool makes, where it isn't the element type's own. */
  newShapeSize?: (tool: Tool) => { width: number; height: number } | null;
  /** Words are being typed on the canvas. */
  isEditingText?: () => boolean;

  // Snapping
  /** Grid size to snap to, or null when snapping to the grid is off. */
  getGridSnap?: () => number | null;
  /** Smart guides on (the default); Ctrl/Cmd still skips snapping for one gesture. */
  isObjectSnapEnabled?: () => boolean;
  /** The canvas-space rectangle on screen: only shapes you can see are snap targets. */
  getVisibleBounds?: () => Bounds | null;

  // Render
  invalidateStatic: () => void;

  // Portal drill-down
  onPortalDrillDown?: (portalElement: MavisElement) => void;

  /** Viewers can look, select and drill in, but not change anything. */
  isReadOnly?: () => boolean;
  /** Tell the person something happened to what they were doing (a short notice). */
  notify?: (message: string) => void;
  /**
   * A connector out of a shape was let go over empty canvas: offer a shape
   * to put at its loose end (Lucidchart, Miro). `at`: the end, canvas units.
   */
  offerShapeAtEnd?: (connectorId: string, at: Point) => void;
  /** The cell typing goes into in this table, if cells are picked in it. */
  pickedCell?: (table: TableElement) => CellRef | null;
  /** Pick a table's cells, from one to another. */
  pickCells?: (table: TableElement, from: CellRef, to: CellRef) => void;
  /** A double-click on the line after a row or column: as large as its words. */
  fitTrack?: (table: TableElement, axis: Axis, id: string) => void;
  /** A click on one of a shape's add-next arrows: the next shape that way, joined to it. */
  addConnectedShape?: (sourceId: string, direction: { x: -1 | 0 | 1; y: -1 | 0 | 1 }) => void;
  onPortalCreated?: (portalElement: MavisElement) => void;
}

const SHAPE_TOOLS = new Set<Tool>([
  'rectangle',
  'ellipse',
  'diamond',
  'cylinder',
  'queue',
  'shape',
  'note',
  'frame',
  'table',
  'line',
  'arrow',
  'freedraw',
  'text',
  'portal',
]);

/** The eraser's reach around the pointer, and how finely its path is followed (screen px). */
const ERASER_RADIUS_PX = 6;
const ERASER_STEP_PX = 4;
const IS_APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** A size as people read it: "240 × 120". */
/** These shapes and their labels. */
const withBoundText = (ids: string[], elements: ReadonlyMap<string, MavisElement>): string[] =>
  ids.flatMap((id) => [
    id,
    ...(elements.get(id)?.boundElements ?? []).filter((b) => b.type === 'text').map((b) => b.id),
  ]);

const cellId = ({ table, cell }: CellTarget) => `${table.id}:${cellKey(cell.row, cell.column)}`;

const sizeLabel = (width: number, height: number) =>
  `${Math.round(width)} × ${Math.round(height)}`;

/** Shapes that take a label inside them. */
const LABELLED_TYPES = new Set(['rectangle', 'ellipse', 'diamond', 'triangle', 'cylinder', 'queue']);
/** How near the line between two rows or columns takes hold of it (screen px). */
const DIVIDER_PX = 4;
/** Connection dots: where they answer a press, and how near a shape shows them (screen px). */
const ANCHOR_HIT_PX = 10;
const ANCHOR_PROXIMITY_PX = 30;
/** How long the eraser's trail stays visible. */
const ERASER_TRAIL_MS = 200;

/** Tools that draw a box: a click places one at its default size. */
const BOX_TOOLS = new Set<Tool>([
  'rectangle',
  'ellipse',
  'diamond',
  'cylinder',
  'queue',
  'shape',
  'portal',
  'note',
  'frame',
  'table',
]);

/** Direction each handle pulls in, degrees clockwise from "right" (y points down). */
const HANDLE_DIRECTION_DEG: Record<ResizeHandle, number> = {
  'middle-right': 0,
  'bottom-right': 45,
  'bottom-center': 90,
  'bottom-left': 135,
  'middle-left': 180,
  'top-left': 225,
  'top-center': 270,
  'top-right': 315,
};
const RESIZE_CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];

/** Resize cursor for a handle, turned with a rotated frame. */
function resizeCursor(handle: ResizeHandle, angle: number): string {
  const degrees = HANDLE_DIRECTION_DEG[handle] + (angle * 180) / Math.PI;
  return RESIZE_CURSORS[((Math.round(degrees / 45) % 4) + 4) % 4];
}

/** The cursor over a line between two of a table's rows (or columns), turned with the table. */
function dividerCursor(axis: 'row' | 'column', angle: number): string {
  const eighths = ((Math.round(angle / (Math.PI / 4)) % 4) + 4) % 4;
  const across = axis === 'column';
  if (eighths % 2 === 0) return across === (eighths === 0) ? 'col-resize' : 'row-resize';
  return resizeCursor(across ? 'middle-right' : 'bottom-center', angle);
}

/**
 * Free text at a new scale: its font size, and its box scaled with it (the
 * box as it was measured when typed, so nothing jumps when the drag starts).
 */
function scaledText(text: TextElement, scale: number): Partial<TextElement> {
  const fontSize = Math.max(MIN_FONT_SIZE, Math.round(text.fontSize * scale * 10) / 10);
  const k = fontSize / text.fontSize;
  return {
    fontSize,
    width: Math.max(1, text.width * k),
    height: Math.max(1, text.height * k),
  };
}

/** A text box drawn narrower than this (screen pixels) is a click. */
const MIN_TEXT_BOX_PX = 24;

/** Text never shrinks below this while resizing (px). */
const MIN_FONT_SIZE = 4;

function isLinearType(type: string): boolean {
  return type === 'arrow' || type === 'line' || type === 'freedraw';
}

function boundsOverlap(a: Bounds, b: Bounds): boolean {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

export class InteractionManager {
  private mode: InteractionMode = 'idle';
  private callbacks: InteractionCallbacks;
  private diagramId: string;

  // Tracking state
  private startCanvasPoint: Point = { x: 0, y: 0 };
  private startScreenPoint: Point = { x: 0, y: 0 };
  private lastScreenPoint: Point = { x: 0, y: 0 };
  private creatingElement: MavisElement | null = null;
  private creatingSeed: number = 0;
  private creatingId: string = '';
  private dragStartPositions: Map<string, Point> = new Map();
  private dragStartSizes: Map<string, { width: number; height: number }> = new Map();
  private dragStartPoints: Map<string, [number, number][]> = new Map();
  private resizeHandle: ResizeHandle | null = null;
  private resizeStartBounds: Bounds | null = null;
  /** Angle of a single rotated shape being resized (its frame turns with it). */
  private resizeAngle = 0;
  /** Labels in the shapes being scaled together, and their size of type when it began. */
  private resizeLabelFonts: Map<string, number> | null = null;
  /** What the shapes in the cells of tables being resized need, as it began. */
  private resizeRoom: Map<string, CellRoom> | null = null;
  /** Pivot of a rotation gesture (centre of the selection frame). */
  private rotationCentre: Point = { x: 0, y: 0 };
  /** Angle of a single shape when its rotation started (Shift snaps its result). */
  private rotationBase = 0;
  /** The angle it's turned to so far. */
  private turnedTo = 0;
  private isSpacePressed = false;
  private freedrawPoints: [number, number][] = [];
  private freedrawMinX = Infinity;
  private freedrawMinY = Infinity;
  private freedrawMaxX = -Infinity;
  private freedrawMaxY = -Infinity;

  // Modifiers and pointer kind of the current gesture
  private mods: Required<PointerModifiers> = {
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
  };
  private pointerType = 'mouse';
  /** A finger's press, until it's clear what it's for, and whether it's on what's selected. */
  private waiting: { event: PointerDownInfo; onSelection: boolean } | null = null;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  /** The finger stayed still long enough: let go there, it asks for the menu. */
  private held = false;

  /** The press has moved past the drag threshold (drag / create gestures). */
  private dragActive = false;
  /** Elements as they were when the gesture started (Escape restores them). */
  private gestureOriginals: Map<string, MavisElement> = new Map();
  /** Selection when the press started (Escape / cancelled marquee restore it). */
  private selectionAtPress: string[] = [];
  /** Union bounds of what's being moved, at the start of the drag. */
  private dragStartBounds: Bounds | null = null;
  /** Copies made by an Alt-drag (discarded if the drag is cancelled). */
  private duplicateIds: string[] = [];
  /** Shift-click on a selected element: deselect it if the press doesn't turn into a drag. */
  private pendingDeselect: string[] | null = null;
  /** Click on one element of a multi-selection: select just it unless it turns into a drag. */
  private pendingSelectOnly: string[] | null = null;
  /** The press landed on empty space inside the selection frame. */
  private pressedOnFrame = false;
  /** The selected table's cell under this press: a click picks it (or, picked, writes in it). */
  private pressedCell: CellRef | null = null;
  /** Where the cells being picked by dragging start. */
  private pickingFrom: CellRef | null = null;
  /** The row or column being sized, and its table as the press found it. */
  private sizing: { table: TableElement; axis: Axis; id: string } | null = null;
  /** Where a shape being drawn started (snapped). */
  private creationOrigin: Point = { x: 0, y: 0 };
  /** When a point-by-point connector was finished (its closing double-click isn't a new one). */
  private polylineFinishedAt = 0;
  /** Selection kept by a Shift-marquee. */
  private marqueeBase: Set<string> = new Set();
  private lastMarqueeKey = '';

  // Smart guides state
  private snapContext: SnapContext | null = null;
  private currentSmartGuides: SnapGuide[] = [];

  // Anchor / connection state (Phase 3)
  private anchorTarget: MavisElement | null = null;
  private hoveredAnchor: AnchorPosition | null = null;
  private anchorNear: Point | null = null;
  private anchorSourceElement: MavisElement | null = null;
  /** The add-next arrow under the pointer, and the one pressed (a click on it adds a shape). */
  private hoveredQuickAdd: AnchorPosition | null = null;
  private quickAddPressed: AnchorPosition | null = null;
  /** Worked out once for a view of the diagram as it is (asked for every frame). */
  private quickAddSpots: {
    target: MavisElement;
    zoom: number;
    elements: MavisElement[];
    spots: AnchorSpot[];
  } | null = null;
  /** The frame under what's being dragged, and the one it was in when the drag began. */
  private frameTarget: MavisElement | null = null;
  private frameLeft: MavisElement | null = null;
  /** What's being dragged into cells (as it was), the cells it's over, and those it came from. */
  private dropUnits: MavisElement[][] = [];
  private cellTargets: CellTarget[] = [];
  private cellsLeft = new Set<string>();
  /** The connector the shape being dragged or drawn becomes a step of if let go now. */
  private stepTarget: LinearElement | null = null;
  /** Where shapes brought above a table by dragging them over it were stacked before. */
  private raised = new Map<string, number | undefined>();
  /** The connector being drawn as the pointer has it, before its ends go onto shapes. */
  private draft: LinearElement | null = null;
  /** What it starts from, and whether its end has been clear of that shape since. */
  private startTarget: EndTarget | null = null;
  private leftStart = false;
  /** Where the end of an existing connector being dragged goes if let go now. */
  private draftEnd: EndTarget | null = null;
  /** The shape a connector's end would attach to if let go (or pressed) now. */
  private snapTarget: SnapTarget | null = null;

  // Rebinding state (Phase 4)
  private rebindingEnd: 'start' | 'end' | null = null;
  private rebindingArrowId: string = '';
  private rebindingOriginal: LinearElement | null = null;

  // Waypoint state (Phase 5)
  private movingWaypointIndex: number = -1;
  private movingWaypointArrowId: string = '';
  /** The connector whose label is being slid along it, and where it sat before. */
  private slidingLabelArrowId = '';
  /** Where it was along its connector and off it, for Escape. */
  private slidingLabelFrom: Pick<LinearElement, 'labelPosition' | 'labelOffset'> = {};
  /** The middle of the label from where it was pressed. */
  private slidingLabelGrab: Point = { x: 0, y: 0 };
  private waypointOriginalPoints: [number, number][] = [];

  /** Segment whose "+" handle was pressed; a bend is inserted once the pointer moves. */
  private pendingWaypointSegment = -1;

  // Elbow segment drag state
  private elbowSegmentArrowId: string = '';
  private elbowSegmentIndex: number = -1;
  private elbowSegmentOrientation: 'horizontal' | 'vertical' = 'horizontal';
  private elbowSegmentOriginalPoints: [number, number][] = [];
  /** The dragged elbow route is auto-routed: freeze it once the drag starts. */
  private elbowSegmentFreeze = false;

  // Group navigation state
  private enteredGroupIds: Set<string> = new Set();

  /** Eraser: what the trail has passed over (shown faded, deleted on release). */
  private erasing: Set<string> = new Set();
  private erasingVersion = 0;
  private eraserTrail: Array<{ x: number; y: number; t: number }> = [];
  private lastEraserPoint: Point | null = null;
  /** Pointer speed (screen px/ms, smoothed), and since when it's been fast. */
  /** Lasso selection (Alt+drag on empty canvas): the loop drawn so far. */
  private lassoPath: Point[] = [];

  // Double-click tracking
  private lastClickTime = 0;
  private lastClickId: string | null = null;
  private lastClickPoint: Point = { x: 0, y: 0 };
  /** Max distance between the two clicks of a double-click, in screen pixels. */
  private static readonly DOUBLE_CLICK_SLOP_PX = 6;
  /** About the operating systems' default (Windows 500ms, macOS a little less). */
  private static readonly DOUBLE_CLICK_THRESHOLD = 500;
  /** Two taps of a finger land further apart than two clicks. */
  private static readonly DOUBLE_TAP_SLOP_PX = 30;
  /** How long a finger stays still to take hold of what's under it. */
  private static readonly HOLD_MS = 450;
  /** A click this close (screen px) to the last point ends a connector drawn point by point. */
  private static readonly POLYLINE_CLOSE_PX = 8;

  /** Track last waypoint click for double-click-to-remove (Excalidraw/draw.io style). */
  private lastWaypointClick: { arrowId: string; pointIndex: number; time: number } | null = null;

  // Right-click: a drag pans, a click (no movement) opens the context menu
  private rightButtonDown = false;
  private rightButtonTravel = 0;
  private contextMenuRequested = false;
  private static readonly CLICK_SLOP_PX = 4;

  /** CSS cursor for what's under the pointer (with the select tool). */
  private hoverCursor = 'default';

  constructor(callbacks: InteractionCallbacks, diagramId: string) {
    this.callbacks = callbacks;
    this.diagramId = diagramId;
  }

  setDiagramId(id: string): void {
    this.diagramId = id;
  }

  getMode(): InteractionMode {
    return this.mode;
  }

  getCreatingElement(): MavisElement | null {
    return this.creatingElement;
  }

  /** Alignment and spacing guides to draw for the current gesture. */
  getSmartGuides(): SnapGuide[] {
    return this.currentSmartGuides;
  }

  setSpacePressed(pressed: boolean): void {
    if (this.isSpacePressed === pressed) return;
    this.isSpacePressed = pressed;
    this.callbacks.onCursorChange?.();
  }

  /**
   * Handle key down for modes that consume keys (e.g. Delete to remove waypoint).
   * Returns true if the key was handled and should not be processed further.
   */
  handleKeyDown(event: KeyboardEvent): boolean {
    if (this.mode === 'moving-waypoint' && (event.key === 'Delete' || event.key === 'Backspace')) {
      const elements = this.callbacks.getElements();
      const arrow = elements.find((e) => e.id === this.movingWaypointArrowId) as LinearElement | undefined;
      if (arrow && arrow.points.length > 2 && this.movingWaypointIndex >= 0) {
        const newPoints = [...arrow.points];
        newPoints.splice(this.movingWaypointIndex, 1);
        this.callbacks.pushHistory();
        this.callbacks.updateElement(arrow.id, { points: newPoints } as Partial<LinearElement>);
        this.callbacks.invalidateStatic();
        this.movingWaypointIndex = -1;
        this.movingWaypointArrowId = '';
        this.waypointOriginalPoints = [];
        this.mode = 'idle';
        this.lastWaypointClick = null;
        event.preventDefault();
        return true;
      }
    }
    return false;
  }

  getEnteredGroupIds(): Set<string> {
    return this.enteredGroupIds;
  }

  /**
   * The shape whose connection dots show, as it is now: it may have moved
   * since the pointer was last over it (dragged, or by someone else). None
   * while shapes are being moved, resized or turned.
   */
  getAnchorTarget(): MavisElement | null {
    const target = this.connectTarget();
    // Not on what's selected, whose handles are there; nor beside add-next
    // arrows, which start connectors too: one thing on each side to grab
    if (!target || this.callbacks.getSelectedIds().has(target.id)) return null;
    return this.getQuickAddTarget() ? null : target;
  }

  /** The shape under or near the pointer that a connector can start from (or end on), as it is now. */
  private connectTarget(): MavisElement | null {
    const target = this.anchorTarget ?? this.tappedTarget();
    if (!target || this.callbacks.isReadOnly?.()) return null;
    if (this.mode === 'dragging' || this.mode === 'resizing' || this.mode === 'rotating') {
      return null;
    }
    const current = this.callbacks.getElements().find((e) => e.id === target.id);
    return current && !current.isDeleted ? current : null;
  }

  /** A finger points at nothing: it's the shape it selected that offers them. */
  private tappedTarget(): MavisElement | null {
    if (this.pointerType !== 'touch' || this.callbacks.getActiveTool() !== 'select') return null;
    const selected = this.callbacks.getSelectedIds();
    if (selected.size !== 1) return null;
    const only = this.callbacks.getElements().find((el) => selected.has(el.id));
    return only && isBindable(only) ? only : null;
  }

  /** Whether the connection dots sit on the outline itself: a connector is being drawn to them. */
  dotsOnOutline(): boolean {
    return this.mode !== 'idle' || this.callbacks.getActiveTool() !== 'select';
  }

  getHoveredAnchor(): AnchorPosition | null {
    return this.hoveredAnchor;
  }

  /** Where the pointer is on a table showing its connection dots: they're at the row and column there. */
  getAnchorNear(): Point | null {
    return this.anchorTarget && isTable(this.anchorTarget) ? this.anchorNear : null;
  }

  /**
   * The shape showing add-next arrows beside it (Miro, draw.io): the one
   * under or near the pointer, or selected on its own and near it, with the
   * select tool. None mid-gesture, while typing, or when the diagram can't
   * be edited.
   */
  getQuickAddTarget(): MavisElement | null {
    if (this.mode !== 'idle' || this.callbacks.getActiveTool() !== 'select') return null;
    if (this.callbacks.isReadOnly?.() || this.callbacks.isEditingText?.()) return null;
    const target = this.connectTarget();
    const selected = this.callbacks.getSelectedIds();
    if (target && selected.has(target.id) && selected.size > 1) return null;
    // (A selected table has its rows' and columns' controls there)
    if (target && selected.has(target.id) && isTable(target)) return null;
    const zoom = this.callbacks.getViewport().getViewport().zoom;
    return target && offersQuickAdd(target, zoom) ? target : null;
  }

  /** Where its add-next arrows are, off the connectors and shapes round it. */
  getQuickAddSpots(): readonly AnchorSpot[] {
    const target = this.getQuickAddTarget();
    if (!target) return NO_SPOTS;
    const { zoom } = this.callbacks.getViewport().getViewport();
    const elements = this.callbacks.getElements();
    const last = this.quickAddSpots;
    if (last?.target !== target || last.zoom !== zoom || last.elements !== elements) {
      const spots = getQuickAddPoints(target, zoom, elements);
      this.quickAddSpots = { target, zoom, elements, spots };
      return spots;
    }
    return last.spots;
  }

  getHoveredQuickAdd(): AnchorPosition | null {
    return this.hoveredQuickAdd;
  }

  getSnapTarget(): SnapTarget | null {
    // (Lit while hovering with a connector tool: gone once that's put away)
    const tool = this.callbacks.getActiveTool();
    if (this.mode === 'idle' && tool !== 'arrow' && tool !== 'line') return null;
    return this.snapTarget;
  }

  /**
   * What the selection shows during a gesture: nothing while something is
   * being drawn, no handles while it's moved, and its size or angle while
   * that's what's changing (Figma).
   */
  getSelectionLook(): { outline: boolean; handles: boolean; measure: string | null } {
    switch (this.mode) {
      case 'creating': {
        const drawn = this.creatingElement;
        const boxed = drawn && !('points' in drawn);
        const measure = boxed ? sizeLabel(drawn.width, drawn.height) : null;
        return { outline: !this.dragActive, handles: !this.dragActive, measure };
      }
      case 'creating-from-anchor':
        return { outline: !this.creatingElement, handles: !this.creatingElement, measure: null };
      case 'polyline':
      case 'drawing-freedraw':
        return { outline: false, handles: false, measure: null };
      case 'dragging':
        return { outline: true, handles: !this.dragActive, measure: null };
      case 'resizing': {
        const frame = this.getSelectionFrame(
          this.callbacks.getElements(),
          this.callbacks.getSelectedIds(),
        );
        const measure = frame && sizeLabel(frame.bounds.width, frame.bounds.height);
        return { outline: true, handles: true, measure };
      }
      case 'rotating': {
        const degrees = Math.round((this.turnedTo * 180) / Math.PI);
        return { outline: true, handles: true, measure: `${((degrees % 360) + 360) % 360}°` };
      }
      default:
        return { outline: true, handles: true, measure: null };
    }
  }

  /** What the eraser will delete on release; `version` changes whenever the set does. */
  getErasing(): { ids: ReadonlySet<string>; version: number } {
    return { ids: this.erasing, version: this.erasingVersion };
  }

  /** The lasso being drawn (canvas points), empty when none. */
  getLassoPath(): Point[] {
    return this.mode === 'lasso' ? this.lassoPath : [];
  }

  /** The eraser's recent path (canvas points), drawn as a fading trail. */
  getEraserTrail(): Point[] {
    if (this.mode !== 'erasing') return [];
    const now = performance.now();
    return this.eraserTrail.filter((p) => now - p.t < ERASER_TRAIL_MS);
  }

  /**
   * Leave the groups entered with a double-click or Ctrl/Cmd+click. Returns
   * the whole groups of what was selected (to select instead), or null if
   * no group was entered.
   */
  leaveGroups(): string[] | null {
    if (this.enteredGroupIds.size === 0) return null;
    this.enteredGroupIds.clear();
    const elements = this.callbacks.getElements();
    const byId = new Map(elements.map((e) => [e.id, e] as const));
    const whole = new Set<string>();
    for (const id of this.callbacks.getSelectedIds()) {
      const el = byId.get(id);
      if (!el) continue;
      for (const member of getGroupElementIds(el, elements, this.enteredGroupIds)) whole.add(member);
    }
    return Array.from(whole);
  }

  /** A pointer gesture is under way (something Escape could cancel). */
  isGestureActive(): boolean {
    return this.mode !== 'idle' && this.mode !== 'panning';
  }

  /** The current gesture benefits from auto-panning at the canvas edge. */
  wantsEdgeScroll(): boolean {
    switch (this.mode) {
      case 'dragging':
      case 'creating':
        return this.dragActive;
      case 'resizing':
      case 'sizing-track':
      case 'picking-cells':
      case 'selecting':
      case 'placing-text':
      case 'lasso':
      case 'creating-from-anchor':
      case 'rebinding-endpoint':
      case 'moving-waypoint':
      case 'dragging-elbow-segment':
        return true;
      default:
        return false;
    }
  }

  /** Last pointer position, canvas-relative screen pixels. */
  getLastScreenPoint(): Point {
    return this.lastScreenPoint;
  }

  /**
   * Modifier keys changed mid-gesture without the pointer moving (pressing
   * Shift to lock an axis, Ctrl to stop snapping): re-apply the gesture.
   */
  onModifiersChange(mods: PointerModifiers): void {
    this.setModifiers(mods);
    if (!this.isGestureActive()) return;
    this.onPointerMove(this.lastScreenPoint.x, this.lastScreenPoint.y);
  }

  private setModifiers(mods: PointerModifiers): void {
    this.mods = {
      shiftKey: mods.shiftKey,
      altKey: mods.altKey ?? false,
      ctrlKey: mods.ctrlKey ?? false,
      metaKey: mods.metaKey ?? false,
    };
  }

  /** Ctrl/Cmd held: place freely, without snapping (Miro, tldraw, Excalidraw). */
  private isSnapEnabled(): boolean {
    return !(this.mods.ctrlKey || this.mods.metaKey);
  }

  private snapThreshold(): number {
    return SNAP_DISTANCE_PX / Math.max(0.01, this.callbacks.getViewport().getViewport().zoom);
  }

  private gridSize(): number | null {
    const size = this.callbacks.getGridSnap?.() ?? null;
    return size && size > 0 ? size : null;
  }

  // ─── Mouse Events ─────────────────────────────────────────

  /** A press on something of an element's beside the canvas: a drag from there moves it. */
  grab(id: string, screenX: number, screenY: number, pointerType: string): void {
    const canvasPoint = this.pressAt(screenX, screenY, pointerType);
    this.resetClickTracking();
    this.selectionAtPress = [id];
    this.callbacks.select(id);
    this.mode = 'dragging';
    const elements = this.callbacks.getElements();
    this.captureElementPositions(elements, this.callbacks.getSelectedIds(), true);
    this.startCanvasPoint = canvasPoint;
    this.callbacks.pushHistory();
  }

  /** Whatever the last gesture left behind goes; where this one starts, on the canvas. */
  private pressAt(screenX: number, screenY: number, pointerType = 'mouse'): Point {
    this.pointerType = pointerType;
    this.dragActive = false;
    this.pendingDeselect = null;
    this.pendingSelectOnly = null;
    this.pressedOnFrame = false;
    this.pressedCell = null;
    this.duplicateIds = [];
    this.gestureOriginals = new Map();
    this.snapContext = null;
    this.currentSmartGuides = [];
    // Pressed: no longer just pointed at (until the pointer next moves, idle)
    this.callbacks.setHovered(null);
    const viewport = this.callbacks.getViewport();
    setHitTestZoom(viewport.getViewport().zoom);
    const canvasPoint = viewport.screenToCanvas(screenX, screenY);
    this.startCanvasPoint = canvasPoint;
    this.startScreenPoint = { x: screenX, y: screenY };
    this.lastScreenPoint = { x: screenX, y: screenY };
    return canvasPoint;
  }

  onPointerDown(screenX: number, screenY: number, event: PointerDownInfo): void {
    this.stopHolding();
    this.setModifiers(event);
    const canvasPoint = this.pressAt(screenX, screenY, event.pointerType);
    const viewport = this.callbacks.getViewport();

    if (this.mode === 'polyline') {
      if (event.button === 0 && !this.isSpacePressed) {
        this.polylineClick(screenX, screenY, canvasPoint);
        return;
      }
      // Panning or a right-click: the connector is done
      this.finishPolyline();
    }

    // Hit radius in canvas units: ~18 screen pixels so handles are easy to click at any zoom
    const zoom = Math.max(MIN_ZOOM, viewport.getViewport().zoom);
    const handleRadius = 18 / zoom;

    // Middle mouse button or space+click = pan
    if (event.button === 1 || this.isSpacePressed || this.callbacks.getActiveTool() === 'hand') {
      this.mode = 'panning';
      return;
    }

    // Any non-primary button breaks a double-click sequence
    if (event.button !== 0) this.resetClickTracking();

    // Right click = pan (Miro-style) or, without movement, context menu
    if (event.button === 2) {
      this.mode = 'panning';
      this.rightButtonDown = true;
      this.rightButtonTravel = 0;
      return;
    }

    const looks = this.callbacks.isReadOnly?.() || this.callbacks.getActiveTool() === 'select';
    if (event.pointerType === 'touch' && looks) {
      // A finger looks around (Miro): only what's selected goes with it, so
      // moving about a map doesn't move the map's shapes
      this.waiting = { event, onSelection: this.onSelection(canvasPoint, zoom, handleRadius) };
      this.mode = 'finger';
      this.holdTimer = setTimeout(() => this.onHold(), InteractionManager.HOLD_MS);
      return;
    }
    this.press(screenX, screenY, event, canvasPoint);
  }

  // ─── Fingers ───────────────────────────────────────────────

  /** Is a press here on what's selected, or on a handle or arrow of it? */
  private onSelection(point: Point, zoom: number, handleRadius: number): boolean {
    if (this.callbacks.isReadOnly?.()) return false;
    const selected = this.callbacks.getSelectedIds();
    if (selected.size === 0) return false;
    const elements = this.callbacks.getElements();
    const frame = this.getSelectionFrame(elements, selected);
    if (frame && hitTestTransformHandle(point, frame, zoom, true)) return true;
    const offering = this.getQuickAddTarget();
    if (offering && this.quickAddAt(point, offering)) return true;
    const dotted = this.getAnchorTarget();
    if (
      dotted &&
      hitTestAnchorPoint(point, dotted, this.anchorHitRadius(), this.anchorDotOffset())
    ) {
      return true;
    }
    const only = selected.size === 1 ? elements.find((el) => selected.has(el.id)) : undefined;
    if (only?.type === 'arrow' || only?.type === 'line') {
      if (hitTestEndpointHandle(point, only, handleRadius)) return true;
      const map = new Map(elements.map((el) => [el.id, el] as const));
      if (this.nearby(() => hitTestElement(point, only, map))) return true;
    }
    const hit = this.under(point, elements);
    if (hit) return selected.has(hit.id);
    return !!frame && this.frameContains(frame, point, zoom);
  }

  /** Which of a shape's add-next arrows this is on. */
  private quickAddAt(point: Point, offering: MavisElement): AnchorPosition | null {
    const { zoom } = this.callbacks.getViewport().getViewport();
    const finger = this.pointerType === 'touch';
    return hitTestQuickAdd(point, offering, zoom, this.getQuickAddSpots(), finger);
  }

  /** What a press is on, groups as one: for a finger right on nothing, what it's close to. */
  private under(point: Point, elements: MavisElement[]): MavisElement | null {
    const hit = hitTestElementsWithGroups(point, elements, this.enteredGroupIds);
    if (hit || this.pointerType !== 'touch') return hit;
    return this.nearby(() => hitTestElementsWithGroups(point, elements, this.enteredGroupIds));
  }

  /** Hit-tests as for a finger, which covers what it points at. */
  private nearby<T>(test: () => T): T {
    const { zoom } = this.callbacks.getViewport().getViewport();
    setHitTestZoom(zoom, true);
    const found = test();
    setHitTestZoom(zoom);
    return found;
  }

  /** The finger hasn't moved: it takes hold of what's there, or starts selecting an area. */
  private onHold(): void {
    this.holdTimer = null;
    this.held = true;
    this.resetClickTracking();
    this.pressWaiting();
    this.callbacks.onHeld?.();
  }

  /** What a finger that waited is on is pressed after all: it was a tap, or is held there. */
  private pressWaiting(): void {
    if (!this.waiting) return;
    const { event } = this.waiting;
    this.waiting = null;
    this.mode = 'idle';
    const { x, y } = this.startScreenPoint;
    this.press(x, y, event, this.startCanvasPoint);
  }

  private stopHolding(): void {
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = null;
    this.waiting = null;
    this.held = false;
  }

  /** One of two fingers was lifted: the other goes on moving the view. */
  panOn(screenX: number, screenY: number): void {
    this.lastScreenPoint = { x: screenX, y: screenY };
    this.mode = 'panning';
  }

  /** The press itself, with the tool that's on. */
  private press(
    screenX: number,
    screenY: number,
    event: PointerDownInfo,
    canvasPoint: Point,
  ): void {
    const zoom = Math.max(MIN_ZOOM, this.callbacks.getViewport().getViewport().zoom);
    const handleRadius = 18 / zoom;

    if (this.callbacks.isReadOnly?.()) {
      this.onReadOnlyPointerDown(screenX, screenY, canvasPoint, event.shiftKey);
      return;
    }

    const tool = this.callbacks.getActiveTool();
    const elements = this.callbacks.getElements();
    const selectedIds = this.callbacks.getSelectedIds();
    this.selectionAtPress = Array.from(selectedIds);

    if (tool === 'eraser') {
      this.mode = 'erasing';
      this.erasing = new Set();
      this.erasingVersion++;
      this.eraserTrail = [{ ...canvasPoint, t: performance.now() }];
      this.lastEraserPoint = canvasPoint;
      this.eraseAlong(canvasPoint, canvasPoint);
      return;
    }

    if (tool === 'select' || tool === 'arrow') {
      // Phase 4 & 5: Check endpoint/waypoint/midpoint handles on the selected
      // connector (among others it has none: pressing it drags them all)
      if (tool === 'select' && selectedIds.size === 1) {
        for (const el of elements) {
          if (!selectedIds.has(el.id) || el.isDeleted) continue;
          if (el.type !== 'arrow' && el.type !== 'line') continue;
          if (el.isLocked) continue;
          const linear = el as LinearElement;

          // Phase 4: Endpoint handle hit
          const endpointHit = hitTestEndpointHandle(canvasPoint, linear, handleRadius);
          if (endpointHit) {
            // (A short connector is all ends: a double-click is for its label)
            if (this.clickedAgain(linear.id, screenX, screenY)) {
              this.handleDoubleClick(linear, canvasPoint);
              return;
            }
            this.mode = 'rebinding-endpoint';
            this.rebindingEnd = endpointHit;
            this.rebindingArrowId = linear.id;
            this.rebindingOriginal = linear;
            this.startCanvasPoint = canvasPoint;
            return;
          }

          // Phase 5: Waypoint handle hit (intermediate points)
          const waypointHit = hitTestWaypoint(canvasPoint, linear, handleRadius);
          if (waypointHit >= 0) {
            const now = Date.now();
            const isDoubleClickRemove =
              this.lastWaypointClick != null &&
              this.lastWaypointClick.arrowId === linear.id &&
              this.lastWaypointClick.pointIndex === waypointHit &&
              now - this.lastWaypointClick.time < InteractionManager.DOUBLE_CLICK_THRESHOLD;

            if (isDoubleClickRemove && linear.points.length > 2) {
              const newPoints = [...linear.points];
              newPoints.splice(waypointHit, 1);
              this.lastWaypointClick = null;
              this.callbacks.pushHistory();
              this.callbacks.updateElement(linear.id, { points: newPoints } as Partial<LinearElement>);
              this.callbacks.invalidateStatic();
              return;
            }

            this.lastWaypointClick = { arrowId: linear.id, pointIndex: waypointHit, time: now };
            this.mode = 'moving-waypoint';
            this.movingWaypointIndex = waypointHit;
            this.movingWaypointArrowId = linear.id;
            this.waypointOriginalPoints = linear.points.map((p) => [...p] as [number, number]);
            this.startCanvasPoint = canvasPoint;
            this.callbacks.pushHistory();
            return;
          }

          // Its label: slides along it (a double-click edits it)
          if (
            this.startLabelSlide(linear, canvasPoint, elements, { x: screenX, y: screenY })
          ) {
            return;
          }

          // Phase 5: Midpoint + handle — drag it to add a bend; double-click
          // there (where the label sits) edits the connector's label
          if (linear.routingMode !== 'elbow') {
            const midpointHit = hitTestMidpointHandle(canvasPoint, linear, handleRadius);
            if (midpointHit >= 0) {
              if (this.clickedAgain(linear.id, screenX, screenY)) {
                this.handleDoubleClick(linear, canvasPoint);
                return;
              }
              this.mode = 'pending-waypoint';
              this.pendingWaypointSegment = midpointHit;
              this.movingWaypointArrowId = linear.id;
              this.startCanvasPoint = canvasPoint;
              return;
            }
          }

          // Elbow segment drag hit test
          if (linear.routingMode === 'elbow') {
            const elementsMap = new Map<string, MavisElement>();
            for (const e of elements) elementsMap.set(e.id, e);

            const segmentHit = hitTestElbowSegment(canvasPoint, linear, elementsMap);
            if (segmentHit) {
              // A double-click on it edits its label, as on a straight connector
              if (this.clickedAgain(linear.id, screenX, screenY)) {
                this.resetClickTracking();
                this.editLabelOf(linear, elements);
                return;
              }
              this.startElbowSegmentDrag(linear, segmentHit, elementsMap, canvasPoint);
              return;
            }
          }
        }
      }

      // An add-next arrow beyond a dot: a click adds the next shape that way,
      // a drag draws a connector out of that side (as from its dot)
      const offering = tool === 'select' ? this.getQuickAddTarget() : null;
      const quickHit = offering && this.quickAddAt(canvasPoint, offering);
      const quickAnchor =
        offering && quickHit
          ? getAnchorPoints(offering).find((a) => a.position === quickHit)
          : undefined;
      if (offering && quickHit && quickAnchor) {
        this.mode = 'creating-from-anchor';
        this.anchorSourceElement = offering;
        this.startDraft(atDot(offering, quickAnchor));
        this.quickAddPressed = quickHit;
        this.startCanvasPoint = { x: quickAnchor.x, y: quickAnchor.y };
        this.creatingSeed = Math.floor(Math.random() * 2 ** 31);
        this.creatingId = '';
        this.callbacks.pushHistory();
        return;
      }

      // Phase 3: Check anchor point hit for edge-initiated connections
      const dotsOn = tool === 'select' ? this.getAnchorTarget() : null;
      if (dotsOn) {
        const anchorHit = hitTestAnchorPoint(canvasPoint, dotsOn, this.anchorHitRadius(), this.anchorDotOffset());
        if (anchorHit) {
          const sourceElement = dotsOn;
          const anchors = getAnchorPoints(sourceElement, canvasPoint);
          const anchor = anchors.find((a) => a.position === anchorHit);
          if (anchor) {
            this.mode = 'creating-from-anchor';
            this.anchorSourceElement = sourceElement;
            this.startDraft(atDot(sourceElement, anchor));
            this.startCanvasPoint = { x: anchor.x, y: anchor.y };
            this.creatingSeed = Math.floor(Math.random() * 2 ** 31);
            this.creatingId = '';
            this.callbacks.pushHistory();
            return;
          }
        }
      }

      if (tool === 'arrow') {
        // Standard arrow creation
        this.startCreating(canvasPoint, tool);
        return;
      }

      // Rotation and resize handles of the selection frame (exactly where they're drawn)
      const frame = this.getSelectionFrame(elements, selectedIds);
      if (frame && !elements.some((e) => selectedIds.has(e.id) && e.isLocked)) {
        const hit = hitTestTransformHandle(canvasPoint, frame, zoom, this.pointerType !== 'mouse');
        if (hit?.kind === 'rotate') {
          this.mode = 'rotating';
          const b = frame.bounds;
          this.rotationCentre = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
          this.rotationBase = frame.angle;
          this.turnedTo = frame.angle;
          // What's in a table's cells turns with it
          this.captureElementPositions(elements, selectedIds, true);
          this.callbacks.pushHistory();
          return;
        }
        if (hit?.kind === 'resize') {
          this.mode = 'resizing';
          this.resizeHandle = hit.handle;
          this.resizeLabelFonts = null;
          this.resizeStartBounds = frame.bounds;
          this.resizeAngle = frame.angle;
          this.captureElementPositions(elements, selectedIds);
          this.snapContext = frame.angle ? null : this.buildSnapContext(selectedIds);
          this.callbacks.pushHistory();
          return;
        }
      }

      // Check element hit (with group awareness)
      // Ctrl/Cmd+click reaches into groups (Figma): the shape itself, not its group
      // (Cmd on a Mac, where Ctrl+click is the context menu)
      const deep = IS_APPLE ? !!event.metaKey : !!event.ctrlKey;
      const hitElement = deep
        ? hitTestElements(canvasPoint, elements)
        : this.under(canvasPoint, elements);
      if (hitElement && deep) {
        for (const g of hitElement.groupIds) this.enteredGroupIds.add(g);
      }
      if (hitElement) {
        this.lastWaypointClick = null;
        // Check for double-click
        // (A Ctrl/Cmd+click picks inside a group: never half of a double-click)
        const isDoubleClick = this.clickedAgain(hitElement.id, screenX, screenY) && !deep;

        if (!deep && this.pressTable(hitElement, canvasPoint, zoom, isDoubleClick)) return;
        if (isDoubleClick) {
          this.handleDoubleClick(hitElement, canvasPoint);
          return;
        }

        // Get all group members if applicable
        const groupIds = getGroupElementIds(hitElement, elements, this.enteredGroupIds);
        const alreadySelected = selectedIds.has(hitElement.id);

        if (event.shiftKey) {
          if (alreadySelected) {
            // Shift-click toggles: deselect on release, unless this becomes a drag
            this.pendingDeselect = groupIds;
          } else {
            for (const gid of groupIds) this.callbacks.addToSelection(gid);
          }
        } else if (!alreadySelected) {
          // If clicking a group member that's not selected, select the whole group
          if (groupIds.length > 1) {
            this.callbacks.selectMultiple(groupIds);
          } else {
            this.callbacks.select(hitElement.id);
          }
        } else if (selectedIds.size > groupIds.length) {
          // Pressing one shape of a bigger selection keeps the selection for a
          // drag; a plain click selects just that shape (Figma, tldraw, Excalidraw)
          this.pendingSelectOnly = groupIds;
        }

        // A connector on its own: its label slides along it, and one joined
        // at both ends bends where it's pressed instead of coming away
        if (!event.shiftKey && !event.altKey && this.startConnectorGesture(hitElement, canvasPoint, elements)) {
          return;
        }

        // Start drag (it begins moving once the pointer passes the threshold)
        this.mode = 'dragging';
        this.captureElementPositions(elements, this.callbacks.getSelectedIds(), true);
        this.callbacks.pushHistory();
        return;
      }

      this.lastWaypointClick = null;
      // Check for double-click on empty area
      if (this.clickedAgain(null, screenX, screenY)) {
        if (this.enteredGroupIds.size > 0) {
          // Leave the groups entered with a double-click
          this.enteredGroupIds.clear();
        } else {
          // Text where you double-click (Excalidraw, tldraw)
          this.resetClickTracking();
          this.createTextAt(canvasPoint);
          return;
        }
      }

      // Empty space inside the selection frame grabs the whole selection
      // (Excalidraw, tldraw, Figma); a click there without dragging deselects
      if (frame && !event.shiftKey && this.frameContains(frame, canvasPoint, zoom)) {
        this.pressedOnFrame = true;
        this.mode = 'dragging';
        this.captureElementPositions(elements, selectedIds, true);
        this.callbacks.pushHistory();
        return;
      }

      // Start selection box (Alt: a freeform lasso)
      this.marqueeBase = event.shiftKey ? new Set(selectedIds) : new Set();
      this.lastMarqueeKey = '';
      if (!event.shiftKey) {
        this.callbacks.clearSelection();
      }
      if (event.altKey) {
        this.mode = 'lasso';
        this.lassoPath = [canvasPoint];
        return;
      }
      this.mode = 'selecting';
      this.callbacks.startSelectionBox(canvasPoint);
    } else if (tool === 'text') {
      // Text tool: on text, edit it; on a shape or connector, edit its label
      // (Excalidraw); elsewhere, new text
      const hitElement = hitTestElements(canvasPoint, elements);
      if (hitElement && hitElement.type === 'text') {
        this.callbacks.select(hitElement.id);
        this.callbacks.startTextEditing(hitElement, false);
      } else if (hitElement && this.editLabelOf(hitElement, elements, canvasPoint)) {
        // editing its label
      } else {
        this.mode = 'placing-text';
        this.creationOrigin = canvasPoint;
        return;
      }
      if (!this.callbacks.isToolLocked()) {
        this.callbacks.resetToSelect();
      }
    } else if (tool === 'freedraw') {
      this.mode = 'drawing-freedraw';
      // Stable seed/id so the sketchy preview doesn't shimmer while drawing
      this.creatingSeed = Math.floor(Math.random() * 2 ** 31);
      this.creatingId = '';
      this.freedrawPoints = [[canvasPoint.x, canvasPoint.y]];
      this.freedrawMinX = canvasPoint.x;
      this.freedrawMinY = canvasPoint.y;
      this.freedrawMaxX = canvasPoint.x;
      this.freedrawMaxY = canvasPoint.y;
      this.callbacks.pushHistory();
    } else if (SHAPE_TOOLS.has(tool)) {
      this.startCreating(canvasPoint, tool);
    }
  }

  onPointerMove(screenX: number, screenY: number, modifiers?: PointerModifiers): void {
    if (modifiers) this.setModifiers(modifiers);
    const viewport = this.callbacks.getViewport();
    setHitTestZoom(viewport.getViewport().zoom);
    const canvasPoint = viewport.screenToCanvas(screenX, screenY);
    const deltaScreenX = screenX - this.lastScreenPoint.x;
    const deltaScreenY = screenY - this.lastScreenPoint.y;

    if (this.waiting) {
      const now = { x: screenX, y: screenY };
      if (!exceedsDragThreshold(this.startScreenPoint, now, this.pointerType)) return;
      const { onSelection } = this.waiting;
      if (onSelection) {
        // (A tap and then a drag, however soon, is no double tap)
        this.resetClickTracking();
        this.pressWaiting();
      } else {
        this.mode = 'panning';
      }
      this.stopHolding();
    }

    switch (this.mode) {
      case 'idle': {
        const elements = this.callbacks.getElements();
        const tool = this.callbacks.getActiveTool();

        // Hover detection
        const hit = hitTestElements(canvasPoint, elements);
        this.callbacks.setHovered(hit?.id ?? null);
        this.hoverCursor = this.computeHoverCursor(canvasPoint, elements, hit);

        // Phase 3: Detect nearby shapes for anchor point display
        // Over one of a shape's add-next arrows: it keeps showing them
        const offering = tool === 'select' ? this.getQuickAddTarget() : null;
        this.hoveredQuickAdd = offering && this.quickAddAt(canvasPoint, offering);
        if (this.hoveredQuickAdd) {
          this.hoveredAnchor = null;
          this.hoverCursor = 'pointer';
        } else if (tool === 'select') {
          const selectedIds = this.callbacks.getSelectedIds();
          // Several selected: their handles are there. One on its own shows
          // its arrows like any other, so the next step can follow at once
          const skip =
            selectedIds.size > 1 || this.openTable() ? selectedIds : new Set<string>();
          // Anywhere over a shape (or its label) shows its dots and arrows
          // (Miro), not only near its edge; else the shape whose edge is near
          const over =
            hit?.type === 'text' && (hit as TextElement).containerId
              ? elements.find((e) => e.id === (hit as TextElement).containerId)
              : hit;
          const overShape = over && !skip.has(over.id) && isBindable(over) ? over : null;
          const { x, y } = canvasPoint;
          this.anchorNear = canvasPoint;
          this.anchorTarget =
            overShape ?? findNearbyShapeForAnchors(x, y, elements, skip, this.anchorProximity());
          this.hoveredAnchor =
            this.anchorTarget &&
            hitTestAnchorPoint(
              canvasPoint,
              this.anchorTarget,
              this.anchorHitRadius(),
              this.anchorDotOffset(),
            );
        } else if (tool === 'arrow' || tool === 'line') {
          // Where a connector pressed here would start
          this.showEndTarget(this.endTarget(canvasPoint, new Set()), canvasPoint, new Set());
        } else {
          this.anchorTarget = null;
          this.hoveredAnchor = null;
        }
        break;
      }

      case 'panning': {
        if (this.rightButtonDown) {
          this.rightButtonTravel += Math.hypot(deltaScreenX, deltaScreenY);
          // Don't pan for tiny jitters of a right-click
          if (this.rightButtonTravel < InteractionManager.CLICK_SLOP_PX) break;
        }
        viewport.pan(deltaScreenX, deltaScreenY);
        this.callbacks.invalidateStatic();
        break;
      }

      case 'polyline': {
        this.movePolylineEnd(canvasPoint);
        break;
      }

      case 'creating': {
        if (!this.dragActive) {
          if (!exceedsDragThreshold(this.startScreenPoint, { x: screenX, y: screenY }, this.pointerType)) {
            break;
          }
          this.dragActive = true;
        }
        this.updateCreatingElement(canvasPoint);
        if (this.creatingElement && 'points' in this.creatingElement) {
          this.showDraft(this.creatingElement as LinearElement);
        } else {
          this.lookForFlow(this.creatingElement);
        }
        break;
      }

      case 'dragging': {
        if (!this.dragActive) {
          if (!exceedsDragThreshold(this.startScreenPoint, { x: screenX, y: screenY }, this.pointerType)) {
            break;
          }
          this.beginDrag();
        }
        // Everything being moved was deleted by someone else meanwhile: the
        // drag ends (its guides with it) instead of moving nothing
        if (this.dragStartPositions.size > 0) {
          const live = new Set(this.callbacks.getElements().map((e) => e.id));
          if (!Array.from(this.dragStartPositions.keys()).some((id) => live.has(id))) {
            this.abandonGesture();
            this.callbacks.notify?.('Someone else deleted what you were moving');
            break;
          }
        }
        this.applyDrag(canvasPoint);
        break;
      }

      case 'sizing-track': {
        if (!this.dragActive) {
          const now = { x: screenX, y: screenY };
          if (!exceedsDragThreshold(this.startScreenPoint, now, this.pointerType)) break;
          this.dragActive = true;
          this.callbacks.pushHistory();
        }
        this.sizeTrack(canvasPoint);
        break;
      }

      case 'picking-cells': {
        const table = this.openTable();
        if (!table || !this.pickingFrom) break;
        const at = fromCorner(table, canvasPoint);
        const to = cellAt(table, at.x, at.y);
        if (!to) break;
        const { row, column } = this.pickingFrom;
        if (to.row !== row || to.column !== column) this.pressedCell = null;
        this.callbacks.pickCells?.(table, this.pickingFrom, to);
        break;
      }

      case 'resizing': {
        this.performResize(canvasPoint);
        this.callbacks.invalidateStatic();
        break;
      }

      case 'rotating': {
        this.performRotation(canvasPoint);
        this.callbacks.invalidateStatic();
        break;
      }

      case 'selecting': {
        this.callbacks.updateSelectionBox(canvasPoint);
        this.updateMarqueeSelection(canvasPoint);
        break;
      }

      case 'placing-text': {
        if (!this.dragActive) {
          const now = { x: screenX, y: screenY };
          if (!exceedsDragThreshold(this.startScreenPoint, now, this.pointerType)) break;
          this.dragActive = true;
          this.callbacks.startSelectionBox(this.creationOrigin);
        }
        this.callbacks.updateSelectionBox(canvasPoint);
        break;
      }

      case 'lasso': {
        const last = this.lassoPath[this.lassoPath.length - 1];
        const zoom = Math.max(MIN_ZOOM, viewport.getViewport().zoom);
        // A point every couple of screen pixels is plenty
        if (!last || Math.hypot(canvasPoint.x - last.x, canvasPoint.y - last.y) * zoom >= 2) {
          // Grows in place (copying it every point made long lassos quadratic)
          this.lassoPath.push(canvasPoint);
          this.updateLassoSelection();
        }
        break;
      }

      case 'erasing': {
        this.eraseAlong(this.lastEraserPoint ?? canvasPoint, canvasPoint);
        this.lastEraserPoint = canvasPoint;
        const now = performance.now();
        this.eraserTrail.push({ ...canvasPoint, t: now });
        // Only the last moments are drawn
        while (this.eraserTrail.length > 2 && now - this.eraserTrail[0].t > ERASER_TRAIL_MS) {
          this.eraserTrail.shift();
        }
        break;
      }

      case 'drawing-freedraw': {
        this.freedrawPoints.push([canvasPoint.x, canvasPoint.y]);
        // Update running bounds incrementally (O(1) per frame)
        if (canvasPoint.x < this.freedrawMinX) this.freedrawMinX = canvasPoint.x;
        if (canvasPoint.y < this.freedrawMinY) this.freedrawMinY = canvasPoint.y;
        if (canvasPoint.x > this.freedrawMaxX) this.freedrawMaxX = canvasPoint.x;
        if (canvasPoint.y > this.freedrawMaxY) this.freedrawMaxY = canvasPoint.y;
        // Update creating element preview
        if (this.freedrawPoints.length >= 2) {
          const minX = this.freedrawMinX;
          const minY = this.freedrawMinY;
          const maxX = this.freedrawMaxX;
          const maxY = this.freedrawMaxY;
          const relativePoints: [number, number][] = this.freedrawPoints.map((p) => [
            p[0] - minX,
            p[1] - minY,
          ]);
          const draft = this.callbacks.createElement('freedraw', this.diagramId, minX, minY, maxX - minX, maxY - minY);
          if (!this.creatingId) this.creatingId = draft.id;
          this.creatingElement = {
            ...draft,
            id: this.creatingId,
            seed: this.creatingSeed,
            points: relativePoints,
          } as MavisElement;
        }
        break;
      }

      case 'creating-from-anchor': {
        // A wobble while clicking a connection dot isn't a connector
        if (
          !this.creatingElement &&
          !exceedsDragThreshold(this.startScreenPoint, { x: screenX, y: screenY }, this.pointerType)
        ) {
          break;
        }
        let width = canvasPoint.x - this.startCanvasPoint.x;
        let height = canvasPoint.y - this.startCanvasPoint.y;
        if (this.mods.shiftKey) {
          const snapped = snapVectorAngle({ x: width, y: height });
          width = snapped.x;
          height = snapped.y;
        }

        this.creatingElement = this.callbacks.createElement(
          'arrow',
          this.diagramId,
          this.startCanvasPoint.x,
          this.startCanvasPoint.y,
          Math.abs(width),
          Math.abs(height),
        );

        if (this.creatingElement) {
          if (!this.creatingId) {
            this.creatingId = this.creatingElement.id;
          }
          (this.creatingElement as { id: string }).id = this.creatingId;
          (this.creatingElement as { seed: number }).seed = this.creatingSeed;
        }

        this.showDraft({
          ...(this.creatingElement as LinearElement),
          points: [
            [0, 0],
            [width, height],
          ],
        });
        break;
      }

      case 'rebinding-endpoint': {
        if (!this.dragActive) {
          // A click on an end leaves it where it is
          const from = this.startScreenPoint;
          if (!exceedsDragThreshold(from, { x: screenX, y: screenY }, this.pointerType)) break;
          this.dragActive = true;
          this.callbacks.pushHistory();
        }
        const elements = this.callbacks.getElements();
        const arrow = elements.find((e) => e.id === this.rebindingArrowId) as LinearElement | undefined;
        if (!arrow) break;

        this.dragEnd(arrow, canvasPoint, elements);

        this.callbacks.invalidateStatic();
        break;
      }

      case 'sliding-label': {
        if (!this.dragActive) {
          if (!exceedsDragThreshold(this.startScreenPoint, { x: screenX, y: screenY }, this.pointerType)) {
            break;
          }
          this.dragActive = true;
          this.callbacks.pushHistory();
        }
        const elements = this.callbacks.getElements();
        const map = new Map(elements.map((e) => [e.id, e] as const));
        const arrow = map.get(this.slidingLabelArrowId) as LinearElement | undefined;
        if (!arrow) break;
        const { x, y } = this.slidingLabelGrab;
        const at = { x: canvasPoint.x + x, y: canvasPoint.y + y };
        const { zoom } = this.callbacks.getViewport().getViewport();
        this.callbacks.updateElementSilent(arrow.id, labelDraggedTo(arrow, at, zoom, map));
        this.callbacks.invalidateStatic();
        break;
      }

      case 'pending-waypoint': {
        const moved = Math.hypot(screenX - this.startScreenPoint.x, screenY - this.startScreenPoint.y);
        if (moved < InteractionManager.DOUBLE_CLICK_SLOP_PX) break;
        const elements = this.callbacks.getElements();
        const arrow = elements.find((e) => e.id === this.movingWaypointArrowId) as LinearElement | undefined;
        if (!arrow) break;
        // Bending it is a change of its own to undo (a click adds nothing)
        this.callbacks.pushHistory();
        const newPoints = arrow.points.map((p) => [...p] as [number, number]);
        newPoints.splice(this.pendingWaypointSegment + 1, 0, [
          canvasPoint.x - arrow.x,
          canvasPoint.y - arrow.y,
        ]);
        // A straight connector's first bend makes it a curve through the bend
        // (Excalidraw); Straight in the style panel puts the corner back
        const curves = arrow.points.length === 2 && (arrow.routingMode ?? 'straight') === 'straight';
        this.callbacks.updateElementSilent(arrow.id, {
          points: newPoints,
          ...(curves ? { routingMode: 'curved' } : {}),
        } as Partial<LinearElement>);
        this.mode = 'moving-waypoint';
        this.movingWaypointIndex = this.pendingWaypointSegment + 1;
        this.waypointOriginalPoints = arrow.points.map((p) => [...p] as [number, number]);
        this.pendingWaypointSegment = -1;
        this.callbacks.invalidateStatic();
        break;
      }

      case 'moving-waypoint': {
        const elements = this.callbacks.getElements();
        const arrow = elements.find((e) => e.id === this.movingWaypointArrowId) as LinearElement | undefined;
        if (!arrow) break;

        const at = this.snapConnectorPoint(
          canvasPoint,
          this.originalArrow(arrow, this.waypointOriginalPoints),
          this.movingWaypointIndex,
        );
        const newPoints = arrow.points.map((p) => [...p] as [number, number]);
        newPoints[this.movingWaypointIndex] = [at.x - arrow.x, at.y - arrow.y];

        this.callbacks.updateElementSilent(arrow.id, { points: newPoints } as Partial<LinearElement>);
        this.callbacks.invalidateStatic();
        break;
      }

      case 'dragging-elbow-segment': {
        if (!this.dragActive) {
          if (!exceedsDragThreshold(this.startScreenPoint, { x: screenX, y: screenY }, this.pointerType)) {
            break;
          }
          this.dragActive = true;
          this.callbacks.pushHistory();
          if (this.elbowSegmentFreeze) {
            this.callbacks.updateElementSilent(this.elbowSegmentArrowId, {
              points: this.elbowSegmentOriginalPoints,
              elbowManualRoute: true,
            } as Partial<LinearElement>);
          }
        }
        const elements = this.callbacks.getElements();
        const arrow = elements.find((e) => e.id === this.elbowSegmentArrowId) as LinearElement | undefined;
        if (!arrow) break;

        let delta: number;
        if (this.elbowSegmentOrientation === 'horizontal') {
          delta = canvasPoint.y - this.startCanvasPoint.y;
        } else {
          delta = canvasPoint.x - this.startCanvasPoint.x;
        }

        const newPoints = applyElbowSegmentDrag(
          this.elbowSegmentOriginalPoints,
          this.elbowSegmentIndex,
          delta,
        );

        this.callbacks.updateElementSilent(arrow.id, { points: newPoints } as Partial<LinearElement>);
        this.callbacks.invalidateStatic();
        break;
      }
    }

    this.lastScreenPoint = { x: screenX, y: screenY };
  }

  onPointerUp(screenX: number, screenY: number): void {
    // A press that moved was a drag, not the first half of a double-click
    if (
      Math.hypot(screenX - this.startScreenPoint.x, screenY - this.startScreenPoint.y) >
      InteractionManager.DOUBLE_CLICK_SLOP_PX
    ) {
      this.resetClickTracking();
    }

    // A finger that neither moved nor stayed: a tap
    this.pressWaiting();
    if (this.held) {
      // Held, and let go where it was: the menu of what's there
      const now = { x: screenX, y: screenY };
      this.contextMenuRequested = !exceedsDragThreshold(
        this.startScreenPoint,
        now,
        this.pointerType,
      );
    }
    this.stopHolding();

    // Drawing point by point: each click adds a point, the release nothing
    if (this.mode === 'polyline') {
      this.dragActive = false;
      return;
    }

    switch (this.mode) {
      case 'lasso': {
        this.updateLassoSelection();
        this.lassoPath = [];
        this.mode = 'idle';
        return;
      }

      case 'erasing': {
        const ids = Array.from(this.erasing);
        this.clearEraser();
        this.mode = 'idle';
        if (ids.length > 0) this.callbacks.eraseElements?.(ids);
        this.callbacks.invalidateStatic();
        return;
      }

      case 'creating': {
        const tool = this.callbacks.getActiveTool();
        if (this.creatingElement) {
          // A connector's ends attach to the shapes they're over (or just outside)
          if ((tool === 'arrow' || tool === 'line') && 'points' in this.creatingElement) {
            const linear = this.draft ?? (this.creatingElement as LinearElement);
            this.addConnector(linear);
            this.offerShapeIfLoose(linear);
          } else if (this.creatingElement.width > 2 || this.creatingElement.height > 2) {
            const { id } = this.creatingElement;
            this.callbacks.addElement(this.creatingElement);
            if (this.stepTarget) this.callbacks.insertStep?.(id, this.stepTarget.id);
            this.finishCreation(this.creatingElement);
          }
        } else if (!this.dragActive && (tool === 'arrow' || tool === 'line')) {
          // A click with the arrow or line tool draws it point by point
          this.startPolyline(tool);
          return;
        } else if (!this.dragActive && BOX_TOOLS.has(tool)) {
          // A click places a shape of the default size, centred on the pointer
          const box = placedBox(
            this.callbacks.newShapeSize?.(tool) ?? tool,
            this.creationOrigin,
          );
          const grid = this.isSnapEnabled() ? this.gridSize() : null;
          if (grid) {
            box.x = snapToGrid(box.x, grid);
            box.y = snapToGrid(box.y, grid);
          }
          const placed = this.callbacks.createElement(tool, this.diagramId, box.x, box.y, box.width, box.height);
          this.callbacks.addElement(placed);
          this.settle([placed.id]);
          if (this.isSnapEnabled()) this.callbacks.insertStep?.(placed.id);
          const now = this.callbacks.getElements().find((el) => el.id === placed.id);
          this.finishCreation(now ?? placed);
        }
        this.creatingElement = null;
        this.snapContext = null;
        this.currentSmartGuides = [];
        this.clearDrop();
        this.callbacks.invalidateStatic();
        break;
      }

      case 'dragging': {
        if (!this.dragActive) {
          // A click, not a drag
          if (this.pendingDeselect) {
            const drop = new Set(this.pendingDeselect);
            this.callbacks.selectMultiple(
              Array.from(this.callbacks.getSelectedIds()).filter((id) => !drop.has(id)),
            );
          } else if (this.pendingSelectOnly) {
            this.callbacks.selectMultiple(this.pendingSelectOnly);
          } else if (this.pressedOnFrame) {
            this.callbacks.clearSelection();
          } else if (this.pressedCell) {
            const table = this.openTable();
            if (table) this.callbacks.pickCells?.(table, this.pressedCell, this.pressedCell);
          } else {
            this.callbacks.clickedSelected?.();
          }
        }
        this.pressedCell = null;
        if (this.dragActive) {
          this.settle(this.dropUnits.flatMap((unit) => unit.map((el) => el.id)));
          const [only] = this.callbacks.getSelectedIds();
          if (this.stepTarget) this.callbacks.insertStep?.(only, this.stepTarget.id);
        }
        this.endTransformGesture();
        break;
      }

      case 'sizing-track': {
        this.sizing = null;
        this.mode = 'idle';
        this.callbacks.invalidateStatic();
        break;
      }

      case 'picking-cells': {
        const table = this.openTable();
        const cell = this.pressedCell;
        this.pressedCell = null;
        this.pickingFrom = null;
        this.mode = 'idle';
        const text = table && cell && cellText(table, cell);
        if (text) this.callbacks.startTextEditing(text, false);
        return;
      }

      case 'resizing': {
        this.resizeHandle = null;
        this.resizeStartBounds = null;
        this.resizeAngle = 0;
        this.resizeLabelFonts = null;
        this.settle(this.gestureOriginals.keys());
        this.endTransformGesture();
        break;
      }

      case 'rotating': {
        this.endTransformGesture();
        break;
      }

      case 'selecting': {
        this.updateMarqueeSelection(
          this.callbacks.getViewport().screenToCanvas(this.lastScreenPoint.x, this.lastScreenPoint.y),
        );
        this.callbacks.endSelectionBox();
        break;
      }

      case 'placing-text': {
        const from = this.creationOrigin;
        const viewport = this.callbacks.getViewport();
        const to = viewport.screenToCanvas(this.lastScreenPoint.x, this.lastScreenPoint.y);
        this.callbacks.endSelectionBox();
        // Too narrow to write in: a click whose hand shook
        const wide = Math.abs(to.x - from.x) >= MIN_TEXT_BOX_PX / viewport.getViewport().zoom;
        if (this.dragActive && wide) {
          this.createTextAt(
            { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y) },
            Math.abs(to.x - from.x),
          );
        } else {
          this.createTextAt(from);
        }
        if (!this.callbacks.isToolLocked()) this.callbacks.resetToSelect();
        break;
      }

      case 'drawing-freedraw': {
        if (this.creatingElement && this.freedrawPoints.length >= 2) {
          // Simplify freedraw points using Ramer-Douglas-Peucker
          const zoom = this.callbacks.getViewport().getViewport().zoom;
          const tolerance = Math.max(1, 2 / zoom);

          const minX = this.freedrawMinX;
          const minY = this.freedrawMinY;
          const relativePoints: [number, number][] = this.freedrawPoints.map((p) => [
            p[0] - minX,
            p[1] - minY,
          ]);

          const simplifiedPoints = simplifyTuplePoints(relativePoints, tolerance);

          const finalElement = {
            ...this.creatingElement,
            points: simplifiedPoints,
          } as MavisElement;

          this.callbacks.addElement(finalElement);
          this.callbacks.select(finalElement.id);
          if (!this.callbacks.isToolLocked()) {
            this.callbacks.resetToSelect();
          }
        }
        this.creatingElement = null;
        this.freedrawPoints = [];
        this.callbacks.invalidateStatic();
        break;
      }

      case 'creating-from-anchor': {
        if (this.creatingElement) {
          // It starts at the dot it was dragged out of, and stays there
          const linear = this.draft ?? (this.creatingElement as LinearElement);
          this.addConnector(linear);
          this.offerShapeIfLoose(linear);
        } else if (this.anchorSourceElement && this.quickAddPressed) {
          // A click on an add-next arrow: the next shape that way, joined to this one
          const way = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] }[
            this.quickAddPressed
          ] as [-1 | 0 | 1, -1 | 0 | 1];
          this.callbacks.addConnectedShape?.(this.anchorSourceElement.id, { x: way[0], y: way[1] });
        } else if (this.anchorSourceElement) {
          // A click on a connection dot, not a drag: the person meant the shape
          const source = this.anchorSourceElement;
          const groupIds = getGroupElementIds(source, this.callbacks.getElements(), this.enteredGroupIds);
          if (this.mods.shiftKey) {
            for (const id of groupIds) this.callbacks.addToSelection(id);
          } else if (groupIds.length > 1) {
            this.callbacks.selectMultiple(groupIds);
          } else {
            this.callbacks.select(source.id);
          }
          // ...so a second click there edits its label, like anywhere else on it
          this.lastClickTime = Date.now();
          this.lastClickId = source.id;
          this.lastClickPoint = { x: screenX, y: screenY };
        }
        this.creatingElement = null;
        this.anchorSourceElement = null;
        this.quickAddPressed = null;
        this.clearDraft();
        this.anchorTarget = null;
        this.hoveredAnchor = null;
        this.hoveredQuickAdd = null;
        this.callbacks.invalidateStatic();
        break;
      }

      case 'rebinding-endpoint': {
        const elements = this.callbacks.getElements();
        const arrow = elements.find((e) => e.id === this.rebindingArrowId) as LinearElement | undefined;
        const original = this.rebindingOriginal;
        if (this.dragActive && arrow && original && this.rebindingEnd) {
          const target = this.draftEnd;
          // Off the shape it was on (which forgets it), onto the new one
          this.callbacks.updateElementSilent(arrow.id, {
            startBinding: original.startBinding,
            endBinding: original.endBinding,
          } as Partial<LinearElement>);
          this.callbacks.unbindArrow(arrow.id, this.rebindingEnd);
          if (target) this.bind(arrow.id, this.rebindingEnd, target);
        }
        this.rebindingEnd = null;
        this.rebindingArrowId = '';
        this.rebindingOriginal = null;
        this.clearDraft();
        this.anchorTarget = null;
        this.hoveredAnchor = null;
        this.hoveredQuickAdd = null;
        this.callbacks.invalidateStatic();
        break;
      }

      case 'moving-waypoint': {
        this.movingWaypointIndex = -1;
        this.movingWaypointArrowId = '';
        this.waypointOriginalPoints = [];
        this.callbacks.invalidateStatic();
        break;
      }

      case 'dragging-elbow-segment': {
        this.elbowSegmentArrowId = '';
        this.elbowSegmentIndex = -1;
        this.elbowSegmentOriginalPoints = [];
        this.callbacks.invalidateStatic();
        break;
      }

      case 'pending-waypoint':
        this.pendingWaypointSegment = -1;
        this.movingWaypointArrowId = '';
        break;

      case 'sliding-label':
        this.slidingLabelArrowId = '';
        this.slidingLabelFrom = {};
        this.callbacks.invalidateStatic();
        break;

      case 'panning':
        if (this.rightButtonDown && this.rightButtonTravel < InteractionManager.CLICK_SLOP_PX) {
          this.contextMenuRequested = true;
        }
        break;
    }

    this.rightButtonDown = false;
    this.dragActive = false;
    this.mode = 'idle';
  }

  /** Read-only pointer handling: select, box-select and drill into portals. */
  private onReadOnlyPointerDown(screenX: number, screenY: number, canvasPoint: Point, shiftKey: boolean): void {
    const elements = this.callbacks.getElements();
    this.selectionAtPress = Array.from(this.callbacks.getSelectedIds());
    const hit = this.under(canvasPoint, elements);
    if (!hit) {
      this.marqueeBase = shiftKey ? new Set(this.callbacks.getSelectedIds()) : new Set();
      this.lastMarqueeKey = '';
      if (!shiftKey) this.callbacks.clearSelection();
      this.mode = 'selecting';
      this.callbacks.startSelectionBox(canvasPoint);
      this.resetClickTracking();
      return;
    }
    const isDoubleClick = this.clickedAgain(hit.id, screenX, screenY);
    if (isDoubleClick && hit.type === 'portal') {
      this.callbacks.onPortalDrillDown?.(hit);
      return;
    }
    const groupIds = getGroupElementIds(hit, elements, this.enteredGroupIds);
    if (shiftKey) groupIds.forEach((id) => this.callbacks.addToSelection(id));
    else this.callbacks.selectMultiple(groupIds);
    this.mode = 'idle';
  }

  /** Forget the previous click so the next one can't complete a double-click. */
  resetClickTracking(): void {
    this.lastClickTime = 0;
    this.lastClickId = null;
  }

  /** True once after a right-click that should open the context menu. */
  consumeContextMenuRequest(): boolean {
    const requested = this.contextMenuRequested;
    this.contextMenuRequested = false;
    return requested;
  }

  /** The connector as the gesture found it (its points before this drag). */
  private originalArrow(arrow: LinearElement, points: [number, number][]): LinearElement {
    return points.length > 0 ? { ...arrow, points } : arrow;
  }

  private clearEraser(): void {
    this.erasing = new Set();
    this.erasingVersion++;
    this.eraserTrail = [];
    this.lastEraserPoint = null;
  }

  /**
   * Mark what the eraser passes over between two points (Alt held: unmark).
   * A label counts as its shape, a grouped shape takes its group, and a
   * shape takes its label; locked shapes are left alone.
   */
  private eraseAlong(from: Point, to: Point): void {
    const zoom = Math.max(MIN_ZOOM, this.callbacks.getViewport().getViewport().zoom);
    const radius = ERASER_RADIUS_PX / zoom;
    const step = ERASER_STEP_PX / zoom;
    const elements = this.callbacks.getElements();
    const map = new Map(elements.map((el) => [el.id, el] as const));
    // Only what's near the segment is tested at each step
    const minX = Math.min(from.x, to.x) - radius;
    const maxX = Math.max(from.x, to.x) + radius;
    const minY = Math.min(from.y, to.y) - radius;
    const maxY = Math.max(from.y, to.y) + radius;
    const near = elements.filter((el) => {
      if (el.isDeleted || el.isLocked) return false;
      const b = getVisualBounds(el);
      return b.x <= maxX && b.x + b.width >= minX && b.y <= maxY && b.y + b.height >= minY;
    });
    if (near.length === 0) return;
    const restoring = this.mods.altKey;
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / step));
    let changed = false;
    for (let i = 0; i <= steps; i++) {
      const p = {
        x: from.x + ((to.x - from.x) * i) / steps,
        y: from.y + ((to.y - from.y) * i) / steps,
      };
      for (const el of near) {
        if (!hitTestEraser(p, el, map, radius)) continue;
        let target = el;
        if (el.type === 'text' && el.containerId) {
          const container = map.get(el.containerId);
          if (container && !container.isDeleted) target = container;
        }
        if (target.isLocked) continue;
        for (const id of getGroupElementIds(target, elements, this.enteredGroupIds)) {
          const member = map.get(id);
          if (!member || member.isLocked) continue;
          // (A table goes with what's in its cells)
          const gone = isTable(member) ? withContents(map, [id]) : [id];
          const ids = withBoundText(gone, map);
          for (const eraseId of ids) {
            if (restoring ? this.erasing.delete(eraseId) : !this.erasing.has(eraseId)) {
              if (!restoring) this.erasing.add(eraseId);
              changed = true;
            }
          }
        }
      }
    }
    if (changed) {
      this.erasingVersion++;
      this.callbacks.invalidateStatic();
    }
  }

  /**
   * Abort the current gesture and put everything back as it was before it
   * started (Escape, or a second finger turning it into a pinch). The open
   * undo step ends up empty, so nothing is left to undo.
   */
  /**
   * Stop the gesture where it is, without putting anything back (what it
   * worked on is gone): no guides, no snapping, back to idle.
   */
  private abandonGesture(): void {
    this.mode = 'idle';
    this.dragActive = false;
    this.currentSmartGuides = [];
    this.snapContext = null;
    this.gestureOriginals = new Map();
    this.dragStartPositions.clear();
    this.callbacks.invalidateStatic();
  }

  cancelGesture(): void {
    this.stopHolding();
    // Escape ends a connector drawn point by point, keeping what's drawn (Excalidraw)
    if (this.finishPolyline()) return;
    const mode = this.mode;
    if (
      (mode === 'dragging' || mode === 'resizing' || mode === 'rotating') &&
      this.gestureOriginals.size > 0
    ) {
      this.callbacks.updateElementsSilent(
        Array.from(this.gestureOriginals.values()).map((el) => ({ id: el.id, changes: el })),
      );
    }
    if (this.duplicateIds.length > 0) {
      this.callbacks.discardElements?.(this.duplicateIds);
      this.callbacks.selectMultiple(this.selectionAtPress);
      this.duplicateIds = [];
    }
    const restorePoints = (id: string, points: [number, number][]) => {
      if (id && points.length > 0) {
        this.callbacks.updateElementSilent(id, { points } as Partial<LinearElement>);
      }
    };
    if (mode === 'rebinding-endpoint' && this.rebindingOriginal) {
      const { id, points, startBinding, endBinding, routingMode, autoRoute } =
        this.rebindingOriginal;
      const back = {
        points,
        startBinding,
        endBinding,
        ...(autoRoute && { routingMode, autoRoute }),
      };
      this.callbacks.updateElementSilent(id, back as Partial<LinearElement>);
      this.rebindingOriginal = null;
    }
    if (mode === 'sizing-track' && this.sizing && this.dragActive) {
      const { id, rows, columns } = this.sizing.table;
      this.callbacks.updateElementSilent(id, { rows, columns } as Partial<MavisElement>);
    }
    this.sizing = null;
    this.pickingFrom = null;
    if (mode === 'moving-waypoint') restorePoints(this.movingWaypointArrowId, this.waypointOriginalPoints);
    if (mode === 'resizing' && this.resizeLabelFonts) {
      // Labels scaled with the shapes go back to their size of type
      this.callbacks.updateElementsSilent(
        Array.from(this.resizeLabelFonts, ([id, fontSize]) => ({
          id,
          changes: { fontSize } as Partial<MavisElement>,
        })),
      );
      this.resizeLabelFonts = null;
    }
    if (mode === 'dragging-elbow-segment') {
      restorePoints(this.elbowSegmentArrowId, this.elbowSegmentOriginalPoints);
    }
    if (mode === 'sliding-label' && this.slidingLabelArrowId && this.dragActive) {
      this.callbacks.updateElementSilent(this.slidingLabelArrowId, this.slidingLabelFrom);
      this.slidingLabelArrowId = '';
    }
    if (mode === 'selecting' || mode === 'lasso') {
      this.callbacks.selectMultiple(this.selectionAtPress);
    }
    this.lassoPath = [];
    if (mode === 'erasing') {
      // Nothing was deleted yet: the faded shapes just come back
      this.clearEraser();
      this.callbacks.invalidateStatic();
    }

    this.mode = 'idle';
    this.dragActive = false;
    this.resizeHandle = null;
    this.resizeStartBounds = null;
    this.resizeAngle = 0;
    this.creatingElement = null;
    this.anchorSourceElement = null;
    this.quickAddPressed = null;
    this.clearDraft();
    this.freedrawPoints = [];
    this.currentSmartGuides = [];
    this.snapContext = null;
    this.rightButtonDown = false;
    this.clearDrop();
    this.dragStartPositions.clear();
    this.dragStartSizes.clear();
    this.dragStartPoints.clear();
    this.gestureOriginals = new Map();
    this.pendingDeselect = null;
    this.pendingSelectOnly = null;
    this.pressedOnFrame = false;
    this.pressedCell = null;
    this.callbacks.endSelectionBox();
    this.callbacks.invalidateStatic();
  }

  /** Topmost element under a screen point (used by the context menu). */
  hitTestAt(screenX: number, screenY: number): MavisElement | null {
    const canvasPoint = this.callbacks.getViewport().screenToCanvas(screenX, screenY);
    return this.under(canvasPoint, this.callbacks.getElements());
  }

  /** Group-aware set of ids a click on `element` would select. */
  getSelectionFor(element: MavisElement): string[] {
    return getGroupElementIds(element, this.callbacks.getElements(), this.enteredGroupIds);
  }

  /**
   * The pointer to show now, or '' for the tool's own. What it was as the
   * press began stays through a move or a resize, wherever the drag goes.
   */
  getCursor(): string {
    switch (this.mode) {
      case 'panning':
      case 'rotating':
        return 'grabbing';
      case 'idle':
        if (this.isSpacePressed) return 'grab';
        break;
      case 'selecting':
      case 'lasso':
      case 'creating-from-anchor':
        return '';
    }
    return this.callbacks.getActiveTool() === 'select' ? this.hoverCursor : '';
  }

  onWheel(screenX: number, screenY: number, intent: WheelIntent): void {
    const viewport = this.callbacks.getViewport();
    if (intent.kind === 'zoom') {
      viewport.zoomAt(screenX, screenY, intent.factor);
    } else if (intent.kind === 'pan') {
      viewport.pan(intent.dx, intent.dy);
    } else {
      return;
    }
    this.callbacks.invalidateStatic();
  }

  onDoubleClick(screenX: number, screenY: number): void {
    // Ends a connector drawn point by point (and isn't a double-click on
    // the canvas: that would start text)
    if (this.finishPolyline()) return;
    if (performance.now() - this.polylineFinishedAt < InteractionManager.DOUBLE_CLICK_THRESHOLD) {
      return;
    }
    const viewport = this.callbacks.getViewport();
    const canvasPoint = viewport.screenToCanvas(screenX, screenY);
    const elements = this.callbacks.getElements();
    const hitElement = hitTestElements(canvasPoint, elements);

    if (hitElement) {
      this.handleDoubleClick(hitElement, canvasPoint);
    }
  }

  // ─── Double-click handling ────────────────────────────────

  private handleDoubleClick(element: MavisElement, canvasPoint: Point): void {
    // A locked shape's words and bends stay as they are (a portal still opens)
    if (element.isLocked && element.type !== 'portal') return;
    // Phase 5: Double-click on waypoint to remove it
    if ((element.type === 'arrow' || element.type === 'line') && element.points.length > 2) {
      const linear = element as LinearElement;
      const waypointIdx = hitTestWaypoint(canvasPoint, linear);
      if (waypointIdx >= 0) {
        const newPoints = [...linear.points];
        newPoints.splice(waypointIdx, 1);
        this.callbacks.pushHistory();
        this.callbacks.updateElement(linear.id, { points: newPoints } as Partial<LinearElement>);
        this.callbacks.invalidateStatic();
        return;
      }
    }

    // Double-click on a connector: add or edit its label ("REST", "publishes"...).
    // Routing mode and route reset live in the context menu / style panel.
    if (element.type === 'arrow' || element.type === 'line') {
      this.callbacks.startTextEditing(element, false);
      return;
    }

    // Double-click on portal: drill down into nested diagram
    if (element.type === 'portal' && this.callbacks.onPortalDrillDown) {
      this.callbacks.onPortalDrillDown(element);
      return;
    }

    // Double-click on text element: start editing (a label keeps its shape
    // or connector selected, not itself)
    if (element.type === 'text') {
      this.callbacks.select((element as TextElement).containerId ?? element.id);
      this.callbacks.startTextEditing(element, false);
      return;
    }

    // Double-click on a shape: create bound text or enter group
    if (element.groupIds.length > 0) {
      // Check if we should enter the group
      const outermostGroup = element.groupIds[0];
      if (!this.enteredGroupIds.has(outermostGroup)) {
        this.enteredGroupIds.add(outermostGroup);
        this.callbacks.select(element.id);
        return;
      }
    }

    // For shapes without groups (or already entered groups), edit the label
    this.editLabelOf(element, this.callbacks.getElements(), canvasPoint);
  }

  /**
   * New text, ready to type into: its first line level with the point it was
   * clicked at, as wide as its words; or in the width drawn for it, where
   * its words wrap.
   */
  private createTextAt(at: Point, width?: number): void {
    const newText = this.callbacks.createElement(
      'text',
      this.diagramId,
      at.x,
      at.y,
      width ?? 200,
      30,
    ) as TextElement;
    const line = newText.fontSize * newText.lineHeight;
    if (width) {
      // (Its box grows downwards from where it was drawn)
      Object.assign(newText, { autoResize: false, height: line, verticalAlign: 'top' });
    } else {
      newText.y -= line / 2;
    }
    this.callbacks.addElement(newText);
    this.callbacks.select(newText.id);
    this.callbacks.startTextEditing(newText, true);
  }

  /**
   * Edit a shape's or connector's label (creating it if it has none). The
   * shape stays selected, so Delete or the arrow keys act on it, not on its
   * label. False if the element doesn't take a label.
   */
  private editLabelOf(element: MavisElement, elements: MavisElement[], at?: Point): boolean {
    if (element.isLocked) return false;
    if (isTable(element)) {
      const on = at && fromCorner(element, at);
      const cell = on && cellAt(element, on.x, on.y);
      const text = cell && cellText(element, cell);
      if (!text) return false;
      this.callbacks.select(element.id);
      this.callbacks.startTextEditing(text, false);
      return true;
    }
    if (element.type === 'arrow' || element.type === 'line') {
      this.callbacks.select(element.id);
      this.callbacks.startTextEditing(element, false);
      return true;
    }
    if (isFrame(element)) {
      this.callbacks.select(element.id);
      this.callbacks.startTextEditing(element, false);
      return true;
    }
    if (!LABELLED_TYPES.has(element.type)) return false;
    this.callbacks.select(element.id);
    for (const bound of element.boundElements) {
      if (bound.type !== 'text') continue;
      const textEl = elements.find((e) => e.id === bound.id);
      if (textEl && !textEl.isDeleted) {
        this.callbacks.startTextEditing(textEl, false);
        return true;
      }
    }
    this.callbacks.startTextEditing(element, true);
    return true;
  }

  // ─── Tables ────────────────────────────────────────────────

  /** The one table selected, when it can be changed. */
  private openTable(): TableElement | null {
    const selected = this.callbacks.getSelectedIds();
    if (selected.size !== 1 || this.callbacks.isReadOnly?.()) return null;
    const [id] = Array.from(selected);
    const table = this.callbacks.getElements().find((e) => e.id === id);
    return isTable(table) && !table.isLocked ? table : null;
  }

  /** The line between two rows or columns of it under a point. */
  private dividerUnder(table: TableElement, point: Point, zoom: number) {
    const reach = DIVIDER_PX / Math.max(MIN_ZOOM, zoom);
    const at = fromCorner(table, point);
    return dividerAt(table, at.x, at.y, reach);
  }

  /**
   * A press on the selected table: on a line between rows or columns, to
   * size them (twice: to fit their words); in a cell, once cells are being
   * picked, to pick from there. False when it's for the table as a whole.
   */
  private pressTable(
    hit: MavisElement,
    point: Point,
    zoom: number,
    isDoubleClick: boolean,
  ): boolean {
    const table = this.openTable();
    if (!table || hit.id !== table.id) return false;
    const divider = this.dividerUnder(table, point, zoom);
    if (divider) {
      this.sizing = { table, ...divider };
      if (isDoubleClick) {
        this.resetClickTracking();
        this.callbacks.fitTrack?.(table, divider.axis, divider.id);
        return true;
      }
      this.mode = 'sizing-track';
      return true;
    }
    if (isDoubleClick) return false;
    const at = fromCorner(table, point);
    const cell = cellAt(table, at.x, at.y);
    const picked = this.callbacks.pickedCell?.(table);
    if (!cell || (!picked && this.mods.shiftKey)) return false;
    if (!picked) {
      // The first click picks the table, the next a cell in it (unless it's dragged)
      this.pressedCell = cell;
      return false;
    }
    this.mode = 'picking-cells';
    // Pressed again, the one picked is written in
    this.pressedCell =
      !this.mods.shiftKey && picked.row === cell.row && picked.column === cell.column ? cell : null;
    this.pickingFrom = this.mods.shiftKey ? picked : cell;
    this.callbacks.pickCells?.(table, this.pickingFrom, cell);
    return true;
  }

  /** Make the pressed row or column as large as the pointer says. */
  private sizeTrack(point: Point): void {
    const { table, axis, id } = this.sizing!;
    const now = this.openTable();
    const field = axis === 'row' ? 'rows' : 'columns';
    if (!now?.[field][id]) return;
    const track = tableLayout(table)[field].find((t) => t.id === id)!;
    const along = axis === 'row' ? 'y' : 'x';
    const grabbed = fromCorner(table, this.startCanvasPoint)[along];
    const size = Math.round(track.size + fromCorner(table, point)[along] - grabbed);
    this.callbacks.updateElementSilent(table.id, resizeTracks(now, axis, [id], size));
    this.callbacks.invalidateStatic();
  }

  // ─── Creating ──────────────────────────────────────────────

  private startCreating(canvasPoint: Point, tool: Tool): void {
    this.mode = 'creating';
    this.creatingSeed = Math.floor(Math.random() * 2 ** 31);
    this.creatingId = '';
    this.creatingElement = null;
    const linear = tool === 'arrow' || tool === 'line';
    // Shapes snap to other shapes; connectors leave that to binding
    this.snapContext = linear ? null : this.buildSnapContext(new Set());
    this.creationOrigin = this.snapCreationPoint(canvasPoint, !linear);
    // A connector pressed on a shape starts from it
    if (linear) this.startDraft(this.endTarget(this.creationOrigin, new Set()));
    this.callbacks.pushHistory();
  }

  /** Snap a corner of a shape being drawn to other shapes and, if on, the grid. */
  private snapCreationPoint(point: Point, toObjects: boolean): Point {
    if (!this.isSnapEnabled()) return point;
    const result = { ...point };
    let snappedX = false;
    let snappedY = false;
    if (toObjects && this.snapContext) {
      const hit = snapValues(this.snapContext, [point.x], [point.y], this.snapThreshold());
      if (hit.x) {
        result.x += hit.x.offset;
        snappedX = true;
      }
      if (hit.y) {
        result.y += hit.y.offset;
        snappedY = true;
      }
    }
    const grid = this.gridSize();
    if (grid) {
      if (!snappedX) result.x = snapToGrid(result.x, grid);
      if (!snappedY) result.y = snapToGrid(result.y, grid);
    }
    return result;
  }

  private updateCreatingElement(canvasPoint: Point): void {
    const tool = this.callbacks.getActiveTool();
    const origin = this.creationOrigin;

    if (tool === 'arrow' || tool === 'line') {
      const end = this.snapCreationPoint(canvasPoint, false);
      let width = end.x - origin.x;
      let height = end.y - origin.y;
      // Shift: 15° steps (horizontal, vertical, 45°…)
      if (this.mods.shiftKey) {
        const snapped = snapVectorAngle({ x: width, y: height });
        width = snapped.x;
        height = snapped.y;
      }

      this.creatingElement = this.callbacks.createElement(
        tool,
        this.diagramId,
        origin.x,
        origin.y,
        Math.abs(width),
        Math.abs(height),
      );

      if (this.creatingElement && 'points' in this.creatingElement) {
        (this.creatingElement as LinearElement).points = [
          [0, 0],
          [width, height],
        ];
      }
    } else {
      const corner = this.snapCreationPoint(canvasPoint, true);
      const box = creationBox(origin, corner, {
        keepAspect: this.mods.shiftKey,
        fromCenter: this.mods.altKey,
      });
      this.creatingElement = this.callbacks.createElement(
        tool,
        this.diagramId,
        box.x,
        box.y,
        Math.max(1, box.width),
        Math.max(1, box.height),
      );
      this.currentSmartGuides =
        this.snapContext && this.isSnapEnabled() ? alignmentGuides(this.snapContext, box) : [];
    }

    // Stabilize seed and id across frames so rough.js doesn't shimmer
    if (this.creatingElement) {
      if (!this.creatingId) {
        this.creatingId = this.creatingElement.id;
      }
      (this.creatingElement as { id: string }).id = this.creatingId;
      (this.creatingElement as { seed: number }).seed = this.creatingSeed;
    }
  }

  /** Select a newly created element, hand portals their child diagram, leave the tool. */
  /** Attach a connector's end to a shape (at a fixed point when it's pinned to one). */
  private bind(arrowId: string, endpoint: 'start' | 'end', target: EndTarget): void {
    const { element, gap, anchor, fixed, track } = target;
    if (track) {
      this.callbacks.bindArrow(arrowId, endpoint, element.id, gap, anchor, fixed, track);
    } else if (!anchor) this.callbacks.bindArrow(arrowId, endpoint, element.id, gap);
    else if (!fixed) this.callbacks.bindArrow(arrowId, endpoint, element.id, gap, anchor);
    else this.callbacks.bindArrow(arrowId, endpoint, element.id, gap, anchor, fixed);
  }

  /** Add a new connector (`draft`: as the pointer drew it), attached as it was shown. */
  private addConnector(draft: LinearElement, keepTool = false): void {
    const { start, end } = this.draftTargets(draft);
    const settled = settledConnector(draft, start, end, this.callbacks.getElements());
    this.clearDraft();
    this.callbacks.addElement({ ...settled, startBinding: null, endBinding: null });
    this.anchorTarget = null;
    this.hoveredAnchor = null;
    this.hoveredQuickAdd = null;
    if (end) this.bind(draft.id, 'end', asSettled(end, settled.endBinding));
    if (start) this.bind(draft.id, 'start', asSettled(start, settled.startBinding));
    this.finishCreation(settled, keepTool);
  }

  /**
   * A connector that leaves a shape and ends over nothing, dragged far
   * enough to mean it: offer a shape for its loose end.
   */
  private offerShapeIfLoose(linear: LinearElement): void {
    const current = this.callbacks.getElements().find((e) => e.id === linear.id) as
      | LinearElement
      | undefined;
    if (!current || !current.startBinding || current.endBinding) return;
    const first = current.points[0];
    const last = current.points[current.points.length - 1];
    const zoom = this.callbacks.getViewport().getViewport().zoom;
    if (Math.hypot(last[0] - first[0], last[1] - first[1]) * zoom < 40) return;
    this.callbacks.offerShapeAtEnd?.(current.id, { x: current.x + last[0], y: current.y + last[1] });
  }

  /** Start a connector drawn point by point at the press (a click, not a drag). */
  private startPolyline(tool: 'arrow' | 'line'): void {
    const origin = this.creationOrigin;
    const draft = this.callbacks.createElement(tool, this.diagramId, origin.x, origin.y, 0, 0);
    this.creatingElement = {
      ...draft,
      seed: this.creatingSeed,
      points: [
        [0, 0],
        [0, 0],
      ],
    } as MavisElement;
    this.draft = this.creatingElement as LinearElement;
    this.mode = 'polyline';
    this.dragActive = false;
    this.rightButtonDown = false;
    this.snapContext = null;
  }

  /** Where the point under the pointer goes (Shift: in 15° steps from the last point). */
  private polylinePoint(canvasPoint: Point): [number, number] {
    const linear = this.draft ?? (this.creatingElement as LinearElement);
    let x = canvasPoint.x - linear.x;
    let y = canvasPoint.y - linear.y;
    if (this.mods.shiftKey) {
      const [px, py] = linear.points[linear.points.length - 2];
      const snapped = snapVectorAngle({ x: x - px, y: y - py });
      x = px + snapped.x;
      y = py + snapped.y;
    }
    return [x, y];
  }

  /** The connector's last point follows the pointer; the shape it would attach to lights up. */
  private movePolylineEnd(canvasPoint: Point): void {
    if (!this.draft) return;
    const points = this.draft.points.slice();
    points[points.length - 1] = this.polylinePoint(canvasPoint);
    this.showDraft({ ...this.draft, points });
  }

  /** A click while drawing point by point: a new point, or (on the last one) the end. */
  private polylineClick(screenX: number, screenY: number, canvasPoint: Point): void {
    const linear = this.draft;
    if (!linear) return;
    const [fx, fy] = linear.points[linear.points.length - 2];
    const last = this.callbacks.getViewport().canvasToScreen(linear.x + fx, linear.y + fy);
    if (Math.hypot(screenX - last.x, screenY - last.y) <= InteractionManager.POLYLINE_CLOSE_PX) {
      this.finishPolyline();
      return;
    }
    const at = this.polylinePoint(canvasPoint);
    const points = linear.points.slice(0, -1);
    points.push(at, [at[0], at[1]]);
    this.showDraft({ ...linear, points });
  }

  /**
   * End a connector drawn point by point (double-click, a click on its last
   * point, Enter or Escape): it keeps the points clicked so far, and attaches
   * its ends. False when none is being drawn. `toolChanged`: ended because
   * another tool was picked, which stays picked.
   */
  finishPolyline(options: { toolChanged?: boolean } = {}): boolean {
    if (this.mode !== 'polyline') return false;
    const linear = this.draft;
    this.mode = 'idle';
    this.creatingElement = null;
    this.anchorTarget = null;
    this.hoveredAnchor = null;
    this.hoveredQuickAdd = null;
    this.polylineFinishedAt = performance.now();
    if (!linear) return true;
    // Without the point that was following the pointer
    const points = linear.points.slice(0, -1);
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const width = Math.max(...xs) - Math.min(...xs);
    const height = Math.max(...ys) - Math.min(...ys);
    if (points.length >= 2 && (width > 2 || height > 2)) {
      this.addConnector({ ...linear, points, width, height }, options.toolChanged);
    }
    this.clearDraft();
    this.callbacks.invalidateStatic();
    return true;
  }

  private finishCreation(element: MavisElement, keepTool = false): void {
    (this.callbacks.selectMade ?? this.callbacks.select)(element.id);
    if (element.type === 'portal' && this.callbacks.onPortalCreated) {
      this.callbacks.onPortalCreated(element);
    }
    const locked = this.callbacks.isToolLocked();
    // A note is for writing on: straight into its words (Miro, FigJam)
    // …and a frame is for naming
    if (!locked && ['note', 'frame'].includes(this.callbacks.getActiveTool())) {
      this.callbacks.startTextEditing(element, true);
    }
    if (!keepTool && !locked) {
      this.callbacks.resetToSelect();
    }
    // …and a table for filling in, from its first cell
    if (!locked && isTable(element)) {
      const first = cellAt(element, 0, 0);
      const text = first && cellText(element, first);
      if (text) this.callbacks.startTextEditing(text, false);
    }
  }

  /** A press on an element (null: on nothing) soon after another there: a double-click. */
  private clickedAgain(id: string | null, x: number, y: number): boolean {
    const now = Date.now();
    const slop =
      this.pointerType === 'touch'
        ? InteractionManager.DOUBLE_TAP_SLOP_PX
        : InteractionManager.DOUBLE_CLICK_SLOP_PX;
    const again =
      now - this.lastClickTime < InteractionManager.DOUBLE_CLICK_THRESHOLD &&
      this.lastClickId === id &&
      Math.hypot(x - this.lastClickPoint.x, y - this.lastClickPoint.y) <= slop;
    this.lastClickTime = now;
    this.lastClickId = id;
    this.lastClickPoint = { x, y };
    return again;
  }

  // ─── Connectors pressed on their own ─────────────────────────

  /**
   * A press on a connector's label as drawn starts moving it: along the
   * connector, or off it (Lucidchart, draw.io). A second press there soon
   * after is a double-click: it edits the label.
   */
  private startLabelSlide(
    linear: LinearElement,
    canvasPoint: Point,
    elements: MavisElement[],
    /** Where on screen, to tell a double-click (none: the caller already did). */
    click?: Point,
  ): boolean {
    if (linear.isLocked) return false;
    const map = new Map(elements.map((e) => [e.id, e] as const));
    const label = (linear.boundElements ?? [])
      .map((b) => map.get(b.id))
      .find(
        (el): el is TextElement =>
          !!el && el.type === 'text' && !el.isDeleted && (el as TextElement).containerId === linear.id,
      );
    if (!label || !label.text) return false;
    const at = connectorLabelPoint(linear, map);
    const pad = 4 / Math.max(MIN_ZOOM, this.callbacks.getViewport().getViewport().zoom);
    if (
      Math.abs(canvasPoint.x - at.x) > label.width / 2 + pad ||
      Math.abs(canvasPoint.y - at.y) > label.height / 2 + pad
    ) {
      return false;
    }
    if (click && this.clickedAgain(linear.id, click.x, click.y)) {
      this.resetClickTracking();
      this.editLabelOf(linear, elements);
      return true;
    }
    this.mode = 'sliding-label';
    this.slidingLabelArrowId = linear.id;
    const { labelPosition, labelOffset } = linear;
    this.slidingLabelFrom = { labelPosition, labelOffset };
    this.slidingLabelGrab = { x: at.x - canvasPoint.x, y: at.y - canvasPoint.y };
    this.startCanvasPoint = canvasPoint;
    return true;
  }

  /**
   * A connector pressed on its own (just it selected): its label slides; a
   * connector joined at both ends bends where it's pressed, or for an elbow
   * one the leg pressed moves, rather than being torn off its shapes
   * (Lucidchart, Miro, draw.io). False: an ordinary drag.
   */
  private startConnectorGesture(
    hit: MavisElement,
    canvasPoint: Point,
    elements: MavisElement[],
  ): boolean {
    if ((hit.type !== 'arrow' && hit.type !== 'line') || hit.isLocked) return false;
    const selected = this.callbacks.getSelectedIds();
    if (selected.size !== 1 || !selected.has(hit.id)) return false;
    const linear = hit as LinearElement;
    if (this.startLabelSlide(linear, canvasPoint, elements)) return true;
    if (!linear.startBinding || !linear.endBinding || linear.points.length < 2) return false;
    const map = new Map(elements.map((e) => [e.id, e] as const));
    if (linear.routingMode === 'elbow') {
      const segment = hitTestElbowSegment(canvasPoint, linear, map);
      if (segment) this.startElbowSegmentDrag(linear, segment, map, canvasPoint);
      // Its first and last legs leave and reach the shapes: nothing to move
      else this.mode = 'idle';
      return true;
    }
    // Bent at the nearest segment, where it was pressed
    let nearest = 0;
    let best = Infinity;
    for (let i = 0; i < linear.points.length - 1; i++) {
      const a = { x: linear.x + linear.points[i][0], y: linear.y + linear.points[i][1] };
      const b = { x: linear.x + linear.points[i + 1][0], y: linear.y + linear.points[i + 1][1] };
      const d = distanceToSegment(canvasPoint, a, b);
      if (d < best) {
        best = d;
        nearest = i;
      }
    }
    this.mode = 'pending-waypoint';
    this.pendingWaypointSegment = nearest;
    this.movingWaypointArrowId = linear.id;
    this.startCanvasPoint = canvasPoint;
    return true;
  }

  /** Start moving one inner leg of an elbow connector (pressed on it). */
  private startElbowSegmentDrag(
    linear: LinearElement,
    segmentHit: NonNullable<ReturnType<typeof hitTestElbowSegment>>,
    elementsMap: Map<string, MavisElement>,
    canvasPoint: Point,
  ): void {
    // The route as drawn; an auto-routed one is only frozen into these
    // points (with its undo step) once the drag really starts, so a click on
    // it changes nothing
    const manual = !!linear.elbowManualRoute && linear.points.length > 2;
    this.mode = 'dragging-elbow-segment';
    this.elbowSegmentArrowId = linear.id;
    this.elbowSegmentIndex = segmentHit.segmentIndex;
    this.elbowSegmentOrientation = segmentHit.orientation;
    this.elbowSegmentOriginalPoints = (
      manual ? linear.points : computeElbowPoints(linear, elementsMap)
    ).map((p) => [...p] as [number, number]);
    this.elbowSegmentFreeze = !manual;
    this.startCanvasPoint = canvasPoint;
  }

  // ─── Moving ────────────────────────────────────────────────

  /** The press became a drag: Alt duplicates first, then the snap targets are fixed. */
  private beginDrag(): void {
    this.dragActive = true;
    this.pendingDeselect = null;
    this.pendingSelectOnly = null;

    if (this.mods.altKey && this.callbacks.duplicateElements && this.dragStartPositions.size > 0) {
      // Alt-drag leaves the originals in place and drags copies (Excalidraw, tldraw, Miro, Figma)
      const copies = this.callbacks.duplicateElements(Array.from(this.dragStartPositions.keys()));
      if (copies.length > 0) {
        this.duplicateIds = copies.map((c) => c.id);
        const copyIds = new Set(this.duplicateIds);
        const topLevel = withoutContents(
          copies.filter(
            (c) => !(c.type === 'text' && c.containerId && copyIds.has(c.containerId)),
          ),
        ).map((c) => c.id);
        this.callbacks.selectMultiple(topLevel);
        this.captureElementPositions(copies, new Set(topLevel), true);
        // The originals never move, so Escape only has to drop the copies
        this.gestureOriginals = new Map();
      }
    }

    const moving = new Set(this.dragStartPositions.keys());
    for (const id of this.callbacks.getSelectedIds()) moving.add(id);
    this.detachLoneConnectors(moving);
    this.snapContext = this.buildSnapContext(moving);
    this.frameLeft = this.frameUnder(this.dragStartBounds);
    const picked = this.callbacks.getSelectedIds();
    this.dropUnits = cellUnits(
      Array.from(this.gestureOriginals.values()).filter((el) => picked.has(el.id)),
    );
    const tables = tablesAmong(this.callbacks.getElements(), this.dragStartPositions);
    this.cellsLeft = new Set(
      this.dropUnits.flatMap((unit) => {
        const from = cellTarget(unit, tables);
        return from ? [cellId(from)] : [];
      }),
    );
  }

  /**
   * A connector dragged without either of the shapes it joins comes away
   * from them and moves (Excalidraw, tldraw); with one of them, it stretches
   * and stays attached. Escape puts the links back (the shapes' originals
   * are kept with the gesture's).
   */
  private detachLoneConnectors(moving: Set<string>): void {
    const elements = new Map(this.callbacks.getElements().map((e) => [e.id, e] as const));
    for (const id of moving) {
      const el = elements.get(id);
      if (!el || (el.type !== 'arrow' && el.type !== 'line')) continue;
      const linear = el as LinearElement;
      const ends = [linear.startBinding, linear.endBinding].filter((b) => !!b);
      if (ends.length === 0 || ends.some((b) => moving.has(b!.elementId))) continue;
      if (!this.gestureOriginals.has(id)) this.gestureOriginals.set(id, linear);
      for (const b of ends) {
        const target = elements.get(b!.elementId);
        if (target && !this.gestureOriginals.has(target.id)) this.gestureOriginals.set(target.id, target);
      }
      if (linear.startBinding) this.callbacks.unbindArrow(id, 'start', false);
      if (linear.endBinding) this.callbacks.unbindArrow(id, 'end', false);
    }
  }

  private applyDrag(canvasPoint: Point): void {
    let delta = {
      x: canvasPoint.x - this.startCanvasPoint.x,
      y: canvasPoint.y - this.startCanvasPoint.y,
    };
    let axes = { x: true, y: true };
    if (this.mods.shiftKey) {
      // Shift locks the move to the dominant axis
      const axis = dominantAxis(delta);
      delta = lockToAxis(delta);
      axes = { x: axis === 'x', y: axis === 'y' };
    }

    this.currentSmartGuides = [];
    const start = this.dragStartBounds;
    if (start && this.isSnapEnabled()) {
      let snappedX = false;
      let snappedY = false;
      if (this.snapContext) {
        const moved = { ...start, x: start.x + delta.x, y: start.y + delta.y };
        const snap = snapMovingBox(this.snapContext, moved, this.snapThreshold(), axes);
        delta = { x: delta.x + snap.offset.x, y: delta.y + snap.offset.y };
        this.currentSmartGuides = snap.guides;
        snappedX = snap.guides.some((g) => g.axis === 'x');
        snappedY = snap.guides.some((g) => g.axis === 'y');
      }
      // The grid only applies where no shape claimed the position (tldraw)
      const grid = this.gridSize();
      if (grid) {
        if (axes.x && !snappedX) delta.x = snapToGrid(start.x + delta.x, grid) - start.x;
        if (axes.y && !snappedY) delta.y = snapToGrid(start.y + delta.y, grid) - start.y;
      }
    }

    const updates: ElementUpdate[] = [];
    const levels = this.overCells(delta);
    for (const [id, pos] of this.dragStartPositions) {
      const changes: Partial<MavisElement> = { x: pos.x + delta.x, y: pos.y + delta.y };
      if (levels.has(id)) changes.zIndex = levels.get(id);
      levels.delete(id);
      updates.push({ id, changes });
    }
    for (const [id, zIndex] of levels) updates.push({ id, changes: { zIndex } });
    if (updates.length > 0) this.callbacks.updateElementsSilent(updates);
    this.frameTarget = start
      ? this.frameUnder({ ...start, x: start.x + delta.x, y: start.y + delta.y })
      : null;
    const picked = this.callbacks.getSelectedIds();
    const [only] = picked;
    const alone = picked.size === 1 && this.dragStartPositions.has(only);
    this.lookForFlow(alone ? this.callbacks.getElements().find((el) => el.id === only) : null);
    this.callbacks.invalidateStatic();
  }

  /** Is the shape being put down on a connector, to become a step of it? (Not with Ctrl or Cmd held.) */
  private lookForFlow(shape: MavisElement | null | undefined): void {
    const looking = shape && this.isSnapEnabled() && this.cellTargets.length === 0;
    if (!looking) passThrough(null);
    this.stepTarget = (looking && this.callbacks.flowUnder?.(shape)) || null;
  }

  /** The connector what's being dragged or drawn becomes a step of on release. */
  getStepTarget(): LinearElement | null {
    return this.stepTarget;
  }

  /**
   * The cells what's being dragged would go into from here (not with Ctrl or
   * Cmd held: it's put down as it is). Returns new stacking places: one
   * that's beneath the table comes above it while it's over a cell.
   */
  private overCells(delta: Point): Map<string, number | undefined> {
    const levels = new Map<string, number | undefined>();
    this.cellTargets = [];
    const elements = this.callbacks.getElements();
    const tables = this.isSnapEnabled() ? tablesAmong(elements, this.dragStartPositions) : [];
    if (tables.length === 0 && this.raised.size === 0) return levels;
    const byId = new Map(elements.map((el) => [el.id, el]));
    const over = new Set<string>();
    for (const unit of this.dropUnits) {
      const moved = unit.map((el) => ({ ...el, x: el.x + delta.x, y: el.y + delta.y }));
      const target = cellTarget(moved as MavisElement[], tables);
      if (!target) continue;
      this.cellTargets.push(target);
      const live = unit.flatMap((el) => byId.get(el.id) ?? []);
      for (const el of live) {
        for (const id of [el.id, ...el.boundElements.map((b) => b.id)]) over.add(id);
      }
      for (const { id } of joinedTo(live, elements)) over.add(id);
      for (const [id, level] of raisedAbove(target.table, live, elements)) {
        const el = byId.get(id)!;
        if (!this.raised.has(id)) this.raised.set(id, el.zIndex);
        if (!this.gestureOriginals.has(id)) this.gestureOriginals.set(id, el);
        levels.set(id, level);
      }
    }
    for (const [id, level] of this.raised) {
      if (over.has(id)) continue;
      levels.set(id, level);
      this.raised.delete(id);
    }
    return levels;
  }

  /** The cells what's being dragged would go into on release, if that's a change. */
  getCellTargets(): CellTarget[] {
    return this.cellTargets.filter((target) => !this.cellsLeft.has(cellId(target)));
  }

  /** Makes room in the cells these shapes are on, and puts them inside. */
  private settle(ids: Iterable<string>): void {
    if (!this.isSnapEnabled()) return;
    settleInCells(ids, this.diagramId, {
      elements: () => new Map(this.callbacks.getElements().map((el) => [el.id, el])),
      update: (updates) => this.callbacks.updateElementsSilent(updates),
    });
  }

  /** The frame something this size here would be in (the innermost), of those not moving. */
  private frameUnder(box: Bounds | null): MavisElement | null {
    if (!box) return null;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const area = (b: Bounds) => b.width * b.height;
    let found: MavisElement | null = null;
    for (const el of this.callbacks.getElements()) {
      if (!isFrame(el) || el.isDeleted || this.dragStartPositions.has(el.id)) continue;
      if (cx < el.x || cx > el.x + el.width || cy < el.y || cy > el.y + el.height) continue;
      if (area(el) > area(box) && (!found || area(el) < area(found))) found = el;
    }
    return found;
  }

  /** The frame what's being dragged would go into on release, if that's a change. */
  getFrameTarget(): MavisElement | null {
    return this.frameTarget && this.frameTarget.id !== this.frameLeft?.id ? this.frameTarget : null;
  }

  /** Nothing is on its way into a cell (or a frame) any more. */
  private clearDrop(): void {
    this.frameTarget = null;
    this.frameLeft = null;
    this.dropUnits = [];
    this.cellTargets = [];
    this.cellsLeft = new Set();
    this.raised = new Map();
    this.resizeRoom = null;
    this.stepTarget = null;
    passThrough(null);
  }

  private endTransformGesture(): void {
    this.clearDrop();
    this.dragStartPositions.clear();
    this.dragStartSizes.clear();
    this.dragStartPoints.clear();
    this.gestureOriginals = new Map();
    this.dragStartBounds = null;
    this.duplicateIds = [];
    this.snapContext = null;
    this.currentSmartGuides = [];
    this.pendingDeselect = null;
    this.pendingSelectOnly = null;
    this.pressedOnFrame = false;
    this.pressedCell = null;
    this.callbacks.invalidateStatic();
  }

  // ─── Marquee ───────────────────────────────────────────────

  /** Live marquee selection: what's under the rectangle is selected while dragging. */
  /** Select what the lasso encloses (plus what was selected with Shift held). */
  private updateLassoSelection(): void {
    const ids = new Set(this.marqueeBase);
    for (const el of hitTestLasso(this.lassoPath, this.callbacks.getElements())) ids.add(el.id);
    const list = Array.from(ids);
    const key = list.join(',');
    if (key === this.lastMarqueeKey) return;
    this.lastMarqueeKey = key;
    this.callbacks.selectElementsInBox(list);
  }

  private updateMarqueeSelection(canvasPoint: Point): void {
    const start = this.startCanvasPoint;
    const box = {
      x: Math.min(start.x, canvasPoint.x),
      y: Math.min(start.y, canvasPoint.y),
      width: Math.abs(canvasPoint.x - start.x),
      height: Math.abs(canvasPoint.y - start.y),
    };
    const ids = new Set(this.marqueeBase);
    if (box.width > 2 && box.height > 2) {
      const mode = this.mods.ctrlKey || this.mods.metaKey ? 'contain' : 'intersect';
      for (const el of hitTestSelectionBox(box, this.callbacks.getElements(), mode)) ids.add(el.id);
    }
    const list = Array.from(ids);
    const key = list.join(',');
    if (key === this.lastMarqueeKey) return;
    this.lastMarqueeKey = key;
    this.callbacks.selectElementsInBox(list);
  }

  // ─── A connector's ends ────────────────────────────────────

  /** What a connector's end at this point attaches to (Ctrl/Cmd: nothing, placed freely). */
  private endTarget(p: Point, exclude: Set<string>): EndTarget | null {
    if (!this.isSnapEnabled()) return null;
    const zoom = Math.max(MIN_ZOOM, this.callbacks.getViewport().getViewport().zoom);
    return endTargetAt(p, this.callbacks.getElements(), exclude, zoom);
  }

  /** A connector begins, from `start` if it was pressed on a shape. */
  private startDraft(start: EndTarget | null): void {
    this.draft = null;
    this.draftEnd = null;
    this.startTarget = start;
    this.leftStart = !start;
  }

  private clearDraft(): void {
    this.draft = null;
    this.draftEnd = null;
    this.startTarget = null;
    this.leftStart = false;
    this.snapTarget = null;
  }

  /** What each end of the connector being drawn attaches to if it's let go now. */
  private draftTargets(draft: LinearElement): { start: EndTarget | null; end: EndTarget | null } {
    const none = { start: null, end: null };
    if (!this.isSnapEnabled()) return none;
    const [x, y] = draft.points[draft.points.length - 1];
    const p = { x: draft.x + x, y: draft.y + y };
    const start = this.startTarget;
    if (!start) return { start, end: this.endTarget(p, new Set([draft.id])) };

    // Coming out of the shape it starts from, its own outline doesn't catch it
    const own = this.endTarget(p, new Set([draft.id]));
    const onStart = own?.element.id === start.element.id;
    if (!onStart) this.leftStart = true;
    if (own && atOtherRow(start, own)) return { start, end: own };
    if (onStart && !(this.leftStart && own.anchor && start.anchor)) {
      const over = !!outlineSpot(start.element, p)?.inside;
      // Drawn within the shape so far: a line in a box, not one leaving it
      if (over && !start.anchor && !this.leftStart) return none;
      const end = over
        ? null
        : this.endTarget(p, new Set([draft.id, start.element.id]));
      return { start, end };
    }
    // From one shape to another inside it (or out of it): the box around them isn't
    // an end (nor's the edge of a frame around them)
    const holds = (outer: EndTarget, inner: EndTarget) =>
      (!outer.anchor || isFrame(outer.element)) && surrounds(outer.element, inner.element);
    if (own && holds(own, start)) return { start, end: null };
    if (own && holds(start, own)) return { start: null, end: own };
    return { start, end: own };
  }

  /**
   * Show the connector being drawn (`draft`: where the pointer has it) as it
   * will be when let go: its ends on the outlines of the shapes they attach
   * to, those shapes lit.
   */
  private showDraft(draft: LinearElement): void {
    this.draft = draft;
    const { start, end } = this.draftTargets(draft);
    this.creatingElement = settledConnector(draft, start, end, this.callbacks.getElements());
    const [x, y] = draft.points[draft.points.length - 1];
    const { endBinding } = this.creatingElement as LinearElement;
    const at = { x: draft.x + x, y: draft.y + y };
    this.showEndTarget(end && asSettled(end, endBinding), at, new Set([draft.id]));
  }

  /**
   * Move an end of a connector to the pointer: onto the shape that catches
   * it, or lined up with things when none does. The other end follows if
   * it's free to.
   */
  private dragEnd(arrow: LinearElement, pointer: Point, elements: MavisElement[]): void {
    const original = this.rebindingOriginal ?? arrow;
    const atStart = this.rebindingEnd === 'start';
    const index = atStart ? 0 : original.points.length - 1;
    const other = atStart ? original.endBinding : original.startBinding;
    let target = this.endTarget(pointer, new Set([arrow.id]));
    // Not back onto the shape at its other end, unless to a spot on its edge (or another row)
    if (target && !target.anchor && target.element.id === other?.elementId) {
      if (!atOtherRow(other, target)) target = null;
    }
    // …nor onto the frame that one's in (or from a frame onto what's in it)
    const far = other && elements.find((el) => el.id === other.elementId);
    if (target && far && target.element !== far) {
      const [outer, inner] = isFrame(far) ? [far, target.element] : [target.element, far];
      if (isFrame(outer) && surrounds(outer, inner)) target = null;
    }
    const at = target ? pointer : this.snapConnectorPoint(pointer, original, index);
    if (target) this.currentSmartGuides = [];
    this.draftEnd = target;

    const to: [number, number] = [at.x - original.x, at.y - original.y];
    let points = original.points.map((p) => [...p] as [number, number]);
    if (original.routingMode === 'elbow' && original.elbowManualRoute) {
      points = moveSquareEnd(points, atStart ? 'start' : 'end', to);
    } else points[index] = to;
    const moved = { ...original, points };
    const settled = atStart
      ? settledConnector(moved, target, other, elements)
      : settledConnector(moved, other, target, elements);
    const binding = atStart ? settled.startBinding : settled.endBinding;
    if (target) this.draftEnd = asSettled(target, binding);
    this.callbacks.updateElementSilent(arrow.id, {
      points: settled.points,
      startBinding: settled.startBinding,
      endBinding: settled.endBinding,
      // (Between two rows of one table it gets corners)
      ...(settled.routingMode !== arrow.routingMode && { routingMode: settled.routingMode }),
      // One the app routes goes on being routed
      ...(original.autoRoute && { routingMode: settled.routingMode, autoRoute: true }),
    } as Partial<LinearElement>);
    this.showEndTarget(this.draftEnd, pointer, new Set([arrow.id]));
  }

  /**
   * Light up what a connector's end attaches to, and show the connection
   * dots of the shape it's on or near.
   */
  private showEndTarget(target: EndTarget | null, p: Point, exclude: Set<string>): void {
    const track = target && trackJoined(target, null);
    this.snapTarget = target && {
      element: target.element,
      pin: target.anchor ? anchoredPoint(target.element, target.anchor, 0) : null,
      ...(track && { track }),
    };
    this.anchorNear = p;
    this.anchorTarget =
      target?.element ??
      findNearbyShapeForAnchors(
        p.x,
        p.y,
        this.callbacks.getElements(),
        exclude,
        this.anchorProximity(),
      );
    this.hoveredAnchor = target?.side ?? null;
  }

  /** Connection dots are drawn the same size at any zoom: so is where they answer. */
  private anchorHitRadius(): number {
    return ANCHOR_HIT_PX / Math.max(MIN_ZOOM, this.callbacks.getViewport().getViewport().zoom);
  }

  /** How far outside the outline the dots sit, in canvas units. */
  private anchorDotOffset(): number {
    const { zoom } = this.callbacks.getViewport().getViewport();
    return ANCHOR_DOT_OFFSET_PX / Math.max(MIN_ZOOM, zoom);
  }

  /** How close to a shape the pointer has to be for its dots to show (screen pixels). */
  private anchorProximity(): number {
    const { zoom } = this.callbacks.getViewport().getViewport();
    return ANCHOR_PROXIMITY_PX / Math.max(MIN_ZOOM, zoom);
  }

  // ─── Snapping ──────────────────────────────────────────────

  /**
   * A connector's point being dragged (endpoint, bend): lined up with other
   * shapes' edges and centres, and with the connector's own other points, so
   * a bent line can be straightened by eye. Guides show what it lined up with.
   */
  private snapConnectorPoint(point: Point, arrow: LinearElement, movingIndex: number): Point {
    this.currentSmartGuides = [];
    if (!this.isSnapEnabled()) return point;
    if (!this.snapContext) {
      const own: Bounds[] = arrow.points
        .filter((_, i) => i !== movingIndex)
        .map(([x, y]) => ({ x: arrow.x + x, y: arrow.y + y, width: 0, height: 0 }));
      const shapes = this.snapReferences(new Set([arrow.id])) ?? [];
      this.snapContext = createSnapContext([...shapes, ...own]);
    }
    const hit = snapValues(this.snapContext, [point.x], [point.y], this.snapThreshold());
    const snapped = {
      x: point.x + (hit.x?.offset ?? 0),
      y: point.y + (hit.y?.offset ?? 0),
    };
    if (hit.x || hit.y) {
      this.currentSmartGuides = alignmentGuides(
        this.snapContext,
        { ...snapped, width: 0, height: 0 },
        { x: !!hit.x, y: !!hit.y },
      );
    }
    return snapped;
  }

  /**
   * Snap targets: shapes on screen that aren't moving (connectors and labels
   * excluded). Null when snapping to objects is switched off.
   */
  private buildSnapContext(exclude: Set<string>): SnapContext | null {
    const references = this.snapReferences(exclude);
    return references ? createSnapContext(references) : null;
  }

  /** The boxes snapping lines up with (null when snapping to objects is off). */
  private snapReferences(exclude: Set<string>): Bounds[] | null {
    if (this.callbacks.isObjectSnapEnabled?.() === false) return null;
    const visible = this.callbacks.getVisibleBounds?.() ?? null;
    const references: Bounds[] = [];
    for (const el of this.callbacks.getElements()) {
      if (el.isDeleted || exclude.has(el.id) || isLinearType(el.type)) continue;
      if (el.type === 'text' && el.containerId) continue;
      const b = getVisualBounds(el);
      if (visible && !boundsOverlap(b, visible)) continue;
      references.push(b);
    }
    return references;
  }

  // ─── Helpers ───────────────────────────────────────────────

  private getSelectionFrame(elements: MavisElement[], selectedIds: Set<string>): SelectionFrame | null {
    if (selectedIds.size === 0) return null;
    return selectionFrame(elements.filter((e) => selectedIds.has(e.id)));
  }

  /** Inside the drawn selection outline (which sits a few pixels outside the bounds). */
  private frameContains(frame: SelectionFrame, point: Point, zoom: number): boolean {
    return frameContainsPoint(frame, point, zoom);
  }

  private computeHoverCursor(
    canvasPoint: Point,
    elements: MavisElement[],
    hit: MavisElement | null,
  ): string {
    if (this.callbacks.getActiveTool() !== 'select') return 'default';
    const selectedIds = this.callbacks.getSelectedIds();
    const frame = this.getSelectionFrame(elements, selectedIds);
    const zoom = this.callbacks.getViewport().getViewport().zoom;
    const hasLocked = selectedIds.size > 0 && elements.some((e) => selectedIds.has(e.id) && e.isLocked);
    if (frame && !hasLocked) {
      const handle = hitTestTransformHandle(canvasPoint, frame, zoom);
      if (handle?.kind === 'rotate') return 'grab';
      if (handle) return resizeCursor(handle.handle, frame.angle);
      const table = isTable(hit) ? this.openTable() : null;
      if (table && table.id === hit?.id) {
        const divider = this.dividerUnder(table, canvasPoint, zoom);
        if (divider) return dividerCursor(divider.axis, table.angle);
        if (this.callbacks.pickedCell?.(table)) return 'cell';
      }
    }
    if (hit) return hit.isLocked ? 'not-allowed' : 'move';
    if (frame && !hasLocked && this.frameContains(frame, canvasPoint, zoom)) return 'move';
    return 'default';
  }

  /**
   * A table resized to about this: its rows and columns share the change,
   * none too small for its words, or for the shapes in its cells.
   */
  private tableOfSize(table: TableElement, wide: number, high: number) {
    this.resizeRoom ??= new Map();
    let room = this.resizeRoom.get(table.id);
    if (!room) {
      room = roomNeeded(table, shapesInCells(table, this.callbacks.getElements()));
      this.resizeRoom.set(table.id, room);
    }
    const scaled = { ...table, ...scaleTable(table, wide, high) };
    const { rows, columns, width, height } = fitTable(scaled, { room });
    return { rows, columns, width, height };
  }

  // ─── Rotating ──────────────────────────────────────────────

  /**
   * Turn the selection around the centre of its frame. A single shape gets
   * a new `angle`; in a multi-selection every shape also orbits the centre
   * (`turnedAbout`). Shift snaps to 15° steps.
   */
  private performRotation(canvasPoint: Point): void {
    const centre = this.rotationCentre;
    const delta = rotationDelta(
      centre,
      this.startCanvasPoint,
      canvasPoint,
      this.rotationBase,
      this.mods.shiftKey,
    );
    this.turnedTo = this.rotationBase + delta;
    const updates: ElementUpdate[] = [];
    for (const [id, original] of this.gestureOriginals) {
      updates.push({ id, changes: turnedAbout(original, centre, delta) });
    }
    if (updates.length > 0) this.callbacks.updateElementsSilent(updates);
  }

  /** Where everything in a gesture starts. `takingContents`: frames and tables take theirs along. */
  private captureElementPositions(
    elements: MavisElement[],
    picked: Set<string>,
    takingContents = false,
  ): void {
    const selectedIds =
      takingContents && elements.some((el) => picked.has(el.id) && isHolder(el))
        ? new Set(
            withContents(new Map(elements.map((el) => [el.id, el])), picked, { moving: true }),
          )
        : picked;
    this.clearDrop();
    this.dragStartPositions.clear();
    this.dragStartSizes.clear();
    this.dragStartPoints.clear();
    this.gestureOriginals = new Map();
    const moving: MavisElement[] = [];
    for (const el of elements) {
      // Locked elements stay put; bound labels move with their container
      if (el.isLocked) continue;
      if (el.type === 'text' && el.containerId && selectedIds.has(el.containerId)) continue;
      if (selectedIds.has(el.id)) {
        // Lined up by what was picked, not by what comes along in a frame
        if (picked.has(el.id)) moving.push(el);
        this.gestureOriginals.set(el.id, el);
        this.dragStartPositions.set(el.id, { x: el.x, y: el.y });
        this.dragStartSizes.set(el.id, { width: el.width, height: el.height });
        if (el.type === 'freedraw' || el.type === 'line' || el.type === 'arrow') {
          this.dragStartPoints.set(el.id, el.points.map((p) => [p[0], p[1]] as [number, number]));
        }
      }
    }
    this.dragStartBounds = unionVisualBounds(moving);
  }

  private performResize(canvasPoint: Point): void {
    if (!this.resizeHandle || !this.resizeStartBounds) return;

    const handle = this.resizeHandle;
    const sb = this.resizeStartBounds;
    let delta = {
      x: canvasPoint.x - this.startCanvasPoint.x,
      y: canvasPoint.y - this.startCanvasPoint.y,
    };

    // Shift keeps proportions; images keep them by default on corners and never
    // flip; text is scaled, never stretched or mirrored (its font grows with it)
    const isCorner = !handle.includes('center') && !handle.includes('middle');
    const originals = Array.from(this.gestureOriginals.values());
    const allImages = originals.length > 0 && originals.every((el) => el.type === 'image');
    const allText = originals.length > 0 && originals.every(isFreeText);
    const noFlip = originals.some((el) => el.type === 'image' || isTable(el) || isFreeText(el));
    // A turned shape among several can only be scaled exactly the same both
    // ways (any other scale would shear it): such selections keep proportions
    const anyTurned = originals.length > 1 && originals.some((el) => el.angle);
    const keepAspect = this.mods.shiftKey || (allImages && isCorner) || allText || anyTurned;
    const fromCenter = this.mods.altKey;

    // A text box's side handle sets the width it wraps at, keeping its size
    // of type (tldraw, Excalidraw); its corners scale it
    if (
      !this.resizeAngle &&
      originals.length === 1 &&
      isFreeText(originals[0]) &&
      (handle === 'middle-left' || handle === 'middle-right')
    ) {
      const text = originals[0] as TextElement;
      const minWidth = text.fontSize;
      const width = Math.max(
        minWidth,
        handle === 'middle-right' ? sb.width + delta.x : sb.width - delta.x,
      );
      const x = handle === 'middle-left' ? sb.x + sb.width - width : sb.x;
      const height = Math.max(
        wrappedTextHeight(
          text.text,
          width,
          text.fontSize,
          text.fontFamily,
          text.lineHeight,
          text.runs,
        ),
        text.fontSize * text.lineHeight,
      );
      this.callbacks.updateElementsSilent([
        { id: text.id, changes: { x, width, height, autoResize: false } as Partial<MavisElement> },
      ]);
      return;
    }

    this.currentSmartGuides = [];
    if (this.resizeAngle) {
      // A single rotated shape: resize in its own frame, opposite handle stays put
      const [id] = Array.from(this.dragStartPositions.keys());
      if (!id) return;
      const box = resizeRotatedBox(sb, this.resizeAngle, handle, delta, {
        keepAspect,
        fromCenter,
        minSize: 1,
        noFlip,
      });
      const original = this.gestureOriginals.get(id);
      if (isTable(original)) {
        const { rows, columns, ...size } = this.tableOfSize(original, box.width, box.height);
        const held = fromCenter
          ? ([0.5, 0.5] as const)
          : ([handle.includes('left') ? 1 : 0, handle.includes('top') ? 1 : 0] as const);
        const changes = { ...heldAt(original, size, held), rows, columns };
        this.callbacks.updateElementsSilent([{ id, changes: changes as Partial<MavisElement> }]);
        return;
      }
      const changes: Partial<MavisElement> =
        original && isFreeText(original)
          ? { ...box, ...scaledText(original as TextElement, box.height / Math.max(1, sb.height)) }
          : box;
      this.callbacks.updateElementsSilent([{ id, changes }]);
      return;
    }
    const snapping = this.isSnapEnabled() && !keepAspect;
    if (snapping) {
      const candidates = resizeSnapCandidates(sb, handle, delta, fromCenter);
      let snappedX = false;
      let snappedY = false;
      if (this.snapContext) {
        const hit = snapValues(
          this.snapContext,
          candidates.x.values,
          candidates.y.values,
          this.snapThreshold(),
        );
        if (hit.x) {
          delta = { ...delta, x: delta.x + hit.x.offset * candidates.x.k[hit.x.index] };
          snappedX = true;
        }
        if (hit.y) {
          delta = { ...delta, y: delta.y + hit.y.offset * candidates.y.k[hit.y.index] };
          snappedY = true;
        }
      }
      const grid = this.gridSize();
      if (grid) {
        const edgeX = candidates.x.values[0];
        const edgeY = candidates.y.values[0];
        if (!snappedX && edgeX !== undefined) delta = { ...delta, x: delta.x + snapToGrid(edgeX, grid) - edgeX };
        if (!snappedY && edgeY !== undefined) delta = { ...delta, y: delta.y + snapToGrid(edgeY, grid) - edgeY };
      }
    }

    const result = resizeBox(sb, handle, delta, {
      keepAspect,
      fromCenter,
      minSize: 1,
      noFlip,
    });

    if (snapping && this.snapContext) {
      // Guides for the edges being dragged
      const { h, v } = handleSides(handle);
      const mapX = (value: number) => result.originX + (value - result.originX) * result.scaleX;
      const mapY = (value: number) => result.originY + (value - result.originY) * result.scaleY;
      const xs =
        h === 0
          ? []
          : fromCenter
            ? [result.box.x, result.box.x + result.box.width]
            : [mapX(h > 0 ? sb.x + sb.width : sb.x)];
      const ys =
        v === 0
          ? []
          : fromCenter
            ? [result.box.y, result.box.y + result.box.height]
            : [mapY(v > 0 ? sb.y + sb.height : sb.y)];
      this.currentSmartGuides = alignmentGuides(this.snapContext, result.box, { only: { xs, ys } });
    }

    // Shapes' labels: a shape on its own can't be made too small to hold its
    // label; several scaled together scale their labels' type with them
    // (Excalidraw, Figma's K)
    const labels = new Map<string, TextElement>();
    const together = originals.length > 1;
    if (originals.some((el) => el.boundElements?.some((b) => b.type === 'text'))) {
      const byId = new Map(this.callbacks.getElements().map((e) => [e.id, e] as const));
      for (const el of originals) {
        if (el.type === 'text' || el.type === 'arrow' || el.type === 'line') continue;
        for (const b of el.boundElements ?? []) {
          const label = byId.get(b.id);
          if (label?.type === 'text' && (label as TextElement).containerId === el.id) {
            labels.set(el.id, label as TextElement);
          }
        }
      }
    }

    const updates: ElementUpdate[] = [];
    for (const [id, startPos] of this.dragStartPositions) {
      const startSize = this.dragStartSizes.get(id) ?? { width: 1, height: 1 };
      const next = scaleElementBox(
        { x: startPos.x, y: startPos.y, width: startSize.width, height: startSize.height },
        result,
        this.dragStartPoints.get(id),
      );
      const original = this.gestureOriginals.get(id);
      if (original && isFreeText(original)) {
        // Text keeps its shape: its font follows the smaller of the two scales
        const scale = Math.min(Math.abs(result.scaleX), Math.abs(result.scaleY));
        updates.push({
          id,
          changes: { x: next.x, y: next.y, ...scaledText(original as TextElement, scale) },
        });
        continue;
      }
      if (isTable(original)) {
        // The edge that isn't dragged stays where it is
        const sized = this.tableOfSize(original, next.width, next.height);
        const { rows, columns, width, height } = sized;
        const x = !together && handle.includes('left') ? next.x + next.width - width : next.x;
        const y = !together && handle.includes('top') ? next.y + next.height - height : next.y;
        updates.push({ id, changes: { x, y, rows, columns } as Partial<MavisElement> });
        continue;
      }
      const off = original && 'labelOffset' in original && original.labelOffset;
      if (off) {
        // A label dragged off its line stays that share of the way off it
        const labelOffset = [off[0] * result.scaleX, off[1] * result.scaleY];
        updates.push({ id, changes: { ...next, labelOffset } as Partial<MavisElement> });
        continue;
      }
      if (original && labels.has(id) && !together) {
        // No shorter than its label needs, from the side being dragged
        const min = labelledShapeMinHeight(original, next.width, labels.get(id)!);
        if (next.height < min) {
          const keepBottom = handle.includes('top');
          next.y = fromCenter
            ? next.y + (next.height - min) / 2
            : keepBottom
              ? next.y + next.height - min
              : next.y;
          next.height = min;
        }
      }
      updates.push({ id, changes: next as Partial<MavisElement> });
    }
    if (together && labels.size > 0) {
      if (!this.resizeLabelFonts) {
        this.resizeLabelFonts = new Map(
          Array.from(labels.values(), (label) => [label.id, label.fontSize] as const),
        );
      }
      const scale = Math.min(Math.abs(result.scaleX), Math.abs(result.scaleY));
      for (const [labelId, fontSize] of this.resizeLabelFonts) {
        const size = Math.max(MIN_FONT_SIZE, Math.round(fontSize * scale * 10) / 10);
        updates.push({ id: labelId, changes: { fontSize: size } as Partial<MavisElement> });
      }
    }
    if (updates.length > 0) this.callbacks.updateElementsSilent(updates);
  }
}
