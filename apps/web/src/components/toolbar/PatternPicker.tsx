import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  PATTERN_TONES,
  searchStencils,
  stencilById,
  STENCILS,
  type StencilDefinition,
} from '@mavisdraw/export/library';
import { StencilPreview } from '../library/StencilPreview';

/** What a shape is drawn as: a plain shape, or a pattern (a box with a stencil). */
export type PatternChoice =
  | { type: 'rectangle'; stencil: null }
  | { type: 'ellipse'; stencil: null }
  | { type: 'diamond'; stencil: null }
  | { type: 'triangle'; stencil: null }
  | { type: 'cylinder'; stencil: null }
  | { type: 'queue'; stencil: null }
  | { type: 'rectangle'; stencil: StencilDefinition['id'] };

const PLAIN: Array<{
  key: string;
  label: string;
  choice: PatternChoice;
  outline: string;
  color?: string;
}> = [
  {
    key: 'box',
    label: 'Box',
    choice: { type: 'rectangle', stencil: null },
    outline: 'M 4 6 H 60 V 34 H 4 Z',
  },
  {
    key: 'ellipse',
    label: 'Ellipse',
    choice: { type: 'ellipse', stencil: null },
    outline: 'M 4 20 A 28 14 0 1 0 60 20 A 28 14 0 1 0 4 20 Z',
  },
  {
    key: 'diamond',
    label: 'Diamond',
    choice: { type: 'diamond', stencil: null },
    outline: 'M 32 4 L 60 20 L 32 36 L 4 20 Z',
  },
  {
    key: 'triangle',
    label: 'Triangle',
    choice: { type: 'triangle', stencil: null },
    outline: 'M 32 4 L 56 36 L 8 36 Z',
  },
  {
    key: 'database',
    label: 'Database',
    choice: { type: 'cylinder', stencil: null },
    outline: 'M 18 8 A 14 4 0 0 1 46 8 V 32 A 14 4 0 0 1 18 32 Z M 18 8 A 14 4 0 0 0 46 8',
    color: PATTERN_TONES.data.strokeColor,
  },
  {
    key: 'queue',
    label: 'Queue',
    choice: { type: 'queue', stencil: null },
    outline: 'M 10 10 H 52 A 4 10 0 0 1 52 30 H 10 A 4 10 0 0 1 10 10 Z M 52 10 A 4 10 0 0 0 52 30',
    color: PATTERN_TONES.messaging.strokeColor,
  },
];

const CATEGORIES = ['Messaging', 'Data', 'Systems'] as const;

/** A choice: what it looks like, its name under it, and what it means on hover. */
function Tile({
  label,
  title,
  selected,
  onClick,
  children,
}: {
  label: string;
  title: string;
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      aria-pressed={selected}
      onClick={onClick}
      className={`flex flex-col items-center gap-0.5 rounded border px-0.5 py-1 text-[10px] leading-tight text-ui-muted ${
        selected ? 'border-ui-accent bg-ui-accent-soft' : 'border-transparent hover:bg-ui-hover'
      }`}
    >
      {children}
      <span className="line-clamp-2 w-full break-words text-center">{label}</span>
    </button>
  );
}

/** A short name for a tile: "Topic (pub-sub)" → "Topic". */
export const shortName = (s: StencilDefinition) => s.name.replace(/\s*\(.*\)$/, '');

/**
 * Pick what a shape is drawn as by seeing it: a box, a database, a queue, or
 * one of the patterns (a topic, a dead-letter queue, a cache…), each with
 * what it means on hover. Opens in place like the icon picker; Escape or a
 * click elsewhere closes it, arrow keys move through it.
 */
