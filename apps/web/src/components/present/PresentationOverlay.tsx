import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { usePresentStore } from '../../stores/presentStore';

/** How far a finger goes across for the next stop, or the one before. */
const SWIPE_PX = 48;

const STEP =
  'grid size-8 place-items-center rounded-full text-ui-muted hover:bg-ui-hover disabled:opacity-30 coarse:size-11';

/**
 * Full-screen presentation: the editor's chrome is hidden (see App), the
 * canvas can't be edited, and a card shows where we are. Arrow keys / Space
 * / click / a swipe move between stops; Escape ends (or stops following).
 */
export default function PresentationOverlay() {
  const presenting = usePresentStore((s) => s.presenting);
  const following = usePresentStore((s) => s.following);
  const remote = usePresentStore((s) => s.remote);
  const stops = usePresentStore((s) => s.stops);
  const index = usePresentStore((s) => s.index);
  const active = presenting || following;
  /** Where a finger came down */
  const swipe = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const s = usePresentStore.getState();
      const nextKeys = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'];
      const prevKeys = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'];
      let handled = true;
      if (e.key === 'Escape') {
        if (s.presenting) s.end();
        else s.unfollow();
      } else if (s.presenting && nextKeys.includes(e.key)) void s.next();
      else if (s.presenting && prevKeys.includes(e.key)) void s.prev();
      else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    // Capture: the editor's own shortcuts must not run while presenting
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active]);

  if (!active) return null;
  const stop = stops[index];

  return (
    <div className="absolute inset-0 z-40" data-testid="presentation">
      {/* Clicks advance the presenter's slides and never reach the canvas */}
      <div
        className="absolute inset-0 touch-none"
        onPointerDown={(e) => {
          swipe.current = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY } : null;
        }}
        onPointerUp={(e) => {
          const from = swipe.current;
          swipe.current = null;
          if (!from || !presenting) return;
          const x = e.clientX - from.x;
          if (Math.abs(x) < SWIPE_PX || Math.abs(x) < Math.abs(e.clientY - from.y)) return;
          const { next, prev } = usePresentStore.getState();
          void (x < 0 ? next() : prev());
        }}
        onClick={() => presenting && void usePresentStore.getState().next()}
        onWheel={(e) => e.stopPropagation()}
      />
      <div
        data-testid="presentation-card"
        className="pointer-events-auto absolute bottom-6 left-1/2 w-[min(640px,calc(100%-32px))] -translate-x-1/2 rounded-xl border border-ui-border bg-ui-surface px-5 py-3 shadow-xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wide text-ui-subtle">
              {following && remote ? `Following ${remote.presenterName} · ` : ''}
              Stop {index + 1} of {stops.length}
            </div>
            <h2
              className="truncate text-lg font-semibold text-ui-fg"
              data-testid="presentation-title"
            >
              {stop?.title}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {presenting && (
              <>
                <button
                  type="button"
                  aria-label="Previous stop"
                  disabled={index === 0}
                  className={STEP}
                  onClick={() => void usePresentStore.getState().prev()}
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Next stop"
                  disabled={index >= stops.length - 1}
                  className={STEP}
                  onClick={() => void usePresentStore.getState().next()}
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </>
            )}
            <button
              type="button"
              className="ml-2 rounded-full bg-ui-hover px-3 py-1 text-xs text-ui-fg hover:bg-ui-border coarse:h-11 coarse:px-4 coarse:text-sm"
              onClick={() =>
                presenting
                  ? usePresentStore.getState().end()
                  : usePresentStore.getState().unfollow()
              }
            >
              {presenting ? (
                <>
                  End<span className="coarse:hidden"> (Esc)</span>
                </>
              ) : (
                'Stop following'
              )}
            </button>
          </div>
        </div>
        {stop?.note && (
          <p
            className="mt-1 whitespace-pre-wrap text-sm text-ui-muted"
            data-testid="presentation-note"
          >
            {stop.note}
          </p>
        )}
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-ui-hover">
          <div
            className="h-full rounded-full bg-ui-accent transition-all"
            style={{ width: `${((index + 1) / Math.max(1, stops.length)) * 100}%` }}
          />
        </div>
      </div>
    </div>
  );
}
