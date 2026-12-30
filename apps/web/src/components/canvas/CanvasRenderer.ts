import type { SnapTarget } from './connectorEnds';
import { fontStack } from '../../utils/fonts';
import { outlineOf } from '../../stores/shapeOutline';
import rough from 'roughjs';
import type { RoughCanvas } from 'roughjs/bin/canvas';
import type {
  MavisElement,
  RenderMode,
  Bounds,
  FrameElement,
  RectangleElement,
  LinearElement,
  TableElement,
  TextElement,
  TextRun,
  ImageElement,
  PortalElement,
  Point,
} from '@mavisdraw/types';
import {
  cellBox,
  cellRange,
  cellSpace,
  hasEdge,
  placedOn,
  rangeBox,
  tableFills,
  FRAME_TITLE,
  frameLinkRoom,
  TABLE,
  tableLayout,
  tableLines,
  writtenCells,
  isTable,
  nameText,
  trackBand,
  trackRange,
  type CellRef,
} from '@mavisdraw/math';
import type { CellSelection } from '../../stores/cellStore';
import { drawName, drawWords } from './drawWords';
import { FRAME_NAME_WEIGHT } from './frameTitle';
import { ViewportManager } from './ViewportManager';
import { GridRenderer } from './GridRenderer';
import { renderPortal, type CardPen } from '../elements/PortalRenderer';
import {
  ROTATION_HANDLE_RADIUS_PX,
  SELECTION_PADDING_PX,
  getAnchorDots,
  isBindable,
  ANCHOR_DOT_OFFSET_PX,
  computeElbowPoints,
  connectorPath,
  connectorLabelBackdrop,
  connectorLabelPoint,
  shownResizeHandles,
  rotationHandleCenter,
  selectionFrame,
  type AnchorSpot,
  type SelectionFrame,
} from './HitTesting';
import type { SnapGuide } from './gestures/snapping';
import { baselineInLine, cssFont } from '../../utils/fonts';
import type { Drawable } from 'roughjs/bin/core';
import { changedSince, liveSpan, type LivePlan } from './staticLayerPlan';
import {
  DETAIL_HAND,
  detailWidth,
  iconById,
  iconOf,
  iconPlacement,
  inkOn,
  isStickyNote,
  onTile,
  roundRect,
  shadeOf,
  shapePaths,
  STEADY_HAND,
  tilePath,
  wordsBox,
  isCovering,
  labelPaper,
  papersOf,
  type Box,
  type IconPlacement,
  type Papers,
  type StencilPaths,
  type Tile,
} from '@mavisdraw/export/library';
import { keepInDark, liftedInDark } from '../../editor/darkCanvas';

import type { AnchorPosition, Viewport } from '@mavisdraw/types';
import {
  arrowheadParts,
  curvePath,
  curveSegments,
  type CurveSegment,
  routeEnds,
} from '@mavisdraw/math';
import {
  connectorLabelRoom,
  formatOf,
  layoutLines,
  lineOffsets,
  linesWidth,
  linkInk,
  measureRuns,
  parseLink,
  sliceRuns,
  textRuns,
  type LineRoom,
  type TextFormat,
  type TextLine,
} from '@mavisdraw/math';
import {
  CANVAS_BACKGROUND,
  CARD_SHADOW,
  castsShadow,
  dressElement,
  styleColor,
  type CanvasStyle,
} from '../../editor/canvasStyle';

