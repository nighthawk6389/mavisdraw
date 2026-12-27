import { useMemo, useState } from 'react';
import {
  searchShapes,
  searchStencils,
  stencilById,
  STENCILS,
  type StencilDefinition,
} from '@mavisdraw/export/library';
import { StencilPreview } from '../library/StencilPreview';
import {
  GENERAL_SHAPES,
  PLAIN_SHAPES,
  sameShape,
  shapeName,
  type ShapeChoice,
} from '../../editor/shapeChoice';

const CATEGORIES = ['Messaging', 'Data', 'Systems'] as const;

/** A short name for a tile: "Topic (pub-sub)" → "Topic". */
export const shortName = (s: { name: string }) => s.name.replace(/\s*\(.*\)$/, '');

/** Any shape, drawn small: a plain one, a general one or a pattern. */
export function ShapeGlyph({
  choice,
  width,
  height,
  color,
  strokeWidth = 1.5,
}: {
  choice: { type: string; stencil: string | null } | null;
  width: number;
  height: number;
  /** Instead of its own (a pattern's tone, else the text's) */
  color?: string;
  strokeWidth?: number;
}) {
  if (choice?.stencil && stencilById(choice.stencil)) {
    return <StencilPreview id={choice.stencil} width={width} height={height} color={color} />;
  }
  const plain = PLAIN_SHAPES.find((p) => p.choice.type === choice?.type) ?? PLAIN_SHAPES[0];
  const ink = color ?? plain.color;
  return (
    <svg viewBox="0 0 64 40" width={width} height={height} aria-hidden="true" className="shrink-0">
      <path
        d={plain.outline}
        fill={ink ?? 'none'}
        fillOpacity={0.1}
        stroke={ink ?? 'currentColor'}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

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

/** Arrow keys move through a grid of buttons, `columns` to a row. */
export function moveInGrid(e: React.KeyboardEvent<HTMLElement>, columns: number): void {
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[e.key];
  if (!step) return;
  const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  if (at === -1) return;
  e.preventDefault();
  e.stopPropagation();
  items[Math.max(0, Math.min(items.length - 1, at + step))]?.focus({ preventScroll: true });
}

/**
 * Every shape to pick from, with a search: the plain ones, the general ones
 * (a hexagon, a cloud…) and the patterns (a topic, a cache…), each with
 * what it means on hover.
 */
export default function ShapeChooser({
  value,
  onChoose,
}: {
  /** What's drawn now (null: several different ones, or nothing). */
  value: { type: string; stencil: string | null } | null;
  onChoose: (choice: ShapeChoice) => void;
}) {
  const [query, setQuery] = useState('');
  const patterns = useMemo(() => searchStencils(query), [query]);
  const shapes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const general = new Set<string>(searchShapes(query).map((s) => s.id));
    return [
      ...PLAIN_SHAPES.filter((p) => p.label.toLowerCase().includes(q)),
      ...GENERAL_SHAPES.filter((g) => general.has(g.key)),
    ];
  }, [query]);
  const pattern = (s: StencilDefinition): ShapeChoice => ({ type: 'rectangle', stencil: s.id });
  const first = patterns[0] ? pattern(patterns[0]) : shapes[0]?.choice;
  // What a search is for reads best on top; browsing starts with the plain shapes
  const shapeGroup = shapes.length > 0 && (
    <div className="mb-1 grid grid-cols-3 gap-1" role="group" aria-label="Shapes">
      {shapes.map((p) => (
        <Tile
          key={p.key}
          label={p.label}
          title={stencilById(p.choice.stencil)?.description ?? p.label}
          selected={sameShape(value, p.choice)}
          onClick={() => onChoose(p.choice)}
        >
          <ShapeGlyph choice={p.choice} width={44} height={28} />
        </Tile>
      ))}
    </div>
  );

  return (
    <div role="group" aria-label="Choose a shape">
      <input
        type="search"
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && query && first) onChoose(first);
        }}
        placeholder="Search: hexagon, topic, cache…"
        aria-label="Search shapes"
        className="mb-2 w-full rounded border border-ui-border-strong bg-ui-surface px-2 py-1 text-xs text-ui-fg focus:border-ui-accent focus:outline-none"
      />
      <div className="max-h-72 overflow-y-auto" onKeyDown={(e) => moveInGrid(e, 3)}>
        {!query && shapeGroup}
        {CATEGORIES.map((category) => {
          const inCategory = patterns.filter((s) => s.category === category);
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
                    selected={value?.stencil === s.id}
                    onClick={() => onChoose(pattern(s))}
                  >
                    <StencilPreview id={s.id} width={44} height={28} />
                  </Tile>
                ))}
              </div>
            </div>
          );
        })}
        {query && shapeGroup}
        {shapes.length === 0 && patterns.length === 0 && (
          <p className="py-3 text-center text-xs text-ui-subtle">No shape called that</p>
        )}
      </div>
    </div>
  );
}

/** A selection's shape by name: "Mixed" for several different ones. */
export const nameOfChoice = (value: { type: string; stencil: string | null } | null) =>
  value ? (STENCILS.find((s) => s.id === value.stencil)?.name ?? shapeName(value)) : 'Mixed';
