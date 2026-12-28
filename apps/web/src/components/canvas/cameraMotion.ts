import type { Viewport } from '@mavisdraw/types';

/** What moves the camera: the viewport, and asking for a repaint. */
export interface Camera {
  get: () => Viewport;
  set: (viewport: Viewport) => void;
}

const same = (a: Viewport, b: Viewport) =>
  a.zoom === b.zoom && a.scrollX === b.scrollX && a.scrollY === b.scrollY;

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Glides the camera from one view to another. Whoever else moves the view
 * meanwhile (a pan, a wheel, another diagram) takes over: the glide stops
 * where it is. People who ask for less motion get the view at once.
 */
export function createCameraMotion(camera: Camera) {
  let gliding: { to: Viewport; last: Viewport } | null = null;

  /** Still the glide's own view, not one someone has moved since. */
  const inFlight = () => (gliding && same(camera.get(), gliding.last) ? gliding : null);

  return {
    /** Where the view is heading: a second press of Zoom in builds on the first. */
    destination: (): Viewport => inFlight()?.to ?? camera.get(),

    glideTo(to: Viewport, durationMs: number): Promise<void> {
      const from = camera.get();
      if (durationMs <= 0 || reducedMotion() || same(from, to)) {
        gliding = null;
        camera.set(to);
        return Promise.resolve();
      }
      const glide = { to, last: from };
      gliding = glide;
      return new Promise((resolve) => {
        let start: number | null = null;
        const step = (now: number) => {
          // Another glide, or a person, has the camera now
          if (gliding !== glide || !same(camera.get(), glide.last)) {
            if (gliding === glide) gliding = null;
            resolve();
            return;
          }
          start ??= now;
          const t = Math.min(1, (now - start) / durationMs);
          const e = 1 - Math.pow(1 - t, 3);
          // The last frame exactly there; scroll and zoom move together, so
          // the point zoomed about stays put on the way
          const next =
            t === 1
              ? to
              : {
                  zoom: from.zoom + (to.zoom - from.zoom) * e,
                  scrollX: from.scrollX + (to.scrollX - from.scrollX) * e,
                  scrollY: from.scrollY + (to.scrollY - from.scrollY) * e,
                };
          camera.set(next);
          // As the viewport keeps it (it may clamp)
          glide.last = camera.get();
          if (t < 1) requestAnimationFrame(step);
          else {
            gliding = null;
            resolve();
          }
        };
        requestAnimationFrame(step);
      });
    },
  };
}

export type CameraMotion = ReturnType<typeof createCameraMotion>;

/** Glide times: a step of zoom, and framing something. */
export const ZOOM_MS = 140;
export const FRAME_MS = 260;

/** A little room around what's brought into view. */
const PAN_MARGIN = 24;

/**
 * The view moved just as far as it takes for `box` (on the canvas) to be in
 * `area` (on the screen): the same view if it is. What doesn't fit shows its
 * top left, where its words begin.
 */
export function panInto(
  view: Viewport,
  box: { x: number; y: number; width: number; height: number },
  area: { left: number; top: number; right: number; bottom: number },
): Viewport {
  const by = (start: number, size: number, from: number, to: number) => {
    const [low, high] = [from + PAN_MARGIN - start, to - PAN_MARGIN - (start + size)];
    return low > 0 ? low : Math.max(low, Math.min(0, high));
  };
  const { zoom, scrollX, scrollY } = view;
  const x = by(box.x * zoom + scrollX, box.width * zoom, area.left, area.right);
  const y = by(box.y * zoom + scrollY, box.height * zoom, area.top, area.bottom);
  return x || y ? { ...view, scrollX: scrollX + x, scrollY: scrollY + y } : view;
}
