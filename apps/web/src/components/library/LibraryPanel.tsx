import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  patternColors,
  PROVIDERS,
  searchCatalog,
  searchShapes,
  searchStencils,
  type CatalogEntry,
  type Provider,
  type StencilDefinition,
} from '@mavisdraw/export/library';
import { useUIStore } from '../../stores/uiStore';
import {
  insertDatabaseTable,
  insertFromLibrary,
  insertPattern,
  LIBRARY_DRAG_TYPE,
  libraryDragData,
} from '../../editor/insertFromLibrary';
import { LibraryIcon } from './LibraryIcon';
import { PlainPreview, StencilPreview } from './StencilPreview';
import { shortName } from '../toolbar/ShapeChooser';
import { CloseButton } from '../ui/Panel';
import { useCompact } from '../../hooks/useNarrow';

type Tab = Provider | 'all' | 'patterns' | 'shapes';

const TABS: Tab[] = ['all', 'shapes', 'patterns', 'generic', 'aws', 'gcp', 'azure', 'kubernetes'];
const TAB_NAMES = { all: 'All', shapes: 'Shapes', patterns: 'Patterns' };
const CATEGORIES = ['Messaging', 'Data', 'Systems'] as const;
/** Patterns shown above the services when searching everything. */
const PATTERNS_IN_ALL = 6;

/** The shape each entry becomes, beside its name. */
function ShapeHint({ entry }: { entry: CatalogEntry }) {
  const color = entry.provider === 'generic' ? undefined : PROVIDERS[entry.provider].color;
  if (entry.stencil) {
    return (
      <span className="text-ui-subtle" title="Drawn as this pattern">
        <StencilPreview id={entry.stencil} width={28} height={18} color={color} />
      </span>
    );
  }
  if (entry.shape === 'rectangle') return null;
  return (
    <span title={entry.shape === 'cylinder' ? 'Drawn as a database' : 'Drawn as a queue'}>
      <PlainPreview
        type={entry.shape}
        width={28}
        height={18}
        color={color ?? patternColors({ type: entry.shape })?.strokeColor}
      />
    </span>
  );
}

/** Something to add as it will look, its short name under it, and what it means on hover. */
function Tile({
  id,
  name,
  short = name,
  description,
  drag,
  onAdd,
  children,
}: {
  id: string;
  name: string;
  short?: string;
  description: string;
  drag: Parameters<typeof libraryDragData>[0];
  onAdd: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid="library-pattern"
      data-pattern={id}
      onClick={onAdd}
      // ...or dragged to where it should go (Excalidraw, draw.io)
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(LIBRARY_DRAG_TYPE, libraryDragData(drag));
        e.dataTransfer.effectAllowed = 'copy';
      }}
      title={`${name}: ${description}`}
      aria-label={`Add ${name}`}
      className="flex flex-col items-center gap-1 rounded-md border border-transparent px-1 pb-1 pt-1.5 text-[11px] leading-tight text-ui-muted hover:border-ui-border hover:bg-ui-hover focus-visible:border-ui-accent/40"
    >
      <span className="text-ui-fg">{children}</span>
      <span className="line-clamp-2 w-full text-center">{short}</span>
    </button>
  );
}

function PatternTile({ stencil }: { stencil: StencilDefinition }) {
  return (
    <Tile
      id={stencil.id}
      name={stencil.name}
      short={shortName(stencil)}
      description={stencil.description}
      drag={{ kind: 'pattern', id: stencil.id }}
      onAdd={() => insertPattern(stencil)}
    >
      <StencilPreview id={stencil.id} width={60} height={36} />
    </Tile>
  );
}

const TABLE_WORDS = 'database table entity relationship er schema data model crow’s foot sql';

/** Whether a database's table is among what's shown; `database` mostly means the store. */
function tableFor(tab: Tab, sought: string): 'first' | 'last' | null {
  if (tab !== 'shapes' && (tab !== 'all' || !sought)) return null;
  if (!TABLE_WORDS.includes(sought)) return null;
  return sought && 'database'.startsWith(sought) ? 'last' : 'first';
}

/** A database's table, to fill in. */
function DatabaseTableTile() {
  return (
    <Tile
      id="database-table"
      name="Database table"
      description="Its name over its columns, with their keys and types"
      drag={{ kind: 'table', id: 'database' }}
      onAdd={() => insertDatabaseTable()}
    >
      <svg viewBox="0 0 60 36" width={60} height={36} fill="none" stroke="currentColor">
        <rect x="8.5" y="2.5" width="43" height="31" rx="3" />
        <path d="M8.5 11.5h43M8.5 18.5h43M8.5 25.5h43M17.5 11.5v22M37.5 11.5v22" opacity="0.55" />
        <path d="M12 7h17" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </Tile>
  );
}

