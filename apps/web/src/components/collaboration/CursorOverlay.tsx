import { useEffect, useRef } from 'react';
import { useCollaborationStore, type RemoteCursor } from '../../stores/collaborationStore';
import { useViewportStore } from '../../stores/viewportStore';

/** How long a cursor glides from its last position to a new one (ms). */
const INTERPOLATION_DURATION = 100;

/**
 * Where a remote cursor is drawn on this screen, `now`: it glides from its
 * previous position to the new one, and is sent in canvas coordinates, so
 * it goes through this viewer's own zoom and scroll (each person looks at
 * a different part of the map).
 */
export function cursorOnScreen(
  cursor: Pick<RemoteCursor, 'x' | 'y' | 'prevX' | 'prevY' | 'timestamp'>,
  viewport: { zoom: number; scrollX: number; scrollY: number },
  now: number,
): { x: number; y: number; moving: boolean } {
  const t = Math.min(Math.max((now - cursor.timestamp) / INTERPOLATION_DURATION, 0), 1);
  const ease = 1 - Math.pow(1 - t, 3);
  const x = cursor.prevX + (cursor.x - cursor.prevX) * ease;
  const y = cursor.prevY + (cursor.y - cursor.prevY) * ease;
  return {
    x: x * viewport.zoom + viewport.scrollX,
    y: y * viewport.zoom + viewport.scrollY,
    moving: t < 1,
  };
}

function drawCursor(ctx: CanvasRenderingContext2D, x: number, y: number, cursor: RemoteCursor) {
  ctx.save();
  ctx.translate(x, y);

  // Arrow, with a soft shadow and a white edge
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 16);
  ctx.lineTo(5, 11.5);
  ctx.lineTo(10, 16);
  ctx.closePath();
  ctx.fillStyle = cursor.userColor;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'white';
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Name tag
  ctx.font = '10px "Segoe UI", system-ui, sans-serif';
  const label = cursor.userName;
  const width = ctx.measureText(label).width;
  const padX = 4;
  const padY = 2;
  ctx.fillStyle = cursor.userColor;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.roundRect(16, 16, width + padX * 2, 12 + padY * 2, 3);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'white';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 16 + padX, 24);

  ctx.restore();
}

/**
 * Other people's cursors, drawn where they point on the map. Draws only
 * when a cursor moves (gliding for a moment) or this view pans or zooms;
 * idle, it does nothing. Sized to its container once per resize, sharp on
 * high-density screens.
 */
export default function CursorOverlay() {
  const hasCursors = useCollaborationStore((s) => s.remoteCursors.size > 0);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!hasCursors || !canvas || !ctx) return;
    let frame: number | null = null;
    let width = 0;
    let height = 0;
    let dpr = 1;

    const draw = () => {
      frame = null;
      const viewport = useViewportStore.getState();
      const now = Date.now();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      let moving = false;
      for (const cursor of useCollaborationStore.getState().remoteCursors.values()) {
        const at = cursorOnScreen(cursor, viewport, now);
        moving ||= at.moving;
        // Off this screen: nothing to draw
        if (at.x < -40 || at.y < -40 || at.x > width + 40 || at.y > height + 40) continue;
        drawCursor(ctx, at.x, at.y, cursor);
      }
      if (moving) schedule();
    };
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(draw);
    };
    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      dpr = window.devicePixelRatio || 1;
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      schedule();
    };

    resize();
    const observer = new ResizeObserver(resize);
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    // Browser zoom changes the pixel density
    window.addEventListener('resize', resize);
    const stopCursors = useCollaborationStore.subscribe((s, prev) => {
      if (s.remoteCursors !== prev.remoteCursors) schedule();
    });
    const stopViewport = useViewportStore.subscribe(schedule);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
      stopCursors();
      stopViewport();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [hasCursors]);

  if (!hasCursors) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="remote-cursors"
      // Over the drawing, under the editor's controls, menus and dialogs
      className="pointer-events-none absolute inset-0 z-10"
    />
  );
}
