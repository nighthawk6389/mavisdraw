import type { Point, Viewport, Bounds } from '@mavisdraw/types';

/**
 * Pure (non-React) class that manages the viewport transform state.
 *
 * The viewport maps between two coordinate spaces:
 *   - **Screen coordinates**: pixel positions on the physical display (0,0 is top-left of the canvas DOM element).
 *   - **Canvas coordinates**: the infinite virtual drawing surface.
 *
 * The transform is defined by scrollX, scrollY, and zoom:
 *   screenX = canvasX * zoom + scrollX
 *   screenY = canvasY * zoom + scrollY
 */
/** Where content may be framed on the canvas (screen pixels), and how close. */
export interface FitFrame {
  /** Covered on the left (the tools) */
  left?: number;
  /** Covered on the right (the inspector) */
  right?: number;
  top?: number;
  /** Covered at the bottom (a phone's tools) */
  bottom?: number;
  /** Never closer than this */
  maxZoom?: number;
}

/**
 * How far out it zooms: far enough that all of a very large map fits (a
 * database of a hundred tables is some 15,000 across), and how close.
 */
export const MIN_ZOOM = 0.02;
const MAX_ZOOM = 10;

export class ViewportManager {
  private scrollX = 0;
  private scrollY = 0;
  private zoom = 1;

  /** Called after every change of view (the render loop wakes on it). */
  onChange: (() => void) | null = null;

  /**
   * Return a snapshot of the current viewport state.
   */
  getViewport(): Viewport {
    return {
      scrollX: this.scrollX,
      scrollY: this.scrollY,
      zoom: this.zoom,
    };
  }

  /**
   * Replace the entire viewport state.
   */
  setViewport(v: Viewport): void {
    this.scrollX = v.scrollX;
    this.scrollY = v.scrollY;
    this.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, v.zoom));
    this.onChange?.();
  }

  /**
   * Convert screen pixel coordinates to canvas (world) coordinates.
   *
   * canvasX = (screenX - scrollX) / zoom
   * canvasY = (screenY - scrollY) / zoom
   */
  screenToCanvas(screenX: number, screenY: number): Point {
    return {
      x: (screenX - this.scrollX) / this.zoom,
      y: (screenY - this.scrollY) / this.zoom,
    };
  }

  /**
   * Convert canvas (world) coordinates to screen pixel coordinates.
   *
   * screenX = canvasX * zoom + scrollX
   * screenY = canvasY * zoom + scrollY
   */
  canvasToScreen(canvasX: number, canvasY: number): Point {
    return {
      x: canvasX * this.zoom + this.scrollX,
      y: canvasY * this.zoom + this.scrollY,
    };
  }

  /**
   * Pan the viewport by the given pixel deltas.
   * Positive deltaX moves the canvas content to the right,
   * positive deltaY moves it down.
   */
  pan(deltaX: number, deltaY: number): void {
    this.scrollX += deltaX;
    this.scrollY += deltaY;
    this.onChange?.();
  }

  /**
   * Zoom the viewport centered on a screen-space point.
   *
   * The key insight: the canvas point under the cursor should remain
   * at the same screen position after the zoom.
   *
   * 1. Determine which canvas point is currently under (screenX, screenY).
   * 2. Apply the new zoom factor.
   * 3. Compute where that same canvas point would now appear on screen.
   * 4. Adjust scroll so it appears at the original screen position.
   */
  zoomAt(screenX: number, screenY: number, factor: number): void {
    // 1. Canvas point under cursor before zoom
    const canvasPoint = this.screenToCanvas(screenX, screenY);

    // 2. Apply zoom (clamped)
    const newZoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, this.zoom * factor),
    );
    this.zoom = newZoom;

    // 3. Where that canvas point would now map on screen
    //    newScreenX = canvasPoint.x * newZoom + scrollX
    //    We want newScreenX === screenX, so:
    //    scrollX = screenX - canvasPoint.x * newZoom
    this.scrollX = screenX - canvasPoint.x * this.zoom;
    this.scrollY = screenY - canvasPoint.y * this.zoom;
    this.onChange?.();
  }

  /**
   * Adjust the viewport so that the given bounds are fully visible
   * and centered, with optional padding (in screen pixels). `frame` keeps it
   * clear of what floats over the canvas (the tools on the left, the
   * inspector on the right) and caps the zoom, so a level with one box isn't
   * shown at 700%.
   */
  zoomToFit(
    bounds: Bounds,
    viewportWidth: number,
    viewportHeight: number,
    padding = 40,
    frame: FitFrame = {},
  ): void {
    if (bounds.width === 0 && bounds.height === 0) {
      this.reset();
      return;
    }

    const left = frame.left ?? 0;
    const top = frame.top ?? 0;
    const areaWidth = viewportWidth - left - (frame.right ?? 0);
    const areaHeight = viewportHeight - top - (frame.bottom ?? 0);
    const availableWidth = areaWidth - padding * 2;
    const availableHeight = areaHeight - padding * 2;

    if (availableWidth <= 0 || availableHeight <= 0) {
      this.reset();
      return;
    }

    // Compute the zoom that fits the bounds into the available area
    const zoomX = availableWidth / Math.max(bounds.width, 1);
    const zoomY = availableHeight / Math.max(bounds.height, 1);
    const newZoom = Math.max(
      MIN_ZOOM,
      Math.min(frame.maxZoom ?? MAX_ZOOM, MAX_ZOOM, Math.min(zoomX, zoomY)),
    );

    // Center the bounds in the area
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;

    this.zoom = newZoom;
    this.scrollX = left + areaWidth / 2 - centerX * newZoom;
    this.scrollY = top + areaHeight / 2 - centerY * newZoom;
    this.onChange?.();
  }

  /**
   * Reset the viewport to the default view (origin at top-left, 100% zoom).
   */
  reset(): void {
    this.scrollX = 0;
    this.scrollY = 0;
    this.zoom = 1;
    this.onChange?.();
  }
}