/** A hex colour at an opacity (rough.js fills take one colour). */
function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** What's drawn from here on casts no shadow: only a shape's fill does. */
function noShadow(ctx: CanvasRenderingContext2D): void {
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

const LINEAR = new Set<string>(['arrow', 'line', 'freedraw']);

/** `StencilPaths`, ready to draw. */
type DrawnPaths = Record<
  'details' | 'shade' | 'solid' | 'glyph' | 'spots',
  Path2D[]
> & { body: Path2D; open: Path2D | null };

/** How long the layer bitmaps outlive the last frame that used them. */
const LAYER_KEEP_MS = 5000;

/** Alignment / equal-spacing guides shown while moving, drawing or resizing. */
export type SmartGuide = SnapGuide;

/**
 * Describes the current interactive/UI state needed for rendering.
 * Passed in each frame so the renderer always draws the latest state.
 */
/**
 * A remote user's selection info, used to render soft-lock borders.
 */
export interface RemoteSelectionInfo {
  userId: string;
  userName: string;
  color: string;
  elementIds: string[];
  /** The one whose words they're typing, if any: its tag says so. */
  editingId?: string | null;
  /** Their cursor is on this diagram, with their name: the selection needs none. */
  hasCursor?: boolean;
  /** The cells they've picked in a table: marked instead of all of it. */
  cells?: CellSelection | null;
}

function portalUsersKey(users: Map<string, number> | undefined): string {
  if (!users || users.size === 0) return '';
  return Array.from(users, ([id, n]) => `${id}:${n}`)
    .sort()
    .join(',');
}

/** An offscreen copy of part of the static layer. */
interface LayerBitmap {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  rough: RoughCanvas;
}

export interface RenderState {
  renderMode: RenderMode;
  selectedIds: Set<string>;
  hoveredId: string | null;
  selectionBox: { x: number; y: number; width: number; height: number } | null;
  creatingElement: MavisElement | null;
  showGrid: boolean;
  gridSize: number;
  smartGuides?: SmartGuide[];
  boundTextElements?: Map<string, TextElement>;
  /** Remote users' selections for rendering soft-lock borders */
  remoteSelections?: RemoteSelectionInfo[];
  /** Shapes teammates are drawing right now (not in the diagram yet). */
  remoteDrawings?: MavisElement[];
  /** Map of targetDiagramId -> active user count for portal badges */
  portalActiveUsers?: Map<string, number>;
  anchorTarget?: MavisElement | null;
  hoveredAnchor?: AnchorPosition | null;
  /** Where the pointer was: a table's dots are at the row and column there. */
  anchorNear?: Point | null;
  /** The shape showing add-next arrows beyond its dots, and the one under the pointer. */
  quickAddTarget?: MavisElement | null;
  quickAddSpots?: readonly AnchorSpot[];
  hoveredQuickAdd?: AnchorPosition | null;
  rebindingPreview?: { element: LinearElement; endpoint: 'start' | 'end' } | null;
  snapTarget?: SnapTarget | null;
  /** What the selection shows during a gesture (absent: its outline and handles). */
  selectionLook?: { outline: boolean; handles: boolean; measure: string | null };
  /** The connection dots sit on the outline, not beside it: a connector is being drawn. */
  dotsOnOutline?: boolean;
  /** The frame what's being dragged would go into. */
  frameTarget?: MavisElement | null;
  /** The cells of tables that what's being dragged would go into. */
  cellTargets?: { table: TableElement; cell: CellRef }[];
  /** The connector what's being dragged or drawn would become a step of. */
  stepTarget?: LinearElement | null;
  /** The cells picked in the selected table, and the one typing goes into. */
  pickedCells?: { table: TableElement; range: Bounds; active: Bounds } | null;
  /** The eraser's recent path, canvas coordinates. */
  eraserTrail?: Point[];
  /** The lasso being drawn, canvas coordinates. */
  lassoPath?: Point[];
}

/**
 * Dual-canvas rendering engine for MavisDraw.
 *
 * Uses two stacked HTML canvases:
 *   - **Static canvas**: committed elements + grid background.
 *     Only redrawn when elements or viewport change (`needsStaticRedraw` flag).
 *   - **Interactive canvas**: selection overlays, resize handles, hover
 *     highlights, and the element currently being created. Redrawn every frame.
 *
 * Rough.js is used for "sketchy" rendering mode. Clean mode uses native
 * Canvas 2D Path2D operations.
 */
export class CanvasRenderer {
  private staticCanvas: HTMLCanvasElement;
  private interactiveCanvas: HTMLCanvasElement;
  private staticCtx: CanvasRenderingContext2D;
  private interactiveCtx: CanvasRenderingContext2D;
  private roughCanvas: RoughCanvas;
  private viewport: ViewportManager;
  private gridRenderer: GridRenderer;
  private animationFrameId: number | null = null;
  private needsStaticRedraw = true;
  /** Redraw every shape next frame, even if only a few changed (an image loaded, a resize). */
  private needsFullStaticRedraw = true;
  /** What the static layer was last drawn from, to tell which shapes changed since. */
  private lastStaticFrame: { signature: unknown[]; elements: MavisElement[] } | null = null;
  /**
   * While a few shapes change frame after frame (a drag, typing a label),
   * everything below and above them in stacking order, kept as bitmaps.
   */
  private layerCache: {
    hot: Set<string>;
    span: LivePlan;
    drawnOutside: number;
  } | null = null;
  private layerBitmaps: { below: LayerBitmap; above: LayerBitmap } | null = null;
  /** Lets go of the layer bitmaps (two screen-sized canvases) once drags stop. */
  private releaseLayersTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * The dark theme inverts the canvas for display (styles/globals.css): images
   * are drawn inverted so they show as they are.
   */
  private darkMode = false;
  /** How this person sees the canvas (editor/canvasStyle.ts): colours, fills, the board. */
  private canvasStyle: CanvasStyle = 'paper';
  /** Each element as the style draws it, made once per element object. */
  private dressed = new WeakMap<MavisElement, MavisElement>();
  /** …and those that look the same in the dark theme, as they're drawn for that. */
  private keptInDark = new WeakMap<MavisElement, MavisElement>();
  /** The rough.js canvas that draws into each context (bitmaps have their own). */
  private roughByCtx = new Map<CanvasRenderingContext2D, RoughCanvas>();
  private needsInteractiveRedraw = true;
  private lastInteractiveSignature: unknown[] = [];
  private lastPublishedViewport: Viewport | null = null;

  /** Called (at most once per frame) when pan or zoom changes. */
  onViewportChange: ((viewport: Viewport) => void) | null = null;

  /**
   * Rough.js drawables keyed by the (immutable) element object. Any edit
   * creates a new element object, so stale entries simply become garbage.
   */
  private roughCache = new WeakMap<MavisElement, Drawable[]>();
  /** The route an elbow connector's cached drawables were made for. */
  private roughRouteFor = new WeakMap<MavisElement, [number, number][]>();
  private cacheElement: MavisElement | null = null;
  private cachePart = 0;

  /** Number of elements drawn in the last static pass (for perf tests). */
  lastDrawnCount = 0;
  /** How long the last static pass took, in ms (for perf tests). */
  lastStaticMs = 0;
  /** Which way the last static pass went: 'full', 'build' or 'cached' (for tests). */
  lastStaticPath: 'full' | 'build' | 'cached' = 'full';

  // Image cache to prevent re-decoding
  private imageCache: Map<string, HTMLImageElement> = new Map();

  // Elements map for looking up bound elements during elbow routing
  private elementsMap: Map<string, MavisElement> = new Map();
  /** The boxes connectors' labels may be in, worked out once for each set of elements. */
  private papers: { of: Map<string, MavisElement>; style: CanvasStyle; papers: Papers } | null =
    null;

  // Selection / handle visual constants
  /** The one blue for everything the editor draws over the canvas (selection, handles, hover). */
  private static readonly ACCENT = '#2563eb';
  private static readonly HANDLE_SIZE = 8;
  private static readonly HANDLE_FILL = '#ffffff';
  private static readonly SMART_GUIDE_COLOR = '#e74c3c';

  constructor(
    staticCanvas: HTMLCanvasElement,
    interactiveCanvas: HTMLCanvasElement,
  ) {
    this.staticCanvas = staticCanvas;
    this.interactiveCanvas = interactiveCanvas;

    const sCtx = staticCanvas.getContext('2d');
    const iCtx = interactiveCanvas.getContext('2d');
    if (!sCtx || !iCtx) {
      throw new Error('Failed to get 2D rendering contexts');
    }
    this.staticCtx = sCtx;
    this.interactiveCtx = iCtx;

    this.roughCanvas = rough.canvas(staticCanvas);
    this.viewport = new ViewportManager();
    this.gridRenderer = new GridRenderer();
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  getViewport(): ViewportManager {
    return this.viewport;
  }

  /** Expose the rough canvas for portal rendering on arbitrary contexts. */
  getRoughCanvas(): RoughCanvas {
    return this.roughCanvas;
  }

  /**
   * Redraw the static layer on the next frame. Only the shapes that changed
   * since the last frame are drawn again where possible; `full` redraws them
   * all (for changes the elements don't show, like a font that finished loading).
   */
  private renderLasso(ctx: CanvasRenderingContext2D, path: Point[], zoom: number): void {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(path[0].x, path[0].y);
    for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(59, 130, 246, 0.06)';
    ctx.fill();
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 1.5 / zoom;
    ctx.setLineDash([6 / zoom, 4 / zoom]);
    ctx.stroke();
    ctx.restore();
  }

  private renderEraserTrail(ctx: CanvasRenderingContext2D, trail: Point[], zoom: number): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#9ca3af';
    // Older parts thinner and fainter
    for (let i = 1; i < trail.length; i++) {
      const age = i / trail.length;
      ctx.globalAlpha = 0.15 + 0.45 * age;
      ctx.lineWidth = (2 + 6 * age) / zoom;
      ctx.beginPath();
      ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
      ctx.lineTo(trail[i].x, trail[i].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Dark theme on or off: images are drawn to come out right under the canvas's inversion. */
  setDarkMode(dark: boolean): void {
    if (dark === this.darkMode) return;
    this.darkMode = dark;
    this.dressed = new WeakMap();
    this.needsStaticRedraw = true;
    this.needsFullStaticRedraw = true;
    this.wake();
  }

  /** Paper or board: how shapes and the background are coloured for this person. */
  setCanvasStyle(style: CanvasStyle): void {
    if (style === this.canvasStyle) return;
    this.canvasStyle = style;
    this.dressed = new WeakMap();
    this.needsStaticRedraw = true;
    this.needsFullStaticRedraw = true;
    this.wake();
  }

  getCanvasStyle(): CanvasStyle {
    return this.canvasStyle;
  }

  /** An element as this person's style draws it (the same object on paper). */
  private dress<T extends MavisElement>(element: T, style: CanvasStyle): T {
    let dressed = style === 'paper' ? element : this.dressed.get(element);
    if (!dressed) {
      dressed = dressElement(element, style);
      if (this.darkMode) dressed = liftedInDark(dressed, element);
      this.dressed.set(element, dressed);
    }
    return (this.darkMode && this.onNote(element) ? this.keep(dressed) : dressed) as T;
  }

  /** A sticky note, or the words on one: paper in the dark theme too. */
  private onNote(element: MavisElement): boolean {
    if (element.type !== 'text') return isStickyNote(element as RectangleElement);
    const on = element.containerId && this.elementsMap.get(element.containerId);
    return !!on && isStickyNote(on as RectangleElement);
  }

  private keep(element: MavisElement): MavisElement {
    let kept = this.keptInDark.get(element);
    if (!kept) {
      kept = keepInDark(element);
      this.keptInDark.set(element, kept);
    }
    return kept;
  }

  invalidateStatic(full = false): void {
    this.needsStaticRedraw = true;
    if (full) this.needsFullStaticRedraw = true;
    this.wake();
  }

  /** Force the overlay layer (selection, handles, previews) to repaint. */
  invalidateInteractive(): void {
    this.needsInteractiveRedraw = true;
    this.wake();
  }

  /** What the canvases were last sized to. */
  private size = '';
  /** The render loop, while it runs; null once stopped. */
  private loop: (() => void) | null = null;
  /** Frames in a row with nothing to draw. */
  private idleFrames = 0;
  /** Two seconds of nothing to draw and the loop stops asking for frames. */
  private static readonly IDLE_FRAMES = 120;

  /**
   * Something may have changed: make sure the loop is running. Cheap to call
   * often (pointer moves, store changes, every render of the canvas).
   */
  wake(): void {
    this.idleFrames = 0;
    if (this.loop && this.animationFrameId === null) {
      this.animationFrameId = requestAnimationFrame(this.loop);
    }
  }

  /** Is the render loop asking for frames (it sleeps when nothing changes)? */
  isAwake(): boolean {
    return this.animationFrameId !== null;
  }

  /**
   * Start the animation-frame render loop.
   *
   * @param getElements - Callback returning the current list of visible elements.
   * @param getState    - Callback returning the current interactive render state.
   */
  startRenderLoop(
    getElements: () => MavisElement[],
    getState: () => RenderState,
  ): void {
    const loop = () => {
      const elements = getElements();
      const state = getState();
      const vp = this.viewport.getViewport();

      const last = this.lastPublishedViewport;
      if (!last || last.zoom !== vp.zoom || last.scrollX !== vp.scrollX || last.scrollY !== vp.scrollY) {
        this.lastPublishedViewport = vp;
        this.onViewportChange?.(vp);
      }

      const viewMoved = this.lastPublishedViewport !== last;
      let staticRedrawn = false;
      if (this.needsStaticRedraw) {
        const t0 = performance.now();
        this.renderStaticLayer(elements, state);
        this.lastStaticMs = performance.now() - t0;
        this.needsStaticRedraw = false;
        staticRedrawn = true;
      }

      // Repaint overlays only when something they depend on changed
      const signature: unknown[] = [
        elements,
        state.selectedIds,
        state.hoveredId,
        state.selectionBox,
        state.creatingElement,
        state.smartGuides,
        state.remoteSelections,
        state.anchorTarget,
        state.hoveredAnchor,
        state.anchorNear,
        state.quickAddTarget,
        state.quickAddSpots,
        state.hoveredQuickAdd,
        state.snapTarget,
        state.selectionLook?.outline,
        state.selectionLook?.handles,
        state.selectionLook?.measure,
        state.dotsOnOutline,
        state.pickedCells,
        state.renderMode,
        vp.zoom,
        vp.scrollX,
        vp.scrollY,
      ];
      const prev = this.lastInteractiveSignature;
      const changed =
        prev.length !== signature.length || signature.some((v, i) => v !== prev[i]);
      const drew = this.needsInteractiveRedraw || staticRedrawn || changed;
      if (drew) {
        this.renderInteractiveLayer(elements, state);
        this.lastInteractiveSignature = signature;
        this.needsInteractiveRedraw = false;
      }

      // Nothing has changed for a while: stop until something wakes the loop
      this.idleFrames = drew || viewMoved ? 0 : this.idleFrames + 1;
      if (this.idleFrames >= CanvasRenderer.IDLE_FRAMES) {
        this.animationFrameId = null;
        return;
      }
      this.animationFrameId = requestAnimationFrame(loop);
    };
    this.loop = loop;
    this.viewport.onChange = () => this.wake();
    loop();
  }

  /** Stop the render loop and cancel any pending animation frame. */
  stopRenderLoop(): void {
    this.loop = null;
    this.viewport.onChange = null;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  /**
   * Resize both canvases to the given pixel dimensions.
   * Accounts for device-pixel-ratio for sharp rendering on HiDPI screens.
   * Draws again at once: setting a canvas's size wipes it, and one drawn a
   * frame later blinks (whenever a panel opens beside it, or the window is
   * dragged wider).
   */
  resize(width: number, height: number): void {
    const dpr = window.devicePixelRatio || 1;
    const size = `${width}x${height}@${dpr}`;
    if (size === this.size) return;
    this.size = size;

    for (const canvas of [this.staticCanvas, this.interactiveCanvas]) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d')!;
      ctx.scale(dpr, dpr);
    }

    // Roughjs needs to be re-initialized after canvas resize since the
    // underlying canvas dimensions changed.
    this.roughCanvas = rough.canvas(this.staticCanvas);

    this.needsStaticRedraw = true;
    this.needsFullStaticRedraw = true;
    this.needsInteractiveRedraw = true;
    this.idleFrames = 0;
    if (!this.loop) return;
    if (this.animationFrameId !== null) cancelAnimationFrame(this.animationFrameId);
    this.loop();
  }

  /** Clean up resources and stop the render loop. */
  destroy(): void {
    this.stopRenderLoop();
    this.imageCache.clear();
    this.layerCache = null;
    this.layerBitmaps = null;
    if (this.releaseLayersTimer) clearTimeout(this.releaseLayersTimer);
    this.releaseLayersTimer = null;
    this.roughByCtx.clear();
  }

  // ---------------------------------------------------------------------------
  // Layer rendering
  // ---------------------------------------------------------------------------

  private renderStaticLayer(
    elements: MavisElement[],
    state: RenderState,
  ): void {
    const { width, height } = this.getLogicalSize(this.staticCanvas);
    const vp = this.viewport.getViewport();

    // Elements by id, for elbow routing and labels: a new map each pass, as
    // routes are cached per map (computeElbowPoints)
    this.elementsMap = new Map(elements.map((el) => [el.id, el]));

    // When only a few shapes changed since last frame (a drag, typing a
    // label) and nothing else did, draw just them: the shapes below and
    // above them in stacking order come from bitmaps (staticLayerPlan.ts)
    const signature: unknown[] = [
      vp.zoom,
      vp.scrollX,
      vp.scrollY,
      this.staticCanvas.width,
      this.staticCanvas.height,
      state.renderMode,
      state.showGrid,
      state.gridSize,
      // Rebuilt on every render of the canvas: compared by what's in it
      portalUsersKey(state.portalActiveUsers),
      state.boundTextElements,
    ];
    const last = this.lastStaticFrame;
    const sameScene =
      !this.needsFullStaticRedraw &&
      !!last &&
      last.signature.length === signature.length &&
      signature.every((v, i) => v === last.signature[i]);
    const changed = sameScene ? changedSince(last.elements, elements) : null;
    this.lastStaticFrame = { signature, elements };
    this.needsFullStaticRedraw = false;

    if (changed && changed.size > 0) {
      const cache = this.layerCache;
      const ids = Array.from(changed);
      const reusable = !!cache && ids.every((id) => cache.hot.has(id));
      // Still the same edit: keep its shapes live; a new one elsewhere starts afresh
      const continues = !!cache && ids.some((id) => cache.hot.has(id));
      const hot = reusable ? cache.hot : new Set([...(continues ? cache.hot : []), ...ids]);
      const span = reusable ? cache.span : liveSpan(elements, hot);
      if (span) {
        if (!reusable) this.buildLayerCache(elements, state, hot, span, width, height);
        this.drawWithLayerCache(elements, state, width, height);
        this.lastStaticPath = reusable ? 'cached' : 'build';
        this.releaseLayersLater();
        return;
      }
    }

    // Everything
    this.layerCache = null;
    this.lastStaticPath = 'full';
    this.lastDrawnCount = this.drawStaticRange(
      this.staticCtx,
      elements,
      state,
      0,
      elements.length - 1,
      width,
      height,
      true,
    );
  }

  /**
   * Draw elements[from..to] that are on screen into `ctx`, under the
   * viewport transform. `background`: clear first and draw the grid.
   * Returns how many were drawn.
   */
  private drawStaticRange(
    ctx: CanvasRenderingContext2D,
    elements: MavisElement[],
    state: RenderState,
    from: number,
    to: number,
    width: number,
    height: number,
    background: boolean,
  ): number {
    const vp = this.viewport.getViewport();
    if (background) {
      // Painted, not left clear: connector labels sit on patches of the same
      // colour, which must match in the dark theme too (where it's inverted)
      ctx.fillStyle = CANVAS_BACKGROUND[this.canvasStyle].background;
      ctx.fillRect(0, 0, width, height);
    }

    // Apply viewport transform
    ctx.save();
    ctx.translate(vp.scrollX, vp.scrollY);
    ctx.scale(vp.zoom, vp.zoom);

    // Draw grid
    if (background) {
      this.gridRenderer.render(
        ctx,
        vp,
        width,
        height,
        state.gridSize,
        state.showGrid,
        CANVAS_BACKGROUND[this.canvasStyle].dots,
      );
    }

    // Draw each committed element that intersects the visible area
    const margin = 64 / vp.zoom;
    const viewLeft = -vp.scrollX / vp.zoom - margin;
    const viewTop = -vp.scrollY / vp.zoom - margin;
    const viewRight = viewLeft + width / vp.zoom + margin * 2;
    const viewBottom = viewTop + height / vp.zoom + margin * 2;
    let drawn = 0;

    for (let i = Math.max(0, from); i <= to && i < elements.length; i++) {
      const element = elements[i];
      const b = elementWorldBounds(element, vp.zoom);
      if (b.maxX < viewLeft || b.minX > viewRight || b.maxY < viewTop || b.minY > viewBottom) {
        continue;
      }
      drawn++;
      this.renderElement(ctx, element, state.renderMode, state.portalActiveUsers);

      // Render bound text for shape elements
      if (state.boundTextElements && element.boundElements) {
        for (const bound of element.boundElements) {
          if (bound.type === 'text') {
            const textEl = state.boundTextElements.get(bound.id);
            if (textEl && !textEl.isDeleted) {
              this.renderElement(ctx, textEl, state.renderMode);
            }
          }
        }
      }
    }

    ctx.restore();
    return drawn;
  }

  /** The two bitmaps, sized like the static canvas (made on first use). */
  /**
   * The bitmaps only pay off while something is being dragged: a few
   * seconds after the last frame that used them, they're freed (the next
   * drag makes them again).
   */
  private releaseLayersLater(): void {
    if (this.releaseLayersTimer) clearTimeout(this.releaseLayersTimer);
    this.releaseLayersTimer = setTimeout(() => {
      this.releaseLayersTimer = null;
      this.layerCache = null;
      this.layerBitmaps = null;
    }, LAYER_KEEP_MS);
  }

  private bitmaps(): { below: LayerBitmap; above: LayerBitmap } {
    const make = (): LayerBitmap => {
      const canvas = document.createElement('canvas');
      return { canvas, ctx: canvas.getContext('2d')!, rough: rough.canvas(canvas) };
    };
    this.layerBitmaps ??= { below: make(), above: make() };
    const dpr = window.devicePixelRatio || 1;
    for (const bitmap of [this.layerBitmaps.below, this.layerBitmaps.above]) {
      if (
        bitmap.canvas.width !== this.staticCanvas.width ||
        bitmap.canvas.height !== this.staticCanvas.height
      ) {
        bitmap.canvas.width = this.staticCanvas.width;
        bitmap.canvas.height = this.staticCanvas.height;
        bitmap.rough = rough.canvas(bitmap.canvas);
      }
      bitmap.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.roughByCtx.set(bitmap.ctx, bitmap.rough);
    }
    return this.layerBitmaps;
  }

  /** Draw what's below and above the span of changing shapes into the bitmaps. */
  private buildLayerCache(
    elements: MavisElement[],
    state: RenderState,
    hot: Set<string>,
    span: LivePlan,
    width: number,
    height: number,
  ): void {
    const { below, above } = this.bitmaps();
    const drawnBelow = this.drawStaticRange(
      below.ctx,
      elements,
      state,
      0,
      span.from - 1,
      width,
      height,
      true,
    );
    above.ctx.clearRect(0, 0, width, height);
    const drawnAbove = this.drawStaticRange(
      above.ctx,
      elements,
      state,
      span.to + 1,
      elements.length - 1,
      width,
      height,
      false,
    );
    this.layerCache = { hot, span, drawnOutside: drawnBelow + drawnAbove };
  }

  /** Below bitmap, the changing span drawn live, above bitmap. */
  private drawWithLayerCache(
    elements: MavisElement[],
    state: RenderState,
    width: number,
    height: number,
  ): void {
    const cache = this.layerCache!;
    const { below, above } = this.layerBitmaps!;
    const ctx = this.staticCtx;
    const blit = (bitmap: LayerBitmap) => {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(bitmap.canvas, 0, 0);
      ctx.restore();
    };
    ctx.clearRect(0, 0, width, height);
    blit(below);
    const live = this.drawStaticRange(
      ctx,
      elements,
      state,
      cache.span.from,
      cache.span.to,
      width,
      height,
      false,
    );
    blit(above);
    this.lastDrawnCount = cache.drawnOutside + live;
  }

  private renderInteractiveLayer(
    elements: MavisElement[],
    state: RenderState,
  ): void {
    const ctx = this.interactiveCtx;
    const { width, height } = this.getLogicalSize(this.interactiveCanvas);
    const vp = this.viewport.getViewport();

    ctx.clearRect(0, 0, width, height);

    ctx.save();
    ctx.translate(vp.scrollX, vp.scrollY);
    ctx.scale(vp.zoom, vp.zoom);

    // The lasso: the loop drawn so far, closed back to where it started
    if (state.lassoPath && state.lassoPath.length > 1) {
      this.renderLasso(ctx, state.lassoPath, vp.zoom);
    }

    // The eraser's trail: a short, fading stroke behind the pointer
    if (state.eraserTrail && state.eraserTrail.length > 1) {
      this.renderEraserTrail(ctx, state.eraserTrail, vp.zoom);
    }

    // The frame a drag would drop into
    if (state.frameTarget) this.renderFrameTarget(ctx, state.frameTarget, vp.zoom);
    if (state.stepTarget) this.strokeBand(ctx, state.stepTarget, CanvasRenderer.ACCENT);
    for (const { table, cell } of state.cellTargets ?? []) {
      const at = cellBox(table, cell);
      if (at) this.renderBand(ctx, table, at, vp.zoom);
    }

    // Hover highlight
    if (state.hoveredId && !state.selectedIds.has(state.hoveredId)) {
      const hoveredEl = elements.find((e) => e.id === state.hoveredId);
      if (hoveredEl) {
        this.renderHoverHighlight(ctx, hoveredEl);
      }
    }

    // Selected element outlines + handles
    const look = state.selectionLook ?? { outline: true, handles: true, measure: null };
    if (state.selectedIds.size > 0 && look.outline) {
      const selectedElements = elements.filter((e) =>
        state.selectedIds.has(e.id),
      );
      // Same frame the InteractionManager hit-tests its handles against
      const frame = selectionFrame(selectedElements);
      if (frame) {
        const bounds = frame.bounds;
        ctx.save();
        if (frame.angle) {
          // A single rotated shape: the frame and its handles turn with it
          const cx = bounds.x + bounds.width / 2;
          const cy = bounds.y + bounds.height / 2;
          ctx.translate(cx, cy);
          ctx.rotate(frame.angle);
          ctx.translate(-cx, -cy);
        }
        this.renderSelectionBox(ctx, bounds);
        if (selectedElements.some((e) => e.isLocked)) {
          this.renderLockBadge(ctx, bounds);
        } else if (look.handles) {
          this.renderResizeHandles(ctx, bounds);
          if (!frame.upright) this.renderRotationHandle(ctx, { ...frame, angle: 0 });
        }
        ctx.restore();
        // Of several, each one's own edge: what's in the selection, and what only sits in its box
        if (selectedElements.length > 1) this.renderMembers(ctx, selectedElements);
        if (look.measure) this.renderMeasure(ctx, bounds, look.measure);
      }
    }

    if (state.pickedCells) this.renderPickedCells(ctx, state.pickedCells, vp.zoom);

    // Remote user selections (soft-lock borders)
    if (state.remoteSelections && state.remoteSelections.length > 0) {
      for (const remote of state.remoteSelections) {
        for (const elementId of remote.elementIds) {
          const el = elements.find((e) => e.id === elementId);
          if (el) {
            const tag =
              remote.editingId === elementId
                ? `${remote.userName} is typing…`
                : remote.hasCursor
                  ? ''
                  : remote.userName;
            if (el.type === 'arrow' || el.type === 'line') {
              this.strokeBand(ctx, el as LinearElement, remote.color);
              if (tag) {
                const at = connectorLabelPoint(el as LinearElement, this.elementsMap);
                this.renderNameTag(ctx, tag, remote.color, at.x, at.y);
              }
              continue;
            }
            const cells = remote.cells?.tableId === el.id && isTable(el) ? remote.cells : null;
            const box = cells && this.remoteCells(ctx, el as TableElement, cells, remote.color);
            this.renderRemoteSelectionBorder(ctx, box ?? el, remote.color, tag, box ? 0 : 4);
          }
        }
      }
    }

    // Selection marquee rectangle
    if (state.selectionBox) {
      this.renderMarquee(ctx, state.selectionBox);
    }

    // Element being created (live preview)
    if (state.creatingElement) {
      this.renderElement(ctx, state.creatingElement, state.renderMode);
      if (look.measure) this.renderMeasure(ctx, state.creatingElement, look.measure);
    }

    // What teammates are drawing, faint until they let go
    for (const drawing of state.remoteDrawings ?? []) {
      ctx.save();
      ctx.globalAlpha = 0.5;
      try {
        this.renderElement(ctx, drawing, state.renderMode);
      } catch {
        // Someone else's half-made shape never breaks this canvas
      }
      ctx.restore();
    }

    // Smart guides
    if (state.smartGuides && state.smartGuides.length > 0) {
      this.renderSmartGuides(ctx, state.smartGuides);
    }

    // What the connector's end would attach to
    if (state.snapTarget) this.renderSnapFeedback(ctx, state.snapTarget);

    // Anchor point indicators (Phase 3)
    if (state.anchorTarget && !state.anchorTarget.isDeleted) {
      this.renderAnchorPoints(
        ctx,
        state.anchorTarget,
        state.hoveredAnchor ?? null,
        !!state.dotsOnOutline,
        state.anchorNear ?? undefined,
      );
    }
    if (state.quickAddTarget && !state.quickAddTarget.isDeleted) {
      this.renderQuickAdd(ctx, state.quickAddSpots ?? [], state.hoveredQuickAdd ?? null);
    }

    // Handles of a connector selected on its own (Phase 4)
    if (state.selectedIds.size === 1) {
      for (const el of elements) {
        if (state.selectedIds.has(el.id) && (el.type === 'arrow' || el.type === 'line') && !el.isDeleted) {
          const linear = el as LinearElement;
          this.renderLinearEndpointHandles(ctx, linear);
          if (linear.routingMode === 'elbow') {
            this.renderElbowSegmentHandles(ctx, linear);
          } else {
            this.renderWaypointHandles(ctx, linear);
            this.renderMidpointAddHandles(ctx, linear);
          }
        }
      }
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Element rendering
  // ---------------------------------------------------------------------------

  /**
   * Render a single element on the given context.
   * Applies the element's position, rotation, and opacity before dispatching
   * to the shape-specific renderer.
   */
  /**
   * Give the renderer the full element set for lookups (elbow routing,
   * connector labels). The static pass does this itself; exports call it.
   */
  setElementsContext(elements: MavisElement[]): void {
    this.elementsMap = new Map(elements.map((el) => [el.id, el]));
  }

  renderElement(
    ctx: CanvasRenderingContext2D,
    stored: MavisElement,
    renderMode: RenderMode,
    portalActiveUsers?: Map<string, number>,
    /** The look to draw it in: this person's, unless asked (thumbnails are always paper). */
    style: CanvasStyle = this.canvasStyle,
    /** The zoom it's drawn at: a frame's name is the same size on screen at any. */
    zoom: number = this.viewport.getViewport().zoom,
  ): void {
    const element = this.dress(stored, style);
    // Connector labels are positioned by their connector, not by themselves
    if (element.type === 'text' && element.containerId) {
      const container = this.elementsMap.get(element.containerId);
      if (container && (container.type === 'arrow' || container.type === 'line')) {
        this.renderConnectorLabel(ctx, element as TextElement, container as LinearElement, style);
        return;
      }
    }

    ctx.save();

    // Transform: translate to element center, rotate, translate back to origin
    ctx.translate(
      element.x + element.width / 2,
      element.y + element.height / 2,
    );
    ctx.rotate(element.angle);
    ctx.translate(-element.width / 2, -element.height / 2);
    ctx.globalAlpha = element.opacity / 100;

    // Cache rough drawables for elements whose shape depends only on
    // themselves. An elbow route also depends on the shapes it joins: its
    // drawables are kept while the (cached) route is the same one
    const isElbow =
      (element.type === 'arrow' || element.type === 'line') &&
      (element as LinearElement).routingMode === 'elbow';
    if (isElbow && renderMode === 'sketchy') {
      const route = this.getElbowPointsForElement(element as LinearElement);
      if (this.roughRouteFor.get(element) !== route) {
        this.roughCache.delete(element);
        this.roughRouteFor.set(element, route);
      }
    }
    this.cacheElement = renderMode === 'sketchy' ? element : null;
    this.cachePart = 0;

    // On the board, cards sit on it with a soft shadow (clean lines only:
    // a sketch's many strokes would each cast one)
    const card = renderMode === 'clean' && castsShadow(element, style);
    if (card) {
      // (Drawn white, it's a shadow in the dark theme: not a glow)
      ctx.shadowColor = this.darkMode
        ? withAlpha('#ffffff', 0.3)
        : withAlpha(CARD_SHADOW.color, CARD_SHADOW.opacity);
      ctx.shadowBlur = CARD_SHADOW.blur;
      ctx.shadowOffsetY = CARD_SHADOW.down;
    }

    switch (element.type) {
      case 'rectangle':
      case 'diamond':
      case 'triangle':
      case 'cylinder':
      case 'queue':
        this.renderShape(ctx, element, renderMode);
        break;
      case 'ellipse':
        this.renderEllipse(ctx, element, renderMode);
        break;
      case 'line':
      case 'arrow':
      case 'freedraw':
        this.renderLinear(ctx, element as LinearElement, renderMode);
        break;
      case 'text':
        this.renderText(ctx, element as TextElement);
        break;
      case 'portal': {
        const portal = element as PortalElement;
        const people = portalActiveUsers?.get(portal.targetDiagramId) ?? 0;
        renderPortal(ctx, portal, this.cardPen(ctx, portal, renderMode), people);
        break;
      }
      case 'image':
        this.renderImage(ctx, element as ImageElement);
        break;
      case 'frame':
        this.renderFrame(ctx, element, zoom);
        break;
      case 'table':
        this.renderTable(ctx, element, renderMode, style);
        break;
      default:
        this.renderShape(ctx, element, renderMode);
        break;
    }

    if (card) noShadow(ctx);
    this.renderIcon(ctx, element, renderMode);

    this.cacheElement = null;
    ctx.restore();
  }

  /** A frame: its area and its name above it, never sketched (it isn't part of the drawing). */
  private renderFrame(ctx: CanvasRenderingContext2D, frame: FrameElement, zoom: number): void {
    const { width, height, strokeStyle } = frame;
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, 2);
    this.fillClean(ctx, frame);
    // Never thinner than a pixel, so it's there on a whole map seen from afar
    if (frame.strokeWidth > 0) {
      this.applyCleanStroke(
        ctx,
        frame.strokeColor,
        Math.max(frame.strokeWidth, 1 / zoom),
        strokeStyle,
      );
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (!frame.name?.trim()) return;
    const { height: line, gap } = FRAME_TITLE;
    ctx.save();
    ctx.scale(1 / zoom, 1 / zoom);
    const room = width * zoom - frameLinkRoom(frame);
    drawName(ctx, nameText(frame), 0, -gap - line / 2, room, FRAME_NAME_WEIGHT);
    ctx.restore();
  }

  /**
   * A table: what's behind its cells, the lines between them and its edge,
   * then its words. Hand-drawn, only its lines are.
   */
  private renderTable(
    ctx: CanvasRenderingContext2D,
    table: TableElement,
    renderMode: RenderMode,
    style: CanvasStyle,
  ): void {
    const { strokeColor, strokeStyle, strokeWidth } = table;
    const { width, height } = tableLayout(table);
    const sketchy = renderMode === 'sketchy';
    const outline = () => {
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, sketchy ? 2 : TABLE.corner);
    };
    if (table.backgroundColor !== 'transparent') {
      // (Where the board's card casts its shadow from: the rest is clipped)
      outline();
      ctx.fillStyle = table.backgroundColor;
      ctx.fill();
    }
    ctx.shadowColor = 'transparent';
    ctx.save();
    outline();
    ctx.clip();
    for (const { fill, ...cell } of tableFills(table)) {
      if (fill === 'transparent' || fill === table.backgroundColor) continue;
      ctx.fillStyle = styleColor(fill, 'fill', style);
      ctx.fillRect(cell.x, cell.y, cell.width, cell.height);
    }
    ctx.restore();

    if (strokeWidth > 0) {
      const lines = tableLines(table);
      if (sketchy) {
        const options = (line = 0) => ({
          ...this.buildRoughOptions({ ...table, backgroundColor: 'transparent' }),
          seed: table.seed + line,
          // (A long straight line wanders far at a shape's roughness)
          roughness: Math.min(1, table.roughness),
          bowing: 0.5,
        });
        if (hasEdge(table)) {
          this.drawRoughShape(ctx, () =>
            this.roughCanvas.generator.rectangle(0, 0, width, height, options()),
          );
        }
        for (const { x1, y1, x2, y2, nth } of lines) {
          this.drawRoughShape(ctx, () =>
            this.roughCanvas.generator.line(x1, y1, x2, y2, options(nth + 1)),
          );
        }
      } else {
        this.applyCleanStroke(ctx, strokeColor, strokeWidth, strokeStyle);
        ctx.beginPath();
        for (const { x1, y1, x2, y2 } of lines) {
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
        }
        ctx.stroke();
        if (hasEdge(table)) {
          outline();
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
    }

    const { padX, padY } = cellSpace(table);
    for (const { cell, text } of writtenCells(table)) {
      const box = cellBox(table, cell);
      if (!box) continue;
      ctx.save();
      ctx.translate(box.x + padX, box.y + padY);
      this.renderText(ctx, this.dress(text, style));
      ctx.restore();
    }
  }

  /** Draws from a table's corner, turned with it. */
  private ontoPage(ctx: CanvasRenderingContext2D, table: MavisElement): void {
    const [halfWidth, halfHeight] = [table.width / 2, table.height / 2];
    ctx.translate(table.x + halfWidth, table.y + halfHeight);
    ctx.rotate(table.angle ?? 0);
    ctx.translate(-halfWidth, -halfHeight);
  }

  /** The cells picked in the selected table, and the one that typing goes into. */
  private renderPickedCells(
    ctx: CanvasRenderingContext2D,
    { table, range, active }: { table: TableElement; range: Bounds; active: Bounds },
    zoom: number,
  ): void {
    ctx.save();
    this.ontoPage(ctx, table);
    ctx.fillStyle = CanvasRenderer.ACCENT;
    ctx.globalAlpha = 0.1;
    if (range.width > active.width || range.height > active.height) {
      ctx.fillRect(range.x, range.y, range.width, range.height);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = CanvasRenderer.ACCENT;
    ctx.lineWidth = 1 / zoom;
    ctx.strokeRect(range.x, range.y, range.width, range.height);
    ctx.lineWidth = 2 / zoom;
    ctx.strokeRect(active.x, active.y, active.width, active.height);
    ctx.restore();
  }

  /**
   * The cells a teammate has picked, tinted: where they are on the canvas, as
   * the table's turned. Null once they're gone from it.
   */
  private remoteCells(
    ctx: CanvasRenderingContext2D,
    table: TableElement,
    { from, to, whole }: CellSelection,
    color: string,
  ): (Bounds & { angle: number }) | null {
    const range = (whole ? trackRange : cellRange)(table, from, to);
    const box = rangeBox(table, range);
    if (!box) return null;
    if (range.rows.length > 1 || range.columns.length > 1) {
      ctx.save();
      this.ontoPage(ctx, table);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.1;
      ctx.fillRect(box.x, box.y, box.width, box.height);
      ctx.restore();
    }
    return { ...placedOn(table, box), angle: table.angle };
  }

  /** The frame a drag would drop into: its edge lit, its area faintly. */
  private renderFrameTarget(
    ctx: CanvasRenderingContext2D,
    frame: MavisElement,
    zoom: number,
  ): void {
    ctx.save();
    ctx.fillStyle = CanvasRenderer.ACCENT;
    ctx.globalAlpha = 0.06;
    ctx.fillRect(frame.x, frame.y, frame.width, frame.height);
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = CanvasRenderer.ACCENT;
    ctx.lineWidth = 2 / zoom;
    ctx.strokeRect(frame.x, frame.y, frame.width, frame.height);
    ctx.restore();
  }

  /** Icons as Path2D, made once per icon. */
  private iconPaths = new Map<string, Path2D[]>();
  /** Where shapes' icons go: worked out once for a shape and the label in it. */
  private iconSpots = new WeakMap<
    MavisElement,
    { label: TextElement | null; at: IconPlacement | null }
  >();

  /** The shape's icon: on a tile beside its label, on its lid, or above the label. */
  private renderIcon(
    ctx: CanvasRenderingContext2D,
    element: MavisElement,
    renderMode: RenderMode,
  ): void {
    if (element.type === 'text' || element.type === 'portal' || LINEAR.has(element.type)) return;
    const icon = iconOf(element);
    if (!icon) return;
    const label = this.labelIn(element);
    let spot = this.iconSpots.get(element);
    if (!spot || spot.label !== label) {
      const words = label && this.wordsIn(ctx, element, label);
      spot = { label, at: iconPlacement(element, words) };
      this.iconSpots.set(element, spot);
    }
    const { at } = spot;
    if (!at) return;
    if (at.tile) this.renderTile(ctx, element, at.tile, icon, renderMode);
    else this.drawIcon(ctx, icon, at, element.strokeColor);
  }

  /** The label in a shape, if it has one with words in it. */
  private labelIn(element: MavisElement): TextElement | null {
    for (const { id, type } of element.boundElements ?? []) {
      const label = type === 'text' ? this.elementsMap.get(id) : undefined;
      if (label?.type === 'text' && !label.isDeleted && (label as TextElement).text) {
        return label as TextElement;
      }
    }
    return null;
  }

  /** Where a label's words are, in its shape's own coordinates. */
  private wordsIn(ctx: CanvasRenderingContext2D, element: MavisElement, label: TextElement): Box {
    const lines = this.textLines(ctx, label, textRuns(label), label.width || Infinity);
    const height = lines.length * label.fontSize * label.lineHeight;
    return wordsBox(element, label, { width: linesWidth(lines), height });
  }

  /** An icon on its tile, filled with the shape's outline colour. */
  private renderTile(
    ctx: CanvasRenderingContext2D,
    element: MavisElement,
    tile: Tile,
    icon: string,
    renderMode: RenderMode,
  ): void {
    const { strokeColor } = element;
    ctx.fillStyle = strokeColor;
    if (renderMode === 'sketchy') {
      // Not kept with the shape's own drawing: it moves when the label changes
      const kept = this.cacheElement;
      this.cacheElement = null;
      this.drawRoughShape(ctx, () =>
        this.roughCanvas.generator.path(tilePath(tile), this.solidFace(element)),
      );
      this.cacheElement = kept;
    } else {
      ctx.fill(new Path2D(tilePath(tile)));
    }
    this.drawIcon(ctx, icon, onTile(tile), inkOn(strokeColor));
  }

  private drawIcon(
    ctx: CanvasRenderingContext2D,
    icon: string,
    at: { x: number; y: number; size: number },
    ink: string,
  ): void {
    let paths = this.iconPaths.get(icon);
    if (!paths) {
      paths = (iconById(icon)?.paths ?? []).map((d) => new Path2D(d));
      this.iconPaths.set(icon, paths);
    }
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.scale(at.size / 24, at.size / 24);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    for (const path of paths) ctx.stroke(path);
    ctx.restore();
  }

  /** How rough.js fills a small solid face (a tile, a dot): with care, or it'd be a blot. */
  private solidFace(element: MavisElement): Record<string, unknown> {
    return {
      seed: element.seed,
      stroke: 'none',
      fill: element.strokeColor,
      fillStyle: 'solid',
      roughness: Math.min(STEADY_HAND, element.roughness),
      preserveVertices: true,
    };
  }

  // ---------------------------------------------------------------------------
  // Shape renderers — Sketchy (Rough.js) & Clean (Path2D)
  // ---------------------------------------------------------------------------

  /** A box, or a shape drawn from paths. */
  private renderShape(
    ctx: CanvasRenderingContext2D,
    element: MavisElement,
    renderMode: RenderMode,
  ): void {
    const paths = shapePaths(element);
    if (paths) {
      this.renderPaths(ctx, element, paths, renderMode);
      return;
    }
    const { width, height, strokeColor, strokeWidth, strokeStyle } = element;
    const roundness = (element as RectangleElement).roundness ?? 0;

    if (renderMode === 'sketchy') {
      this.drawRoughShape(ctx, () => {
        const options = this.buildRoughOptions(element);
        const { generator } = this.roughCanvas;
        return roundness > 0
          ? generator.path(roundRect(0, 0, width, height, roundness), options)
          : generator.rectangle(0, 0, width, height, options);
      });
    } else {
      this.applyCleanStroke(ctx, strokeColor, strokeWidth, strokeStyle);

      if (roundness > 0) {
        // Use roundRect for rounded corners
        ctx.beginPath();
        ctx.roundRect(0, 0, width, height, roundness);
      } else {
        ctx.beginPath();
        ctx.rect(0, 0, width, height);
      }

      this.fillClean(ctx, element);
      if (strokeWidth > 0) {
        ctx.stroke();
      }
    }
  }

  private renderEllipse(
    ctx: CanvasRenderingContext2D,
    element: MavisElement,
    renderMode: RenderMode,
  ): void {
    const { width, height, strokeColor, strokeWidth, strokeStyle } = element;

    if (renderMode === 'sketchy') {
      this.drawRoughShape(ctx, () => {
        const options = this.buildRoughOptions(element);
        // Rough.js ellipse is centered at (cx, cy) with width and height
        return this.roughCanvas.generator.ellipse(
          width / 2,
          height / 2,
          width,
          height,
          options,
        );
      });
    } else {
      this.applyCleanStroke(ctx, strokeColor, strokeWidth, strokeStyle);

      ctx.beginPath();
      ctx.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);

      this.fillClean(ctx, element);
      if (strokeWidth > 0) {
        ctx.stroke();
      }
    }
  }

  /** Shapes' paths, made once for each (elements are never changed in place). */
  private drawnPaths = new WeakMap<MavisElement, DrawnPaths>();

  /**
   * A shape drawn from paths (a pattern, a database, a diamond): its fill,
   * the faces a shade darker (a lid, a fold) for depth and the solid ones (a
   * tile, a browser's bar), its outline over them, its inner lines, lighter,
   * and whole even when the outline is dashed, and what's on the solid faces.
   */
  private renderPaths(
    ctx: CanvasRenderingContext2D,
    element: MavisElement,
    paths: StencilPaths,
    renderMode: RenderMode,
  ): void {
    const { strokeColor, fillStyle, strokeWidth, strokeStyle } = element;
    const { body, open, details, shade = [], solid = [] } = paths;
    const tone = shadeOf(element);
    let drawn = this.drawnPaths.get(element);
    if (!drawn) {
      const made = (ds: string[] = []) => ds.map((d) => new Path2D(d));
      drawn = {
        body: new Path2D(body),
        open: open ? new Path2D(open) : null,
        details: made(details),
        shade: made(shade),
        solid: made(solid),
        glyph: made(paths.glyph),
        spots: made(paths.spots),
      };
      this.drawnPaths.set(element, drawn);
    }
    if (renderMode === 'sketchy') {
      const { generator } = this.roughCanvas;
      if (body) {
        this.drawRoughShape(ctx, () => generator.path(body, this.buildRoughOptions(element)));
      }
      if (open) {
        this.drawRoughShape(ctx, () => {
          const options = this.buildRoughOptions(element);
          delete options.fill;
          delete options.fillStyle;
          return generator.path(open, options);
        });
      }
      for (const d of shade) {
        this.drawRoughShape(ctx, () => {
          const options = this.buildRoughOptions(element);
          options.stroke = 'none';
          options.fill = tone.color;
          options.fillStyle = fillStyle === 'none' ? 'hachure' : fillStyle;
          // A light hatch (its few strokes need more than a wash does) where it has no fill
          if (tone.opacity < 1) {
            options.fill = withAlpha(tone.color, fillStyle === 'solid' ? tone.opacity : 0.45);
          }
          return generator.path(d, options);
        });
      }
      for (const d of solid) {
        this.drawRoughShape(ctx, () => generator.path(d, this.solidFace(element)));
      }
      for (const d of details) {
        this.drawRoughShape(ctx, () => {
          const options = this.buildRoughOptions(element);
          delete options.fill;
          delete options.fillStyle;
          delete options.strokeLineDash;
          options.strokeWidth = detailWidth(strokeWidth);
          options.roughness = Math.min(DETAIL_HAND, element.roughness);
          return generator.path(d, options);
        });
      }
    } else {
      this.fillClean(ctx, element, drawn.body);
      noShadow(ctx);
      if (drawn.shade.length > 0) {
        ctx.save();
        ctx.globalAlpha *= tone.opacity;
        ctx.fillStyle = tone.color;
        for (const path of drawn.shade) ctx.fill(path);
        ctx.restore();
      }
      ctx.fillStyle = strokeColor;
      for (const path of drawn.solid) ctx.fill(path);
      if (strokeWidth > 0) {
        this.applyCleanStroke(ctx, strokeColor, strokeWidth, strokeStyle);
        ctx.stroke(drawn.body);
        if (drawn.open) ctx.stroke(drawn.open);
        ctx.setLineDash([]);
        ctx.lineWidth = detailWidth(strokeWidth);
        for (const path of drawn.details) ctx.stroke(path);
      }
    }
    if (drawn.glyph.length + drawn.spots.length === 0) return;
    const ink = inkOn(strokeColor);
    ctx.fillStyle = ink;
    for (const path of drawn.spots) ctx.fill(path);
    ctx.setLineDash([]);
    ctx.strokeStyle = ink;
    ctx.lineWidth = paths.glyphWidth ?? 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const path of drawn.glyph) ctx.stroke(path);
  }

  /** What draws a nested system's card, clean or by hand. */
  private cardPen(
    ctx: CanvasRenderingContext2D,
    element: MavisElement,
    renderMode: RenderMode,
  ): CardPen {
    const { strokeColor, strokeWidth, strokeStyle } = element;
    return {
      sheet: (d, fill) => {
        if (renderMode === 'sketchy') {
          this.drawRoughShape(ctx, () =>
            this.roughCanvas.generator.path(d, {
              ...this.buildRoughOptions(element),
              fill,
              fillStyle: 'solid',
            }),
          );
          return;
        }
        const path = new Path2D(d);
        ctx.fillStyle = fill;
        ctx.fill(path);
        noShadow(ctx);
        if (strokeWidth <= 0) return;
        this.applyCleanStroke(ctx, strokeColor, strokeWidth, strokeStyle);
        ctx.stroke(path);
      },
      tile: (tile, icon) => this.renderTile(ctx, element, tile, icon, renderMode),
    };
  }

  private renderLinear(
    ctx: CanvasRenderingContext2D,
    element: LinearElement,
    renderMode: RenderMode,
  ): void {
    const { points, strokeColor, strokeWidth, strokeStyle, type, routingMode } = element;

    if (!points || points.length < 2) return;

    // Choose rendering based on routing mode
    if (type === 'freedraw') {
      this.renderFreedraw(ctx, element, renderMode);
    } else if (routingMode === 'curved') {
      this.renderCurvedLine(ctx, element, renderMode);
    } else if (routingMode === 'elbow') {
      this.renderElbowLine(ctx, element, renderMode);
    } else {
      this.renderStraightLine(ctx, element, renderMode);
    }

    // Draw arrowheads for arrow elements
    if (type === 'arrow') {
      this.renderArrowheads(ctx, element);
    }
  }

  private renderStraightLine(
    ctx: CanvasRenderingContext2D,
    element: LinearElement,
    renderMode: RenderMode,
  ): void {
    const { points, strokeColor, strokeWidth, strokeStyle } = element;

    if (renderMode === 'sketchy') {
      this.drawRoughShape(ctx, () => {
        const options = this.buildRoughOptions(element);
        delete options.fill;
        delete options.fillStyle;
        return this.roughCanvas.generator.linearPath(
          points as [number, number][],
          options,
        );
      });
    } else {
      this.applyCleanStroke(ctx, strokeColor, strokeWidth, strokeStyle);

      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i][0], points[i][1]);
      }
      ctx.stroke();
    }
  }

  /** A curved connector's stretches, as drawn. */
  private curveOf(element: LinearElement): CurveSegment[] {
    return curveSegments(element, (id) => this.elementsMap.get(id));
  }

  private renderCurvedLine(
    ctx: CanvasRenderingContext2D,
    element: LinearElement,
    renderMode: RenderMode,
  ): void {
    const { points, strokeColor, strokeWidth, strokeStyle } = element;

    if (points.length < 2) return;

    const path = curvePath(points[0], this.curveOf(element));
    if (renderMode === 'sketchy') {
      this.drawRoughShape(ctx, () => {
        const options = this.buildRoughOptions(element);
        delete options.fill;
        delete options.fillStyle;
        return this.roughCanvas.generator.path(path, options);
      });
    } else {
      this.applyCleanStroke(ctx, strokeColor, strokeWidth, strokeStyle);
      ctx.stroke(new Path2D(path));
    }
  }

  private renderElbowLine(
    ctx: CanvasRenderingContext2D,
    element: LinearElement,
    renderMode: RenderMode,
  ): void {
    const { points, strokeColor, strokeWidth, strokeStyle } = element;

    if (points.length < 2) return;

    // Calculate elbow routing with anchor-aware directions
    const elbowPoints = this.getElbowPointsForElement(element);

    if (renderMode === 'sketchy') {
      this.drawRoughShape(ctx, () => {
        const options = this.buildRoughOptions(element);
        delete options.fill;
        delete options.fillStyle;
        return this.roughCanvas.generator.linearPath(elbowPoints, options);
      });
    } else {
      this.applyCleanStroke(ctx, strokeColor, strokeWidth, strokeStyle);

      ctx.beginPath();
      ctx.moveTo(elbowPoints[0][0], elbowPoints[0][1]);
      for (let i = 1; i < elbowPoints.length; i++) {
        ctx.lineTo(elbowPoints[i][0], elbowPoints[i][1]);
      }
      ctx.stroke();
    }
  }

  /**
   * An elbow connector's route in element-local points (shared with hit
   * testing, and cached there per connector and the shapes it joins).
   */
  private getElbowPointsForElement(element: LinearElement): [number, number][] {
    return computeElbowPoints(element, this.elementsMap);
  }

  private renderFreedraw(
    ctx: CanvasRenderingContext2D,
    element: LinearElement,
    renderMode: RenderMode,
  ): void {
    const { points, strokeColor, strokeWidth, strokeStyle } = element;

    if (renderMode === 'sketchy') {
      this.drawRoughShape(ctx, () => {
        const options = this.buildRoughOptions(element);
        delete options.fill;
        delete options.fillStyle;

        if (points.length > 2) {
          return this.roughCanvas.generator.curve(
            points as [number, number][],
            options,
          );
        } else {
          return this.roughCanvas.generator.linearPath(
            points as [number, number][],
            options,
          );
        }
      });
    } else {
      this.applyCleanStroke(ctx, strokeColor, strokeWidth, strokeStyle);

      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);

      if (points.length > 2) {
        // Smooth curve through freedraw points using quadratic bezier
        for (let i = 1; i < points.length - 1; i++) {
          const midX = (points[i][0] + points[i + 1][0]) / 2;
          const midY = (points[i][1] + points[i + 1][1]) / 2;
          ctx.quadraticCurveTo(points[i][0], points[i][1], midX, midY);
        }
        // Final segment to last point
        const last = points[points.length - 1];
        ctx.lineTo(last[0], last[1]);
      } else {
        // Straight line segments
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i][0], points[i][1]);
        }
      }

      ctx.stroke();
    }
  }

  private renderArrowheads(ctx: CanvasRenderingContext2D, element: LinearElement): void {
    const { points, strokeColor, strokeWidth, routingMode } = element;
    const route = routingMode === 'elbow' ? this.getElbowPointsForElement(element) : points;
    const ends = routeEnds(route, routingMode === 'curved' ? this.curveOf(element) : []);
    if (!ends) return;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = strokeWidth;
    ctx.setLineDash([]);
    for (const [kind, { tip, angle }] of [
      [element.endArrowhead, ends.end],
      [element.startArrowhead, ends.start],
    ] as const) {
      for (const { d, fill } of arrowheadParts(kind, tip, angle, strokeWidth)) {
        const path = new Path2D(d);
        if (fill) {
          // The page's colour: the line stops at an open head
          ctx.fillStyle =
            fill === 'ink' ? strokeColor : CANVAS_BACKGROUND[this.canvasStyle].background;
          ctx.fill(path);
        }
        ctx.stroke(path);
      }
    }
  }

  private renderText(
    ctx: CanvasRenderingContext2D,
    element: TextElement,
  ): void {
    const {
      text,
      fontSize,
      fontFamily,
      strokeColor,
      width,
      height,
      lineHeight,
      containerId,
    } = element;

    if (!text) return;

    ctx.fillStyle = strokeColor;
    ctx.textBaseline = 'alphabetic';

    // Text in a shape, or free text given a width, wraps within it
    const wraps = !!width && (!!containerId || element.autoResize === false);
    const runs = textRuns(element);
    const lines = this.textLines(ctx, element, runs, wraps ? width : Infinity);
    const lineHeightPx = fontSize * lineHeight;

    // Compute vertical starting position based on verticalAlign
    const totalTextHeight = lines.length * lineHeightPx;
    let startY: number;
    switch (element.verticalAlign) {
      case 'middle':
        startY = (height - totalTextHeight) / 2;
        break;
      case 'bottom':
        startY = height - totalTextHeight;
        break;
      case 'top':
      default:
        startY = 0;
    }

    ctx.font = cssFont(fontSize, fontFamily);
    const baseline = baselineInLine(ctx, fontSize, lineHeightPx);
    this.drawLines(ctx, element, runs, lines, 0, startY + baseline, width);
  }

  /** Draw laid-out text in a box `width` wide from `x`, its first baseline at `y`. */
  private drawLines(
    ctx: CanvasRenderingContext2D,
    label: TextElement,
    runs: TextRun[],
    lines: TextLine[],
    x: number,
    y: number,
    width: number,
  ): void {
    const { text, fontSize, fontFamily, textAlign } = label;
    const lineHeightPx = fontSize * label.lineHeight;
    const align = textAlign === 'center' || textAlign === 'right' ? textAlign : 'left';
    // Words in one format, not in a list: the canvas aligns the line itself
    const { underline, strike, code, color, highlight, link } = formatOf(runs[0]);
    const drawn = underline || strike || code || color || highlight || link;
    if (runs.length <= 1 && !drawn && lines.every((l) => l.list === null)) {
      ctx.font = cssFont(fontSize, fontFamily, formatOf(runs[0]));
      ctx.textAlign = align;
      const at = align === 'center' ? x + width / 2 : align === 'right' ? x + width : x;
      lines.forEach((l, i) => ctx.fillText(text.slice(l.from, l.to), at, y + i * lineHeightPx));
      return;
    }
    ctx.textAlign = 'left';
    const offsets = lineOffsets(lines, width, align);
    lines.forEach((l, i) => {
      let at = x + offsets[i];
      for (const part of sliceRuns(runs, l.from, l.to)) {
        const format = formatOf(part);
        ctx.font = cssFont(fontSize, fontFamily, format);
        const partWidth = ctx.measureText(part.text).width;
        drawWords(ctx, part.text, format, at, y + i * lineHeightPx, partWidth, fontSize);
        at += partWidth;
      }
    });
  }

  /**
   * Draw a connector's label centred on the route's visual midpoint, on a
   * knockout so the line doesn't strike through the text.
   */
  private renderConnectorLabel(
    ctx: CanvasRenderingContext2D,
    label: TextElement,
    connector: LinearElement,
    style: CanvasStyle,
  ): void {
    if (!label.text) return;
    const mid = this.connectorMidpoint(connector);
    const lineHeightPx = label.fontSize * label.lineHeight;

    ctx.save();
    // Wrapped at a width, as edited and exported, rather than one long line
    const runs = textRuns(label);
    const lines = this.textLines(ctx, label, runs, connectorLabelRoom(connector));
    ctx.globalAlpha = label.opacity / 100;
    const width = linesWidth(lines);
    const height = lines.length * lineHeightPx;

    const back = connectorLabelBackdrop(connector, { width, height }, mid, this.elementsMap);
    // Of the colour it's on, not to show; none over the edge of a box, off its line
    const { color, torn } = labelPaper(this.papersIn(style), connector.id, back);
    if (!torn || !connector.labelOffset) {
      ctx.fillStyle = color ?? CANVAS_BACKGROUND[style].background;
      ctx.beginPath();
      ctx.roundRect(back.x, back.y, back.width, back.height, 4);
      ctx.fill();
    }

    ctx.fillStyle = label.strokeColor;
    ctx.textBaseline = 'alphabetic';
    ctx.font = cssFont(label.fontSize, label.fontFamily);
    const baseline = baselineInLine(ctx, label.fontSize, lineHeightPx);
    const top = mid.y - height / 2 + baseline;
    this.drawLines(ctx, label, runs, lines, mid.x - width / 2, top, width);
    ctx.restore();
  }

  /** What connectors' labels are written on, as this style draws it. */
  private papersIn(style: CanvasStyle): Papers {
    const known = this.papers;
    if (known?.of === this.elementsMap && known.style === style) return known.papers;
    const papers = papersOf(
      Array.from(this.elementsMap.values(), (el) => (isCovering(el) ? this.dress(el, style) : el)),
    );
    this.papers = { of: this.elementsMap, style, papers };
    return papers;
  }

  /** Where a connector's label is drawn (elbow and curved routes included). */
  private connectorMidpoint(el: LinearElement): Point {
    return connectorLabelPoint(el, this.elementsMap);
  }

  /** Laid-out label lines by font, width and words: measuring every frame was most of a pan. */
  private wrapCache = new Map<string, TextLine[]>();

  /** Fonts changed (a web font finished loading): widths, and what they place, are stale. */
  clearTextLayoutCache(): void {
    this.wrapCache.clear();
    this.iconSpots = new WeakMap();
  }

  private textLines(
    ctx: CanvasRenderingContext2D,
    label: TextElement,
    runs: TextRun[],
    maxWidth: LineRoom,
  ): TextLine[] {
    const { text, fontSize, fontFamily } = label;
    const look = runs.map(
      (r) => `${r.text.length}${r.bold ? 'b' : ''}${r.italic ? 'i' : ''}${r.code ? 'c' : ''}`,
    );
    const wide = typeof maxWidth === 'number' ? maxWidth : `${maxWidth.width}+${maxWidth.word}`;
    const cacheKey = `${fontSize}|${fontFamily}|${wide}|${look.join()}\u0000${text}`;
    const cached = this.wrapCache.get(cacheKey);
    if (cached) return cached;
    const measure = measureRuns(runs, (s, format) => {
      ctx.font = cssFont(fontSize, fontFamily, format);
      return ctx.measureText(s).width;
    });
    const lines = layoutLines(text, maxWidth, measure);
    if (this.wrapCache.size >= 10_000) this.wrapCache.clear();
    this.wrapCache.set(cacheKey, lines);
    return lines;
  }

  /**
   * Render an image element on the canvas.
   */
  private renderImage(
    ctx: CanvasRenderingContext2D,
    element: ImageElement,
  ): void {
    const { width, height, imageUrl, strokeColor, strokeWidth } = element;

    if (!imageUrl) {
      // Placeholder rectangle if no image loaded
      ctx.save();
      ctx.strokeStyle = strokeColor || '#999999';
      ctx.lineWidth = strokeWidth || 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(0, 0, width, height);

      // Draw X
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(width, height);
      ctx.moveTo(width, 0);
      ctx.lineTo(0, height);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }

    // Try to get from cache or create new image
    let img = this.imageCache.get(imageUrl);
    if (!img) {
      img = new Image();
      img.src = imageUrl;
      this.imageCache.set(imageUrl, img);

      // Trigger redraw when image loads
      img.onload = () => {
        this.needsStaticRedraw = true;
        // It may be in a cached bitmap: draw everything again
        this.needsFullStaticRedraw = true;
        this.wake();
      };
    }

    if (img.complete && img.naturalWidth > 0) {
      if (this.darkMode) {
        // Inverted here, inverted back by the dark theme: a photo stays a photo
        ctx.save();
        ctx.filter = 'invert(100%) hue-rotate(180deg)';
        ctx.drawImage(img, 0, 0, width, height);
        ctx.restore();
      } else {
        ctx.drawImage(img, 0, 0, width, height);
      }
    } else {
      // Draw placeholder while loading
      ctx.save();
      ctx.fillStyle = '#f0f0f0';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#cccccc';
      ctx.lineWidth = 1;
      ctx.strokeRect(0, 0, width, height);
      ctx.fillStyle = '#999999';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Loading...', width / 2, height / 2);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Smart Guides rendering
  // ---------------------------------------------------------------------------

  /**
   * Alignment guides: a thin line through every aligned shape with a small
   * cross on each aligned point (Excalidraw). Equal spacing: the matching
   * gaps with end ticks and their distance (Figma, Miro).
   */
  private renderSmartGuides(
    ctx: CanvasRenderingContext2D,
    guides: SmartGuide[],
  ): void {
    const zoom = this.viewport.getViewport().zoom;
    const px = 1 / zoom;
    const cross = 3 * px;
    const tick = 4 * px;

    ctx.save();
    ctx.strokeStyle = CanvasRenderer.SMART_GUIDE_COLOR;
    ctx.fillStyle = CanvasRenderer.SMART_GUIDE_COLOR;
    ctx.lineWidth = px;
    ctx.setLineDash([]);

    for (const guide of guides) {
      ctx.beginPath();
      if (guide.kind === 'align') {
        if (guide.axis === 'x') {
          ctx.moveTo(guide.position, guide.start);
          ctx.lineTo(guide.position, guide.end);
        } else {
          ctx.moveTo(guide.start, guide.position);
          ctx.lineTo(guide.end, guide.position);
        }
        for (const m of guide.marks) {
          ctx.moveTo(m.x - cross, m.y - cross);
          ctx.lineTo(m.x + cross, m.y + cross);
          ctx.moveTo(m.x + cross, m.y - cross);
          ctx.lineTo(m.x - cross, m.y + cross);
        }
        ctx.stroke();
        continue;
      }

      for (const seg of guide.segments) {
        if (guide.axis === 'x') {
          ctx.moveTo(seg.from, seg.at);
          ctx.lineTo(seg.to, seg.at);
          ctx.moveTo(seg.from, seg.at - tick);
          ctx.lineTo(seg.from, seg.at + tick);
          ctx.moveTo(seg.to, seg.at - tick);
          ctx.lineTo(seg.to, seg.at + tick);
        } else {
          ctx.moveTo(seg.at, seg.from);
          ctx.lineTo(seg.at, seg.to);
          ctx.moveTo(seg.at - tick, seg.from);
          ctx.lineTo(seg.at + tick, seg.from);
          ctx.moveTo(seg.at - tick, seg.to);
          ctx.lineTo(seg.at + tick, seg.to);
        }
      }
      ctx.stroke();

      // Distance pill on each gap
      const label = `${Math.round(guide.length)}`;
      ctx.font = `${11 * px}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const w = ctx.measureText(label).width + 8 * px;
      const h = 14 * px;
      for (const seg of guide.segments) {
        const mid = (seg.from + seg.to) / 2;
        const cx = guide.axis === 'x' ? mid : seg.at;
        const cy = guide.axis === 'x' ? seg.at : mid;
        ctx.fillStyle = CanvasRenderer.SMART_GUIDE_COLOR;
        ctx.beginPath();
        ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 3 * px);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, cx, cy + 0.5 * px);
      }
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Rough.js helpers
  // ---------------------------------------------------------------------------

  /**
   * Build rough.js options from an element's style properties.
   */
  private buildRoughOptions(element: MavisElement): Record<string, unknown> {
    const options: Record<string, unknown> = {
      // No outline at all, not a hairline (a sticky note)
      stroke: element.strokeWidth > 0 ? element.strokeColor : 'none',
      strokeWidth: element.strokeWidth,
      roughness: element.roughness,
      seed: element.seed,
      // Its lines wander between corners, and meet at them
      preserveVertices: true,
    };

    // Fill
    if (element.backgroundColor !== 'transparent' && element.fillStyle !== 'none') {
      options.fill = element.backgroundColor;
      options.fillStyle = element.fillStyle; // 'hachure', 'solid', 'cross-hatch'
    }

    // Stroke dash
    if (element.strokeStyle === 'dashed') {
      options.strokeLineDash = [8, 4];
    } else if (element.strokeStyle === 'dotted') {
      options.strokeLineDash = [2, 4];
    }

    return options;
  }

  /**
   * Draw a rough.js drawable on an arbitrary canvas context.
   *
   * Rough.js's `RoughCanvas.draw()` always draws on its own internal context,
   * but we need to draw on whichever context is current (could be the
   * interactive canvas for previews). We use the generator to create the
   * drawable, then render the operation sets manually onto our context.
   */
  private drawRoughShape(
    ctx: CanvasRenderingContext2D,
    createDrawable: () => Drawable,
  ): void {
    let drawable: Drawable;
    const cacheFor = this.cacheElement;
    if (cacheFor) {
      const part = this.cachePart++;
      let parts = this.roughCache.get(cacheFor);
      if (!parts) {
        parts = [];
        this.roughCache.set(cacheFor, parts);
      }
      drawable = parts[part] ?? (parts[part] = createDrawable());
    } else {
      drawable = createDrawable();
    }

    // On the static canvas (or one of its bitmaps), RoughCanvas.draw()
    // gives the best quality
    const roughCanvas = ctx === this.staticCtx ? this.roughCanvas : this.roughByCtx.get(ctx);
    if (roughCanvas) {
      roughCanvas.draw(drawable);
      return;
    }

    // For other contexts (interactive canvas), render the drawable manually
    // by converting it to path info and drawing those paths.
    const pathInfos = this.roughCanvas.generator.toPaths(drawable);
    for (const pathInfo of pathInfos) {
      ctx.save();
      const path = new Path2D(pathInfo.d);
      if (pathInfo.fill) {
        ctx.fillStyle = pathInfo.fill;
        ctx.fill(path);
      }
      ctx.strokeStyle = pathInfo.stroke;
      ctx.lineWidth = pathInfo.strokeWidth;
      ctx.stroke(path);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Clean-mode stroke helpers
  // ---------------------------------------------------------------------------

  /**
   * A shape's fill in the clean look: solid, or lines of its colour across
   * it, one way for hachure and both ways for cross-hatch (as hand-drawn
   * shapes have, Excalidraw at any sloppiness), kept inside its outline:
   * `outline`, or the path just traced (which stays traced for its stroke).
   */
  private fillClean(ctx: CanvasRenderingContext2D, element: MavisElement, outline?: Path2D): void {
    const { backgroundColor, fillStyle, width, height, strokeWidth } = element;
    if (backgroundColor === 'transparent' || fillStyle === 'none') return;
    ctx.fillStyle = backgroundColor;
    if (fillStyle !== 'hachure' && fillStyle !== 'cross-hatch') {
      if (outline) ctx.fill(outline);
      else ctx.fill();
      return;
    }
    const gap = Math.max(6, strokeWidth * 4);
    const lines = new Path2D();
    for (let c = -height; c < width; c += gap) {
      lines.moveTo(c, height);
      lines.lineTo(c + height, 0);
      if (fillStyle === 'cross-hatch') {
        lines.moveTo(c, 0);
        lines.lineTo(c + height, height);
      }
    }
    ctx.save();
    if (outline) ctx.clip(outline);
    else ctx.clip();
    ctx.setLineDash([]);
    ctx.strokeStyle = backgroundColor;
    ctx.lineWidth = Math.max(1, strokeWidth / 2);
    ctx.stroke(lines);
    ctx.restore();
  }

  private applyCleanStroke(
    ctx: CanvasRenderingContext2D,
    strokeColor: string,
    strokeWidth: number,
    strokeStyle: string,
  ): void {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = strokeWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (strokeStyle === 'dashed') {
      ctx.setLineDash([8, 4]);
    } else if (strokeStyle === 'dotted') {
      ctx.setLineDash([2, 4]);
    } else {
      ctx.setLineDash([]);
    }
  }

  // ---------------------------------------------------------------------------
  // Selection / interaction overlays
  // ---------------------------------------------------------------------------

  /** The selection's frame: a thin solid line just outside it (Figma, Miro). */
  renderSelectionBox(ctx: CanvasRenderingContext2D, bounds: Bounds): void {
    const { zoom } = this.viewport.getViewport();
    const padding = SELECTION_PADDING_PX / zoom;
    ctx.save();
    ctx.strokeStyle = CanvasRenderer.ACCENT;
    ctx.lineWidth = 1.25 / zoom;
    ctx.strokeRect(
      bounds.x - padding,
      bounds.y - padding,
      bounds.width + padding * 2,
      bounds.height + padding * 2,
    );
    ctx.restore();
  }

  /** Each selected element's own edge, faint, within a frame around several. */
  private renderMembers(ctx: CanvasRenderingContext2D, selected: MavisElement[]): void {
    const { zoom } = this.viewport.getViewport();
    ctx.save();
    ctx.strokeStyle = CanvasRenderer.ACCENT;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1 / zoom;
    for (const el of selected) {
      // (A connector shows its own handles; a label is in its shape)
      if ('points' in el && el.type !== 'freedraw') continue;
      if (el.type === 'text' && el.containerId) continue;
      ctx.save();
      if (el.angle) {
        ctx.translate(el.x + el.width / 2, el.y + el.height / 2);
        ctx.rotate(el.angle);
        ctx.translate(-(el.x + el.width / 2), -(el.y + el.height / 2));
      }
      ctx.strokeRect(el.x, el.y, el.width, el.height);
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * A handle at each corner to resize by (one, on something tiny). The sides
   * resize too, anywhere along them, without a handle: the pointer says so.
   */
  renderResizeHandles(ctx: CanvasRenderingContext2D, bounds: Bounds): void {
    const { zoom } = this.viewport.getViewport();
    const padding = SELECTION_PADDING_PX / zoom;
    const size = CanvasRenderer.HANDLE_SIZE / zoom;
    const left = bounds.x - padding;
    const top = bounds.y - padding;
    const right = bounds.x + bounds.width + padding;
    const bottom = bounds.y + bounds.height + padding;
    const shown = shownResizeHandles(bounds, zoom);
    const corners = [
      ['top-left', left, top],
      ['top-right', right, top],
      ['bottom-right', right, bottom],
      ['bottom-left', left, bottom],
    ] as const;

    ctx.save();
    ctx.fillStyle = CanvasRenderer.HANDLE_FILL;
    ctx.strokeStyle = CanvasRenderer.ACCENT;
    ctx.lineWidth = 1.25 / zoom;
    for (const [name, x, y] of corners) {
      if (!shown.includes(name)) continue;
      ctx.beginPath();
      ctx.roundRect(x - size / 2, y - size / 2, size, size, 2.5 / zoom);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * The rotation handle: a turning arrow on a small white disc, off the
   * frame's bottom-left corner. Hit-tested by `hitTestTransformHandle`.
   */
  renderRotationHandle(ctx: CanvasRenderingContext2D, frame: SelectionFrame): void {
    const { zoom } = this.viewport.getViewport();
    const { x, y } = rotationHandleCenter(frame, zoom);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 / zoom, 1 / zoom);
    ctx.fillStyle = CanvasRenderer.HANDLE_FILL;
    ctx.shadowColor = 'rgba(16, 24, 40, 0.18)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    ctx.beginPath();
    ctx.arc(0, 0, ROTATION_HANDLE_RADIUS_PX, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    // Three quarters of a turn, with an arrowhead where it ends
    ctx.strokeStyle = CanvasRenderer.ACCENT;
    ctx.fillStyle = CanvasRenderer.ACCENT;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 4, -Math.PI * 0.35, Math.PI * 1.15);
    ctx.stroke();
    const end = Math.PI * 1.15;
    ctx.translate(4 * Math.cos(end), 4 * Math.sin(end));
    ctx.rotate(end + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(3.4, 0);
    ctx.lineTo(-0.6, -2.7);
    ctx.lineTo(-0.6, 2.7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** A size or an angle under what it's of, while it changes: a small filled tag. */
  private renderMeasure(ctx: CanvasRenderingContext2D, bounds: Bounds, text: string): void {
    const { zoom } = this.viewport.getViewport();
    ctx.save();
    ctx.translate(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height + (SELECTION_PADDING_PX + 10) / zoom,
    );
    ctx.scale(1 / zoom, 1 / zoom);
    ctx.font = `500 11px ${fontStack('sans-serif')}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const width = ctx.measureText(text).width + 12;
    ctx.fillStyle = CanvasRenderer.ACCENT;
    ctx.beginPath();
    ctx.roundRect(-width / 2, 0, width, 18, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, 0, 9.5);
    ctx.restore();
  }

  /** Small padlock at the selection's top-right corner for locked elements. */
  private renderLockBadge(ctx: CanvasRenderingContext2D, bounds: Bounds): void {
    const zoom = this.viewport.getViewport().zoom;
    const pad = SELECTION_PADDING_PX / zoom;
    const size = 16 / zoom;
    const x = bounds.x + bounds.width + pad - size / 2;
    const y = bounds.y - pad - size / 2;

    ctx.save();
    ctx.fillStyle = CanvasRenderer.ACCENT;
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, 3 / zoom);
    ctx.fill();

    // Shackle + body
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 1.5 / zoom;
    const cx = x + size / 2;
    ctx.beginPath();
    ctx.arc(cx, y + size * 0.42, size * 0.18, Math.PI, 0);
    ctx.stroke();
    ctx.fillRect(x + size * 0.27, y + size * 0.45, size * 0.46, size * 0.33);
    ctx.restore();
  }

  /** What's under the pointer: a shape's own outline (Figma), a band along a connector, or a box. */
  renderHoverHighlight(ctx: CanvasRenderingContext2D, element: MavisElement): void {
    const { zoom } = this.viewport.getViewport();
    ctx.save();
    ctx.strokeStyle = CanvasRenderer.ACCENT;
    ctx.lineWidth = 1.5 / zoom;
    ctx.globalAlpha = 0.6;
    if (isBindable(element)) {
      this.traceOutline(ctx, element);
      ctx.stroke();
    } else if (element.type === 'arrow' || element.type === 'line') {
      this.strokeBand(ctx, element as LinearElement, CanvasRenderer.ACCENT);
    } else {
      const bounds = this.getElementsBounds([element]);
      const padding = 4 / zoom;
      if (element.angle && !('points' in element)) {
        const cx = bounds.x + bounds.width / 2;
        const cy = bounds.y + bounds.height / 2;
        ctx.translate(cx, cy);
        ctx.rotate(element.angle);
        ctx.translate(-cx, -cy);
      }
      ctx.strokeRect(
        bounds.x - padding,
        bounds.y - padding,
        bounds.width + padding * 2,
        bounds.height + padding * 2,
      );
    }
    ctx.restore();
  }

  /** A see-through band along a connector, following it as it's drawn. */
  private strokeBand(ctx: CanvasRenderingContext2D, element: LinearElement, color: string): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = element.strokeWidth + 8 / this.viewport.getViewport().zoom;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(connectorPath(element, this.elementsMap)));
    ctx.restore();
  }

  /** A shape's drawn outline as the current path, turned with it. */
  private traceOutline(ctx: CanvasRenderingContext2D, element: MavisElement): void {
    ctx.save();
    if (element.angle) {
      const cx = element.x + element.width / 2;
      const cy = element.y + element.height / 2;
      ctx.translate(cx, cy);
      ctx.rotate(element.angle);
      ctx.translate(-cx, -cy);
    }
    ctx.beginPath();
    for (const poly of outlineOf(element)) {
      poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
    }
    ctx.restore();
  }

  /**
   * Draw a colored border around an element being edited by a remote user (soft lock).
   * Shows the user's name above the element.
   */
  renderRemoteSelectionBorder(
    ctx: CanvasRenderingContext2D,
    element: Bounds & { angle?: number },
    color: string,
    userName: string,
    padding = 4,
  ): void {
    const zoom = this.viewport.getViewport().zoom;
    const angle = element.angle ?? 0;
    const cx = element.x + element.width / 2;
    const cy = element.y + element.height / 2;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2 / zoom;
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.7;
    // Around the shape as it's turned, like the person's own selection
    ctx.save();
    if (angle) {
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.translate(-cx, -cy);
    }
    ctx.strokeRect(
      element.x - padding,
      element.y - padding,
      element.width + padding * 2,
      element.height + padding * 2,
    );
    ctx.restore();

    ctx.restore();

    // Their name above the element (none: their cursor says who): upright,
    // above the top left of what the (turned) border takes up
    if (!userName) return;
    const halfW = element.width / 2 + padding;
    const halfH = element.height / 2 + padding;
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    const labelX = cx - (halfW * cos + halfH * sin);
    const labelY = cy - (halfW * sin + halfH * cos) - 2 / zoom;
    this.renderNameTag(ctx, userName, color, labelX, labelY);
  }

  /** Someone's name on their colour, its bottom left at `(labelX, labelY)`. */
  private renderNameTag(
    ctx: CanvasRenderingContext2D,
    labelText: string,
    color: string,
    labelX: number,
    labelY: number,
  ): void {
    const zoom = this.viewport.getViewport().zoom;
    ctx.save();
    const fontSize = 10 / zoom;
    ctx.font = `${fontSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';

    const metrics = ctx.measureText(labelText);
    const labelPadX = 4 / zoom;
    const labelPadY = 2 / zoom;

    // Background pill for the label
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = color;
    ctx.beginPath();
    const pillH = fontSize + labelPadY * 2;
    const pillW = metrics.width + labelPadX * 2;
    const pillR = 3 / zoom;
    ctx.roundRect(labelX, labelY - pillH, pillW, pillH, pillR);
    ctx.fill();

    // Label text
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(labelText, labelX + labelPadX, labelY - labelPadY);

    ctx.restore();
  }

  /**
   * Draw the selection marquee (rubber-band) rectangle.
   */
  private renderMarquee(
    ctx: CanvasRenderingContext2D,
    box: { x: number; y: number; width: number; height: number },
  ): void {
    const zoom = this.viewport.getViewport().zoom;

    ctx.save();
    // Semi-transparent fill
    ctx.fillStyle = 'rgba(37, 99, 235, 0.07)';
    ctx.fillRect(box.x, box.y, box.width, box.height);

    ctx.strokeStyle = CanvasRenderer.ACCENT;
    ctx.lineWidth = 1 / zoom;
    ctx.strokeRect(box.x, box.y, box.width, box.height);

    ctx.restore();
  }

  /**
   * A shape's connection dots: beside it, to drag a connector out of; on its
   * outline (`onOutline`) while one is being drawn, to see where it can go.
   */
  private renderAnchorPoints(
    ctx: CanvasRenderingContext2D,
    element: MavisElement,
    hoveredAnchor: AnchorPosition | null,
    onOutline: boolean,
    near: Point | undefined,
  ): void {
    const { zoom } = this.viewport.getViewport();
    // Where the hit-test has them (turned with rotated shapes)
    const anchors = getAnchorDots(element, onOutline ? 0 : ANCHOR_DOT_OFFSET_PX / zoom, near);
    ctx.save();
    for (const anchor of anchors) {
      const lit = hoveredAnchor === anchor.position;
      // Drawing one, the end's own dot marks the spot it's at
      if (lit && onOutline) continue;
      const radius = (onOutline ? 3.5 : lit ? 7 : 5) / zoom;
      ctx.beginPath();
      ctx.arc(anchor.x, anchor.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = onOutline ? '#ffffff' : CanvasRenderer.ACCENT;
      ctx.fill();
      ctx.strokeStyle = onOutline ? CanvasRenderer.ACCENT : '#ffffff';
      ctx.lineWidth = 1.5 / zoom;
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * A shape's add-next arrows: a small arrowhead beside each of its sides,
   * pointing away from the shape; the one under the pointer stronger and
   * bigger (a click there adds the next shape that way).
   */
  private renderQuickAdd(
    ctx: CanvasRenderingContext2D,
    spots: readonly AnchorSpot[],
    hovered: AnchorPosition | null,
  ): void {
    const zoom = this.viewport.getViewport().zoom;
    const away: Record<AnchorPosition, [number, number]> = {
      top: [0, -1],
      right: [1, 0],
      bottom: [0, 1],
      left: [-1, 0],
    };
    for (const p of spots) {
      const isHovered = hovered === p.position;
      // Big and solid enough to read as something to grab (Miro), larger under the pointer
      const size = (isHovered ? 11 : 9) / zoom;
      const [dx, dy] = away[p.position];
      // Tip ahead, base behind, square to the direction
      const tip = { x: p.x + dx * size, y: p.y + dy * size };
      const back = { x: p.x - dx * size * 0.6, y: p.y - dy * size * 0.6 };
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(back.x - dy * size, back.y + dx * size);
      ctx.lineTo(back.x + dy * size, back.y - dx * size);
      ctx.closePath();
      ctx.globalAlpha = isHovered ? 1 : 0.9;
      ctx.shadowColor = 'rgba(16, 24, 40, 0.25)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1;
      ctx.fillStyle = isHovered ? '#2563eb' : '#3b82f6';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 / zoom;
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * The row or column of a table that a connector would join, lit; or the
   * cell a shape would go in, outlined too (at this `zoom`).
   */
  private renderBand(
    ctx: CanvasRenderingContext2D,
    table: MavisElement,
    band: Bounds,
    zoom?: number,
  ): void {
    ctx.save();
    this.ontoPage(ctx, table);
    // (A shape on its way in is drawn beneath this)
    ctx.fillStyle = zoom ? 'rgba(37, 99, 235, 0.06)' : 'rgba(37, 99, 235, 0.14)';
    ctx.fillRect(band.x, band.y, band.width, band.height);
    if (zoom) {
      ctx.strokeStyle = CanvasRenderer.ACCENT;
      ctx.lineWidth = 2 / zoom;
      ctx.strokeRect(band.x, band.y, band.width, band.height);
    }
    ctx.restore();
  }

  /**
   * The shape a connector's end attaches to, outlined as it's drawn: tinted
   * all over when it attaches to the shape as a whole; a dot on the very
   * spot when it's pinned to one.
   */
  private renderSnapFeedback(ctx: CanvasRenderingContext2D, target: SnapTarget): void {
    const zoom = this.viewport.getViewport().zoom;
    const { element, pin, track } = target;
    ctx.save();
    const band = track && isTable(element) ? trackBand(element, track) : null;
    if (band) this.renderBand(ctx, element, band);
    this.traceOutline(ctx, element);
    if (!pin && !band) {
      ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
      ctx.fill();
    }
    ctx.strokeStyle = CanvasRenderer.ACCENT;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2 / zoom;
    ctx.stroke();
    if (pin) {
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 5 / zoom, 0, Math.PI * 2);
      ctx.fillStyle = CanvasRenderer.ACCENT;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5 / zoom;
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * A selected connector's end handles: rings, so the arrowhead under them
   * still shows (Excalidraw).
   */
  private renderLinearEndpointHandles(
    ctx: CanvasRenderingContext2D,
    element: LinearElement,
  ): void {
    if (!element.points || element.points.length < 2) return;

    const zoom = this.viewport.getViewport().zoom;
    const radius = 6 / zoom;

    const endpoints = [
      element.points[0],
      element.points[element.points.length - 1],
    ];

    ctx.save();
    for (const [lx, ly] of endpoints) {
      const px = element.x + lx;
      const py = element.y + ly;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fill();
      ctx.strokeStyle = CanvasRenderer.ACCENT;
      ctx.lineWidth = 2 / zoom;
      ctx.stroke();
    }
    ctx.restore();
  }

  /** A selected connector's bend handles. */
  private renderWaypointHandles(
    ctx: CanvasRenderingContext2D,
    element: LinearElement,
  ): void {
    if (!element.points || element.points.length <= 2) return;

    // As big as the end handles, so a bend is as easy to see and grab
    const zoom = this.viewport.getViewport().zoom;
    const radius = 6 / zoom;

    ctx.save();
    for (let i = 1; i < element.points.length - 1; i++) {
      const px = element.x + element.points[i][0];
      const py = element.y + element.points[i][1];

      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fillStyle = CanvasRenderer.ACCENT;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 / zoom;
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Render midpoint add handles (+ icons at segment midpoints).
   */
  private renderMidpointAddHandles(
    ctx: CanvasRenderingContext2D,
    element: LinearElement,
  ): void {
    if (!element.points || element.points.length < 2) return;

    const zoom = this.viewport.getViewport().zoom;
    const radius = 7 / zoom;
    // None where its label is: pressing there slides the label
    const label = element.boundElements
      ?.map((b) => this.elementsMap.get(b.id))
      .find((el) => el?.type === 'text' && !el.isDeleted && !!(el as TextElement).text);
    const at = label ? connectorLabelPoint(element, this.elementsMap) : null;
    const underLabel = (x: number, y: number) =>
      !!label &&
      !!at &&
      Math.abs(x - at.x) <= label.width / 2 + radius &&
      Math.abs(y - at.y) <= label.height / 2 + radius;

    ctx.save();
    for (let i = 0; i < element.points.length - 1; i++) {
      const [x1, y1] = element.points[i];
      const [x2, y2] = element.points[i + 1];
      const mx = element.x + (x1 + x2) / 2;
      const my = element.y + (y1 + y2) / 2;
      if (underLabel(mx, my)) continue;

      ctx.beginPath();
      ctx.arc(mx, my, radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(37, 99, 235, 0.2)';
      ctx.fill();
      ctx.strokeStyle = CanvasRenderer.ACCENT;
      ctx.lineWidth = 1 / zoom;
      ctx.stroke();

      const cross = radius * 0.5;
      ctx.beginPath();
      ctx.moveTo(mx - cross, my);
      ctx.lineTo(mx + cross, my);
      ctx.moveTo(mx, my - cross);
      ctx.lineTo(mx, my + cross);
      ctx.strokeStyle = CanvasRenderer.ACCENT;
      ctx.lineWidth = 1.5 / zoom;
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Render segment drag handles for elbow arrows (grab dots at inner segment midpoints).
   */
  private renderElbowSegmentHandles(
    ctx: CanvasRenderingContext2D,
    element: LinearElement,
  ): void {
    const elbowPoints = this.getElbowPointsForElement(element);
    if (elbowPoints.length < 3) return;

    const zoom = this.viewport.getViewport().zoom;
    const dotRadius = 4 / zoom;

    ctx.save();
    // Skip first and last segments (departure/approach to bindings)
    for (let i = 1; i < elbowPoints.length - 2; i++) {
      const [x1, y1] = elbowPoints[i];
      const [x2, y2] = elbowPoints[i + 1];
      const mx = element.x + (x1 + x2) / 2;
      const my = element.y + (y1 + y2) / 2;

      // Draw grab dot
      ctx.beginPath();
      ctx.arc(mx, my, dotRadius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(37, 99, 235, 0.3)';
      ctx.fill();
      ctx.strokeStyle = CanvasRenderer.ACCENT;
      ctx.lineWidth = 1 / zoom;
      ctx.stroke();

      // Draw direction indicator (short line perpendicular to drag direction)
      const indicatorSize = 3 / zoom;
      const isHorizontal = Math.abs(y1 - y2) < 1;
      ctx.beginPath();
      if (isHorizontal) {
        // Can drag up/down
        ctx.moveTo(mx, my - indicatorSize);
        ctx.lineTo(mx, my + indicatorSize);
      } else {
        // Can drag left/right
        ctx.moveTo(mx - indicatorSize, my);
        ctx.lineTo(mx + indicatorSize, my);
      }
      ctx.strokeStyle = CanvasRenderer.ACCENT;
      ctx.lineWidth = 1.5 / zoom;
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Utility
  // ---------------------------------------------------------------------------

  /**
   * Compute the axis-aligned bounding box that encloses all given elements.
   * Returns finite bounds; if any element has no valid bounds (e.g. linear with no points), falls back to element box.
   */
  private getElementsBounds(elements: MavisElement[]): Bounds {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const el of elements) {
      if ('points' in el && Array.isArray((el as LinearElement).points)) {
        const linear = el as LinearElement;
        const pts = linear.points;
        if (pts.length > 0) {
          for (const [px, py] of pts) {
            const wx = linear.x + px;
            const wy = linear.y + py;
            if (wx < minX) minX = wx;
            if (wy < minY) minY = wy;
            if (wx > maxX) maxX = wx;
            if (wy > maxY) maxY = wy;
          }
        } else {
          // Linear element with no points: use element box so we always get finite bounds
          if (el.x < minX) minX = el.x;
          if (el.y < minY) minY = el.y;
          if (el.x + el.width > maxX) maxX = el.x + el.width;
          if (el.y + el.height > maxY) maxY = el.y + el.height;
        }
      } else {
        if (el.x < minX) minX = el.x;
        if (el.y < minY) minY = el.y;
        if (el.x + el.width > maxX) maxX = el.x + el.width;
        if (el.y + el.height > maxY) maxY = el.y + el.height;
      }
    }

    let x = minX;
    let y = minY;
    let width = maxX - minX;
    let height = maxY - minY;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(width) || !Number.isFinite(height) || width < 0 || height < 0) {
      x = 0;
      y = 0;
      width = 0;
      height = 0;
    }
    return { x, y, width, height };
  }

  /**
   * Get the CSS (logical) pixel size of a canvas, ignoring device-pixel-ratio
   * scaling that was applied in `resize()`.
   */
  private getLogicalSize(canvas: HTMLCanvasElement): {
    width: number;
    height: number;
  } {
    const dpr = window.devicePixelRatio || 1;
    return {
      width: canvas.width / dpr,
      height: canvas.height / dpr,
    };
  }
}

/**
 * Axis-aligned world-space bounds of an element including stroke and
 * arrowheads, used for viewport culling.
 */
export function elementWorldBounds(
  el: MavisElement,
  /** The zoom it's drawn at (a frame's name keeps its size on screen). */
  zoom = 1,
): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = el.x;
  let minY = el.y;
  let maxX = el.x + el.width;
  let maxY = el.y + el.height;

  if (el.type === 'frame') minY -= (FRAME_TITLE.height + FRAME_TITLE.gap) / zoom;

  let pad = (el.strokeWidth ?? 0) * 2;
  if (el.type === 'line' || el.type === 'arrow' || el.type === 'freedraw') {
    const linear = el as LinearElement;
    if (linear.points.length > 0) {
      minX = Infinity;
      minY = Infinity;
      maxX = -Infinity;
      maxY = -Infinity;
      for (const [px, py] of linear.points) {
        minX = Math.min(minX, el.x + px);
        minY = Math.min(minY, el.y + py);
        maxX = Math.max(maxX, el.x + px);
        maxY = Math.max(maxY, el.y + py);
      }
    }
    if (linear.routingMode === 'curved') {
      // (A curve is within its control points)
      for (const { x, y } of curveSegments(linear).flatMap((s) => [s.cp1, s.cp2])) {
        minX = Math.min(minX, el.x + x);
        minY = Math.min(minY, el.y + y);
        maxX = Math.max(maxX, el.x + x);
        maxY = Math.max(maxY, el.y + y);
      }
    }
    // Arrowheads and elbow detours extend past the points
    pad += linear.routingMode === 'elbow' ? 80 : 24;
  }

  if (el.angle) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const r = Math.hypot(maxX - minX, maxY - minY) / 2;
    minX = cx - r;
    maxX = cx + r;
    minY = cy - r;
    maxY = cy + r;
  }

  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

