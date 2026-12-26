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