export default function PatternPicker({
  value,
  onChange,
}: {
  /** The selection's: a pattern id, a plain shape type, or null when mixed. */
  value: { type: string; stencil: string | null } | null;
  onChange: (choice: PatternChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const current = value?.stencil ? STENCILS.find((s) => s.id === value.stencil) : undefined;
  const plain =
    value && !value.stencil ? PLAIN.find((p) => p.choice.type === value.type) : undefined;
  // A sticky note isn't one of the patterns, but it can become one
  const other = value?.stencil && !current ? stencilById(value.stencil) : null;
  const currentLabel = (current ?? other)?.name ?? plain?.label ?? 'Mixed';

  const shown = useMemo(() => searchStencils(query), [query]);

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
      buttonRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const choose = (choice: PatternChoice) => {
    onChange(choice);
    setOpen(false);
    setQuery('');
    buttonRef.current?.focus({ preventScroll: true });
  };

  // Arrow keys move through the tiles (three to a row)
  const onGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[e.key];
    if (!step) return;
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (at === -1) return;
    e.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, at + step))]?.focus({ preventScroll: true });
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        data-testid="pattern-picker"
        aria-expanded={open}
        aria-label={`Drawn as: ${currentLabel}`}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded border border-ui-border-strong px-2 py-1 text-left text-xs text-ui-fg hover:bg-ui-hover"
      >
        {current ? (
          <StencilPreview id={current.id} width={24} height={16} />
        ) : (
          <svg viewBox="0 0 64 40" width={24} height={16} aria-hidden="true">
            <path
              d={plain?.outline ?? PLAIN[0].outline}
              fill="none"
              stroke="currentColor"
              strokeWidth={3}
            />
          </svg>
        )}
        <span className="flex-1 truncate">{currentLabel}</span>
        <ChevronDown size={14} aria-hidden="true" className="shrink-0 text-ui-subtle" />
      </button>
      {open && (
        <div
          ref={gridRef}
          role="group"
          aria-label="Choose a shape"
          className="mt-1 rounded-lg border border-ui-border bg-ui-surface p-2 shadow-sm"
        >
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && shown[0])
                choose({ type: 'rectangle', stencil: shown[0].id });
            }}
            placeholder="Search: topic, DLQ, cache…"
            aria-label="Search patterns"
            className="mb-2 w-full rounded border border-ui-border-strong px-2 py-1 text-xs focus:border-ui-accent focus:outline-none"
          />
          <div className="max-h-72 overflow-y-auto" onKeyDown={onGridKeyDown}>
            {!query && (
              <div className="mb-1 grid grid-cols-3 gap-1" role="group" aria-label="Shapes">
                {PLAIN.map((p) => (
                  <Tile
                    key={p.key}
                    label={p.label}
                    title={p.label}
                    selected={!!plain && plain.key === p.key}
                    onClick={() => choose(p.choice)}
                  >
                    <svg viewBox="0 0 64 40" width={44} height={28} aria-hidden="true">
                      <path
                        d={p.outline}
                        fill={p.color ?? 'none'}
                        fillOpacity={0.1}
                        stroke={p.color ?? 'currentColor'}
                        strokeWidth={1.5}
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                  </Tile>
                ))}
              </div>
            )}
            {CATEGORIES.map((category) => {
              const inCategory = shown.filter((s) => s.category === category);
              if (inCategory.length === 0) return null;
              return (
                <div key={category} role="group" aria-label={category}>
                  <p className="mb-0.5 mt-1.5 text-[10px] font-semibold uppercase tracking-wide text-ui-subtle">
                    {category}
                  </p>
                  <div className="grid grid-cols-3 gap-1">
                    {inCategory.map((s) => (
                      <Tile
                        key={s.id}
                        label={shortName(s)}
                        title={`${s.name}: ${s.description}`}
                        selected={current?.id === s.id}
                        onClick={() => choose({ type: 'rectangle', stencil: s.id })}
                      >
                        <StencilPreview id={s.id} width={44} height={28} />
                      </Tile>
                    ))}
                  </div>
                </div>
              );
            })}
            {shown.length === 0 && (
              <p className="py-3 text-center text-xs text-ui-subtle">No pattern called that</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
