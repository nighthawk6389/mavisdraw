import { useEffect, useMemo, useRef, useState } from 'react';
import { ICONS } from '@mavisdraw/export/library';
import { LibraryIcon } from '../library/LibraryIcon';

/** The icons, by label. */
const ICON_OPTIONS = Object.entries(ICONS)
  .map(([id, def]) => ({ id, label: def.label }))
  .sort((a, b) => a.label.localeCompare(b.label));

/**
 * Pick a shape's icon by seeing it: a button showing the current one opens
 * a grid of every icon below it, searchable by name. It opens in place (the
 * style panel scrolls, a popover would be cut off); Escape or a click
 * elsewhere closes it, arrow keys move through it.
 */
export default function IconPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (icon: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const current = ICON_OPTIONS.find((o) => o.id === value);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? ICON_OPTIONS.filter((o) => o.label.toLowerCase().includes(q)) : ICON_OPTIONS;
  }, [query]);

  useEffect(() => {
    if (!open) return;
    gridRef.current?.scrollIntoView({ block: 'nearest' });
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const choose = (icon: string) => {
    onChange(icon);
    setOpen(false);
    setQuery('');
    buttonRef.current?.focus();
  };

  // Arrow keys move through the grid (five to a row)
  const onGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 5, ArrowUp: -5 }[e.key];
    if (!step) return;
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (at === -1) return;
    e.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, at + step))]?.focus();
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        data-testid="icon-picker"
        aria-expanded={open}
        aria-label={`Icon: ${current?.label ?? 'none'}`}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded border border-gray-300 px-2 py-1 text-left text-xs text-gray-700 hover:bg-gray-50"
      >
        {current ? (
          <LibraryIcon id={current.id} size={16} />
        ) : (
          <span
            className="h-4 w-4 rounded border border-dashed border-gray-300"
            aria-hidden="true"
          />
        )}
        <span className="flex-1 truncate">{current?.label ?? 'None'}</span>
        <span className="text-gray-400" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div
          ref={gridRef}
          role="group"
          aria-label="Choose an icon"
          className="mt-1 rounded-lg border border-gray-200 bg-white p-2 shadow-sm"
        >
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && shown[0]) choose(shown[0].id);
            }}
            placeholder="Search icons…"
            aria-label="Search icons"
            className="mb-2 w-full rounded border border-gray-300 px-2 py-1 text-xs focus:border-blue-400 focus:outline-none"
          />
          <div
            className="grid max-h-56 grid-cols-5 gap-1 overflow-y-auto"
            role="group"
            aria-label="Icons"
            onKeyDown={onGridKeyDown}
          >
            {!query && (
              <button
                type="button"
                aria-label="No icon"
                title="No icon"
                aria-pressed={!value}
                onClick={() => choose('')}
                className={`flex h-9 items-center justify-center rounded border text-[10px] text-gray-500 ${
                  !value ? 'border-blue-400 bg-blue-50' : 'border-transparent hover:bg-gray-100'
                }`}
              >
                None
              </button>
            )}
            {shown.map((o) => (
              <button
                key={o.id}
                type="button"
                aria-label={o.label}
                title={o.label}
                aria-pressed={o.id === value}
                onClick={() => choose(o.id)}
                className={`flex h-9 items-center justify-center rounded border text-gray-700 ${
                  o.id === value
                    ? 'border-blue-400 bg-blue-50'
                    : 'border-transparent hover:bg-gray-100'
                }`}
              >
                <LibraryIcon id={o.id} size={20} />
              </button>
            ))}
            {shown.length === 0 && (
              <p className="col-span-5 py-3 text-center text-xs text-gray-400">
                No icon called that
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