function PatternGrid({
  patterns,
  grouped,
  table,
}: {
  patterns: StencilDefinition[];
  grouped: boolean;
  /** A database's table too: before them, or after when they're likelier meant. */
  table: 'first' | 'last' | null;
}) {
  if (!grouped) {
    return (
      <div className="grid grid-cols-3 gap-1 px-1">
        {table === 'first' && <DatabaseTableTile />}
        {patterns.map((s) => (
          <PatternTile key={s.id} stencil={s} />
        ))}
        {table === 'last' && <DatabaseTableTile />}
      </div>
    );
  }
  return (
    <>
      {CATEGORIES.map((category) => {
        const inCategory = patterns.filter((s) => s.category === category);
        if (inCategory.length === 0) return null;
        return (
          <section key={category} aria-label={category} className="px-1 pb-1">
            <h4 className="px-1 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-ui-subtle">
              {category}
            </h4>
            <div className="grid grid-cols-3 gap-1">
              {inCategory.map((s) => (
                <PatternTile key={s.id} stencil={s} />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

/**
 * Patterns (topics, dead-letter queues, caches…) and cloud services: search,
 * pick a tab, click to put one on the canvas (with its label, and a
 * service's icon and colour).
 */
export default function LibraryPanel() {
  const setShowLibrary = useUIStore((s) => s.setShowLibrary);
  const compact = useCompact();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('all');

  const entries = useMemo(() => {
    if (tab === 'patterns' || tab === 'shapes') return [];
    const found = searchCatalog(query);
    return tab === 'all' ? found : found.filter((e) => e.provider === tab);
  }, [query, tab]);

  // Every pattern on its own tab; the best few on top when searching everything
  const patterns = useMemo(() => {
    if (tab === 'patterns') return searchStencils(query);
    if (tab === 'shapes') return searchShapes(query);
    if (tab === 'all' && query.trim()) {
      return [...searchStencils(query), ...searchShapes(query)].slice(0, PATTERNS_IN_ALL);
    }
    return [];
  }, [query, tab]);

  const sought = query.trim().toLowerCase();
  const table = tableFor(tab, sought);
  const tiles = table !== null || patterns.length > 0;

  // Enter adds the first thing shown
  const addFirst = () => {
    if (table === 'first') insertDatabaseTable();
    else if (patterns[0]) insertPattern(patterns[0]);
    else if (entries[0]) insertFromLibrary(entries[0]);
  };

  // A popover: Escape or a click anywhere else closes it (it stays open
  // while you insert one shape after another)
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (panelRef.current?.contains(target)) return;
      // Its own toolbar button toggles it
      if (target?.closest('[data-testid="library-button"]')) return;
      setShowLibrary(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.stopPropagation();
      setShowLibrary(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [setShowLibrary]);

  return (
    <section
      ref={panelRef}
      data-testid="library-panel"
      aria-label="Shape library"
      className={`ui-popover flex w-80 flex-col max-sm:w-full ${compact ? 'max-h-full' : 'max-h-[70vh]'}`}
    >
      <header className="flex items-center gap-2 border-b border-ui-border p-2">
        <input
          type="search"
          // (A finger would get the keyboard, over what there is to pick)
          autoFocus={!compact}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') addFirst();
          }}
          placeholder="Search: topic, DLQ, Postgres, S3, Pod…"
          aria-label="Search the library"
          className="ui-input h-8 min-w-0 flex-1 px-2.5"
        />
        <CloseButton label="Close the library" onClick={() => setShowLibrary(false)} />
      </header>
      <nav
        className="flex flex-wrap gap-1 border-b border-ui-border px-2 py-1.5"
        aria-label="Patterns and providers"
      >
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
            className={`rounded px-2 py-0.5 text-xs coarse:px-2.5 coarse:py-1.5 ${
              tab === t
                ? 'bg-ui-accent-soft font-medium text-ui-accent'
                : 'text-ui-subtle hover:bg-ui-hover'
            }`}
          >
            {t in TAB_NAMES
              ? TAB_NAMES[t as keyof typeof TAB_NAMES]
              : PROVIDERS[t as Provider].label}
          </button>
        ))}
      </nav>
      <div
        className="flex-1 overflow-y-auto overscroll-contain"
        // On a phone it covers the canvas: out of the way of what was just added
        onClick={(e) => {
          if (compact && (e.target as Element).closest('button')) setShowLibrary(false);
        }}
      >
        {tiles && (
          <div data-testid="library-patterns" aria-label="Patterns" role="group" className="pb-1">
            {tab === 'all' && (
              <h4 className="px-3 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wide text-ui-subtle">
                Shapes and patterns
              </h4>
            )}
            <PatternGrid patterns={patterns} grouped={tab === 'patterns'} table={table} />
          </div>
        )}
        {tab === 'all' && tiles && entries.length > 0 && (
          <h4 className="border-t border-ui-border px-3 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wide text-ui-subtle">
            Services
          </h4>
        )}
        <ul className="p-1" role="list">
          {entries.length === 0 && !tiles && (
            <li className="px-3 py-6 text-center text-sm text-ui-subtle">Nothing called that</li>
          )}
          {entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                data-testid="library-item"
                data-entry={entry.id}
                onClick={() => insertFromLibrary(entry)}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(
                    LIBRARY_DRAG_TYPE,
                    libraryDragData({ kind: 'entry', id: entry.id }),
                  );
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-ui-hover coarse:py-2.5"
                title={`Add ${entry.name}${entry.provider === 'generic' ? '' : ` (${PROVIDERS[entry.provider].label})`}`}
              >
                <LibraryIcon id={entry.icon} color={PROVIDERS[entry.provider].color} />
                <span className="min-w-0 flex-1 truncate text-ui-fg">{entry.name}</span>
                <ShapeHint entry={entry} />
                {tab === 'all' && entry.provider !== 'generic' && (
                  <span className="text-[10px] text-ui-subtle">
                    {PROVIDERS[entry.provider].label}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
