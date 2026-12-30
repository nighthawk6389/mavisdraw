import type { MavisElement, Viewport } from '@mavisdraw/types';

/**
 * Dev-only window hooks used by Playwright e2e tests to observe editor state
 * that isn't otherwise visible in the DOM (canvas contents, viewport).
 * Never installed in production builds.
 */
export interface MavisDrawTestHooks {
  getViewport: () => Viewport;
  getActiveElements: () => MavisElement[];
  getActiveDiagramId: () => string;
  getSelectedIds: () => string[];
  /** Fill the active diagram with a grid of rectangles (perf tests). */
  seedRectangles: (count: number) => void;
  /** Elements drawn in the last static pass (after viewport culling). */
  getDrawnCount: () => number;
  /** How long the last static canvas pass took, in ms. */
  getLastStaticMs: () => number;
  /** 'full', 'build' (cached bitmaps made) or 'cached' (only changed shapes drawn). */
  getLastStaticPath: () => string;
  /** Redraw every shape on the static canvas next frame (no cached bitmaps). */
  redrawStatic: () => void;
  /** Live-collaboration connection state. */
  getConnectionStatus: () => string;
  /** Is the render loop asking for frames (it sleeps when nothing changes)? */
  isRenderLoopAwake: () => boolean;
  /** The shape whose add-next arrows or connection dots show, and where it is (null: none). */
  getConnectionDots: () => { id: string; x: number; y: number } | null;
  /** Where the add-next arrows of the shape under the pointer are (canvas coordinates). */
  getQuickAddSpots: () => { position: string; x: number; y: number }[];
  /** What a connector's end would attach to, and the spot (null: as a whole). */
  getSnapTarget: () => { id: string; pin: { x: number; y: number } | null } | null;
  /** Who else is here, and what each is typing into (null: nothing). */
  getPeople: () => Array<{
    name: string;
    editingElementId: string | null;
    /** The kind of shape they're drawing right now, if any. */
    drawing: string | null;
    /** The cells they've picked in a table, if any. */
    pickedCells: { from: object; to: object } | null;
  }>;
}

interface TestWindow {
  __MAVISDRAW__?: MavisDrawTestHooks;
  /** Legacy hook kept for existing e2e specs. */
  __MAVISDRAW_GET_VIEWPORT__?: () => Viewport;
}

export function installTestHooks(hooks: MavisDrawTestHooks): () => void {
  if (!import.meta.env.DEV) return () => {};
  const w = window as unknown as TestWindow;
  w.__MAVISDRAW__ = hooks;
  w.__MAVISDRAW_GET_VIEWPORT__ = hooks.getViewport;
  return () => {
    delete w.__MAVISDRAW__;
    delete w.__MAVISDRAW_GET_VIEWPORT__;
  };
}
