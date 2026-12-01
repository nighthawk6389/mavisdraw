import { useEffect, useRef } from 'react';
import type { EndShape } from '../../editor/actions';

/** What a loose connector's end can become, drawn small. */
const CHOICES: { type: EndShape; label: string; outline: string }[] = [
  { type: 'rectangle', label: 'Box', outline: 'M4 7h24v14H4z' },
  { type: 'ellipse', label: 'Ellipse', outline: 'M4 14a12 7 0 1 0 24 0a12 7 0 1 0-24 0z' },
  { type: 'diamond', label: 'Diamond', outline: 'M16 4l12 10-12 10L4 14z' },
  {
    type: 'cylinder',
    label: 'Database',
    outline: 'M8 7a8 3 0 0 1 16 0v14a8 3 0 0 1-16 0zM8 7a8 3 0 0 0 16 0',
  },
  {
    type: 'queue',
    label: 'Queue',
    outline: 'M7 9h18a3 5 0 0 1 0 10H7a3 5 0 0 1 0-10zM25 9a3 5 0 0 0 0 10',
  },
];

/**
 * Let go of a connector over empty canvas, and this offers what to put at
 * its end (Lucidchart, Miro): pick a shape and it's there, joined. Escape or
 * a click elsewhere leaves the end loose. Arrow keys move through it.
 */
export default function ShapeOffer({
  x,
  y,
  onPick,
  onClose,
}: {
  /** Where the end is, relative to the canvas, in CSS pixels. */
  x: number;
  y: number;
  onPick: (type: EndShape) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Connect to a new shape"
      data-testid="shape-offer"
      className="ui-popover absolute z-50 flex gap-0.5 p-1"
      style={{ left: x + 10, top: y + 10 }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
          return;
        }
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
        const at = items.indexOf(document.activeElement as HTMLButtonElement);
        items[(at + step + items.length) % items.length]?.focus();
      }}
    >
      {CHOICES.map((c) => (
        <button
          key={c.type}
          type="button"
          role="menuitem"
          aria-label={c.label}
          title={c.label}
          className="flex h-9 w-10 items-center justify-center rounded-md text-ui-muted hover:bg-ui-hover hover:text-ui-fg focus-visible:bg-ui-hover focus-visible:outline-none"
          onClick={() => onPick(c.type)}
        >
          <svg viewBox="0 0 32 28" width={28} height={24} aria-hidden="true">
            <path d={c.outline} fill="none" stroke="currentColor" strokeWidth={1.75} />
          </svg>
        </button>
      ))}
    </div>
  );
}
