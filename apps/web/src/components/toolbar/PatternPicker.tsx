import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ShapeChoice } from '../../editor/shapeChoice';
import ShapeChooser, { nameOfChoice, ShapeGlyph } from './ShapeChooser';

/**
 * Pick what a shape is drawn as by seeing it: a box, a hexagon, a database,
 * or one of the patterns (a topic, a dead-letter queue, a cache…). Opens in
 * place like the icon picker; Escape or a click elsewhere closes it, arrow
 * keys move through it.
 */
export default function PatternPicker({
  value,
  onChange,
}: {
  /** The selection's: a pattern id, a plain shape type, or null when mixed. */
  value: { type: string; stencil: string | null } | null;
  onChange: (choice: ShapeChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const name = nameOfChoice(value);

  useEffect(() => {
    if (!open) return;
    listRef.current?.scrollIntoView({ block: 'nearest' });
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        data-testid="pattern-picker"
        aria-expanded={open}
        aria-label={`Drawn as: ${name}`}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded border border-ui-border-strong px-2 py-1 text-left text-xs text-ui-fg hover:bg-ui-hover"
      >
        <ShapeGlyph choice={value} width={24} height={16} />
        <span className="flex-1 truncate">{name}</span>
        <ChevronDown size={14} aria-hidden="true" className="shrink-0 text-ui-subtle" />
      </button>
      {open && (
        <div
          ref={listRef}
          className="mt-1 rounded-lg border border-ui-border bg-ui-surface p-2 shadow-sm"
        >
          <ShapeChooser
            value={value}
            onChoose={(choice) => {
              onChange(choice);
              setOpen(false);
              buttonRef.current?.focus({ preventScroll: true });
            }}
          />
        </div>
      )}
    </div>
  );
}
