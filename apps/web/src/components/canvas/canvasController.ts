import type { Point, Viewport } from '@mavisdraw/types';
import type { SavedView } from '../../present/stopView';

/**
 * Imperative handle to the mounted canvas, for UI outside the canvas
 * (keyboard shortcuts, menus, zoom controls) that needs to drive the
 * viewport or know where the pointer is without re-rendering on every move.
 */
export interface CanvasController {
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  /** Frame everything, gliding there (`instant`: the diagram has only just appeared). */
  zoomToFit: (options?: { instant?: boolean }) => void;
  zoomToSelection: () => void;
  /** Pointer position in canvas coordinates, or the viewport center if unknown. */
  getPasteAnchor: () => Point;
  /** The middle of the view, in canvas coordinates. */
  getViewCenter?: () => Point;
  /** Request a repaint of the canvas. */
  invalidate: () => void;
  /** A small picture of a diagram (null: it's empty, or not loaded). */
  pictureOf?: (diagramId: string) => string | null;
  /** Drill into the nested diagram behind a portal element. */
  openPortal?: (portalId: string) => void;
  /** Edit a shape's (or connector's) label; with `typed`, it's replaced by what's typed. */
  editLabel?: (elementId: string, typed?: string, isNew?: boolean) => void;
  /** Take hold of an element with a press on something beside the canvas: a drag moves it. */
  grab?: (elementId: string, press: PointerEvent) => void;
  /** Pan so a canvas point is in the middle of the screen (zoom unchanged). */
  centerOn?: (point: Point) => void;
  getViewport?: () => Viewport;
  /** The view, to come back to on a canvas of any size. */
  saveView?: () => SavedView;
  /** Bring a canvas area into view if it isn't (panning, zooming out only if it must). */
  reveal?: (bounds: { x: number; y: number; width: number; height: number }) => void;
  /** Pan just as far as a canvas area needs to be in view, as a spreadsheet does with a cell. */
  panInto?: (bounds: { x: number; y: number; width: number; height: number }) => void;
  /** Animate the camera to a saved view (null: frame the diagram's content). */
  flyTo?: (target: SavedView | null, durationMs?: number) => Promise<void>;
  /** Animate the camera until this box fills the canvas. */
  flyToBox?: (
    box: { x: number; y: number; width: number; height: number },
    durationMs?: number,
  ) => Promise<void>;
}

let current: CanvasController | null = null;

export function registerCanvasController(controller: CanvasController | null): void {
  current = controller;
}

export function getCanvasController(): CanvasController | null {
  return current;
}
