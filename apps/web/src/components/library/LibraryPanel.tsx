import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PROVIDERS,
  searchCatalog,
  searchStencils,
  type CatalogEntry,
  type Provider,
  type StencilDefinition,
} from '@mavisdraw/export/library';
import { useUIStore } from '../../stores/uiStore';
import { insertFromLibrary, insertPattern } from '../../editor/insertFromLibrary';
import { LibraryIcon } from './LibraryIcon';
import { StencilPreview } from './StencilPreview';
import { shortName } from '../toolbar/PatternPicker';

type Tab = Provider | 'all' | 'patterns';

const TABS: Tab[] = ['all', 'patterns', 'generic', 'aws', 'gcp', 'azure', 'kubernetes'];
const CATEGORIES = ['Messaging', 'Data', 'Systems'] as const;
/** Patterns shown above the services when searching everything. */
const PATTERNS_IN_ALL = 6;

/** The shape each entry becomes, beside its name. */
function ShapeHint({ entry }: { entry: CatalogEntry }) {
  if (entry.stencil) {
    return (
      <span className="text-gray-400" title="Drawn as this pattern">
        <StencilPreview
          id={entry.stencil}
          width={28}
          height={18}
          color={entry.provider === 'generic' ? undefined : PROVIDERS[entry.provider].color}
        />
      </span>
    );
  }
  if (entry.shape === 'rectangle') return null;
  return (
    <span className="text-[10px] uppercase tracking-wide text-gray-400">
      {entry.shape === 'cylinder' ? 'datastore' : 'queue'}
    </span>
  );
}

/** A pattern as it will look, its short name under it, and what it means on hover. */
function PatternTile({ stencil }: { stencil: StencilDefinition }) {
  return (
    <button
      type="button"
      data-testid="library-pattern"
      data-pattern={stencil.id}
      onClick={() => insertPattern(stencil)}
      title={`${stencil.name}: ${stencil.description}`}
      aria-label={`Add ${stencil.name}`}
      className="flex flex-col items-center gap-1 rounded-md border border-transparent px-1 pb-1 pt-1.5 text-[11px] leading-tight text-gray-600 hover:border-gray-200 hover:bg-gray-50 focus-visible:border-blue-300"
    >
      <span className="text-gray-700">
        <StencilPreview id={stencil.id} width={60} height={36} />
      </span>
      <span className="line-clamp-2 w-full text-center">{shortName(stencil)}</span>
    </button>
  );
}

function PatternGrid({ patterns, grouped }: { patterns: StencilDefinition[]; grouped: boolean }) {
  if (!grouped) {
    return (
      <div className="grid grid-cols-3 gap-1 px-1">
        {patterns.map((s) => (
          <PatternTile key={s.id} stencil={s} />
        ))}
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
            <h4 className="px-1 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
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
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('all');

  const entries = useMemo(() => {
    if (tab === 'patterns') return [];
    const found = searchCatalog(query);
    return tab === 'all' ? found : found.filter((e) => e.provider === tab);
  }, [query, tab]);

  // Every pattern on its own tab; the best few on top when searching everything
  const patterns = useMemo(() => {
    if (tab === 'patterns') return searchStencils(query);
    if (tab === 'all' && query.trim()) return searchStencils(query).slice(0, PATTERNS_IN_ALL);
    return [];
  }, [query, tab]);

  // Enter adds the first thing shown
  const addFirst = () => {
    if (patterns[0]) insertPattern(patterns[0]);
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
      className="flex max-h-[70vh] w-80 flex-col rounded-lg border border-gray-200 bg-white shadow-lg"
    >
      <header className="flex items-center gap-2 border-b border-gray-100 p-2">
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') addFirst();
          }}
          placeholder="Search: topic, DLQ, Postgres, S3, Pod…"
          aria-label="Search the library"
          className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-sm focus:border-blue-400 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setShowLibrary(false)}
          className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          aria-label="Close the library"
        >
          ×
        </button>
      </header>
      <nav
        className="flex flex-wrap gap-1 border-b border-gray-100 px-2 py-1.5"
        aria-label="Patterns and providers"
      >
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
            className={`rounded px-2 py-0.5 text-xs ${
              tab === t ? 'bg-blue-50 font-medium text-blue-700' : 'text-gray-500 hover:bg-gray-50'
            }`}
          >
            {t === 'all' ? 'All' : t === 'patterns' ? 'Patterns' : PROVIDERS[t].label}
          </button>
        ))}
      </nav>
      <div className="flex-1 overflow-y-auto">
        {patterns.length > 0 && (
          <div data-testid="library-patterns" aria-label="Patterns" role="group" className="pb-1">
            {tab === 'all' && (
              <h4 className="px-3 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                Patterns
              </h4>
            )}
            <PatternGrid patterns={patterns} grouped={tab === 'patterns'} />
          </div>
        )}
        {tab === 'all' && patterns.length > 0 && entries.length > 0 && (
          <h4 className="border-t border-gray-100 px-3 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
            Services
          </h4>
        )}
        <ul className="p-1" role="list">
          {entries.length === 0 && patterns.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-gray-400">Nothing called that</li>
          )}
          {entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                data-testid="library-item"
                data-entry={entry.id}
                onClick={() => insertFromLibrary(entry)}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-gray-50"
                title={`Add ${entry.name}${entry.provider === 'generic' ? '' : ` (${PROVIDERS[entry.provider].label})`}`}
              >
                <LibraryIcon id={entry.icon} color={PROVIDERS[entry.provider].color} />
                <span className="min-w-0 flex-1 truncate text-gray-800">{entry.name}</span>
                <ShapeHint entry={entry} />
                {tab === 'all' && entry.provider !== 'generic' && (
                  <span className="text-[10px] text-gray-400">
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
