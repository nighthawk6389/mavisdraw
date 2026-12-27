import { useEffect, useRef } from 'react';
import { GENERAL_SHAPES, PLAIN_SHAPES, type ShapeChoice } from '../../editor/shapeChoice';
import { moveInGrid, ShapeGlyph } from '../toolbar/ShapeChooser';

const OFTEN = ['pill', 'hexagon', 'parallelogram', 'document', 'cloud'];
/** What a loose connector's end can become: the plain shapes, and the general ones flows use. */
const CHOICES = [
  ...PLAIN_SHAPES.filter((p) => p.key !== 'triangle'),
  ...OFTEN.map((id) => GENERAL_SHAPES.find((g) => g.key === id)!),
];
const COLUMNS = 5;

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
  onPick: (choice: ShapeChoice) => void;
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
      className="ui-popover absolute z-50 grid grid-cols-5 gap-0.5 p-1"
      style={{ left: x + 10, top: y + 10 }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
          return;
        }
        moveInGrid(e, COLUMNS);
      }}
    >
      {CHOICES.map((c) => (
        <button
          key={c.key}
          type="button"
          role="menuitem"
          aria-label={c.label}
          title={c.label}
          className="flex h-9 w-10 items-center justify-center rounded-md text-ui-muted hover:bg-ui-hover hover:text-ui-fg focus-visible:bg-ui-hover focus-visible:outline-none"
          onClick={() => onPick(c.choice)}
        >
          <ShapeGlyph choice={c.choice} width={30} height={22} color="currentColor" />
        </button>
      ))}
    </div>
  );
}
