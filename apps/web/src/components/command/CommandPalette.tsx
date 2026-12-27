import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  Diagram,
  FrameElement,
  MavisElement,
  PortalElement,
  TextElement,
} from '@mavisdraw/types';
import { nameIn } from '@mavisdraw/llm';
import { useElementsStore } from '../../stores/elementsStore';
import { removedLevels } from '../../editor/removedLevels';
import { useDiagramStore } from '../../stores/diagramStore';
import { useSelectionStore } from '../../stores/selectionStore';
import { useRepoStore } from '../../repo/repoStore';
import { useUIStore } from '../../stores/uiStore';
import { useCanvasStyleStore } from '../../stores/canvasStyleStore';
import { useProposalsStore } from '../../stores/proposalsStore';
import { usePermissionStore } from '../../stores/permissionStore';
import { loadDiagramElements } from '../../services/diagramSync';
import { getCanvasController } from '../canvas/canvasController';
import * as actions from '../../editor/actions';
import { editSelectionLink } from '../../editor/links';
import { toggleFormat, toggleListFormat } from '../../editor/textFormat';
import { shortcut } from '../../utils/platform';
import { useThemeStore } from '../../stores/themeStore';
import { useModalDialog } from '../ui/useModalDialog';
import { clearPaletteDraft, peekPaletteDraft } from './PaletteLoading';

interface Result {
  id: string;
  kind: 'element' | 'diagram' | 'command';
  title: string;
  subtitle?: string;
  hint?: string;
  score: number;
  run: () => void | Promise<void>;
}

/** Human label for an element: its own text, its label, or its portal title. */
function labelOf(el: MavisElement, elements: Map<string, MavisElement>): string | null {
  if (el.type === 'portal') return (el as PortalElement).label || null;
  if (el.type === 'frame') return (el as FrameElement).name?.trim() || null;
  if (el.type === 'text') return (el as TextElement).containerId ? null : (el as TextElement).text;
  for (const b of el.boundElements) {
    if (b.type !== 'text') continue;
    const t = elements.get(b.id) as TextElement | undefined;
    if (t && !t.isDeleted && t.text.trim()) return t.text;
  }
  return null;
}

function pathTitle(diagrams: Map<string, Diagram>, id: string): string {
  const parts: string[] = [];
  let current: Diagram | undefined = diagrams.get(id);
  while (current && parts.length < 20) {
    parts.unshift(current.title);
    current = current.parentDiagramId ? diagrams.get(current.parentDiagramId) : undefined;
  }
  return parts.join(' › ');
}

/** Case-insensitive match; prefix and word-start matches rank higher. */
function score(text: string, query: string): number {
  if (!query) return 1;
  const t = text.toLowerCase();
  const q = query.toLowerCase();
  const idx = t.indexOf(q);
  if (idx < 0) return 0;
  if (idx === 0) return 3;
  if (/\W/.test(t[idx - 1])) return 2;
  return 1;
}

/** Commands that change the diagram: not offered to viewers. */
const EDITING_COMMANDS = new Set([
  'cmd-tidy',
  'cmd-mermaid',
  'cmd-repo',
  'cmd-template',
  'cmd-distribute-h',
  'cmd-distribute-v',
  'cmd-flip-h',
  'cmd-flip-v',
  'cmd-reverse',
  'cmd-group',
  'cmd-frame',
  'cmd-ungroup',
  'cmd-lock',
  'cmd-duplicate',
  'cmd-delete',
  'cmd-front',
  'cmd-back',
  'cmd-paste-style',
  'cmd-paste-in-place',
  'cmd-undo',
  'cmd-redo',
]);

async function goToDiagram(diagramId: string): Promise<void> {
  useSelectionStore.getState().clearSelection();
  useDiagramStore.getState().navigateToDiagram(diagramId);
  await loadDiagramElements(diagramId).catch(() => undefined);
  getCanvasController()?.zoomToFit();
}

async function goToElement(el: MavisElement): Promise<void> {
  if (useDiagramStore.getState().activeDiagramId !== el.diagramId) {
    useDiagramStore.getState().navigateToDiagram(el.diagramId);
  }
  // Labels are found by text, but the shape is what gets selected
  let target = el;
  if (el.type === 'text' && el.containerId) {
    target = useElementsStore.getState().elements.get(el.containerId) ?? el;
  }
  useSelectionStore.getState().select(target.id);
  // Let the canvas pick up the new diagram before zooming
  await new Promise((r) => requestAnimationFrame(r));
  getCanvasController()?.zoomToSelection();
}

export default function CommandPalette({ onClose }: { onClose: () => void }) {
  // What was typed while the palette was loading (more may come before it's
  // on screen: see below)
  const [query, setQuery] = useState(() => peekPaletteDraft().text);
  const tookDraft = useRef(false);
  /** Enter was pressed while it loaded, on this text: run its first match */
  const enterFor = useRef<string | null>(null);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, onClose);
  const listRef = useRef<HTMLUListElement>(null);
  const elements = useElementsStore((s) => s.elements);
  const diagrams = useDiagramStore((s) => s.diagrams);

  // Search the whole hierarchy: load diagrams that haven't been opened yet
  useEffect(() => {
    const input = inputRef.current;
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
    for (const id of useDiagramStore.getState().diagrams.keys()) {
      loadDiagramElements(id).catch(() => undefined);
    }
  }, []);

  const commands = useMemo<Omit<Result, 'score'>[]>(
    () => [
      {
        id: 'cmd-fit',
        kind: 'command',
        title: 'Zoom to fit',
        hint: shortcut('Shift+1'),
        run: actions.zoomToFit,
      },
      {
        id: 'cmd-tidy',
        kind: 'command',
        title: 'Tidy up layout',
        hint: shortcut('Shift+Alt+T'),
        run: actions.tidyUp,
      },
      {
        id: 'cmd-mermaid',
        kind: 'command',
        title: 'Import (file, JSON, Markdown or Mermaid)…',
        subtitle: 'Paste a .mavisdraw file or a map as text, or choose a file',
        run: () => useUIStore.getState().setShowImportDialog(true),
      },
      {
        id: 'cmd-repo',
        kind: 'command',
        title: 'Map a repository…',
        subtitle: 'Generate the architecture from code, or check the map against it',
        run: () => useRepoStore.getState().setDialogOpen(true),
      },
      {
        id: 'cmd-template',
        kind: 'command',
        title: 'Insert a template…',
        subtitle: 'C4, microservices, AWS, event-driven, data pipeline, SaaS — as nested maps',
        run: () => useUIStore.getState().setShowTemplateDialog(true),
      },
      {
        id: 'cmd-agent',
        kind: 'command',
        title: 'Connect a coding agent…',
        subtitle: 'Let Claude Code, Cursor and others read the map and propose updates (MCP)',
        run: () => useUIStore.getState().setShowAgentAccess(true),
      },
      {
        id: 'cmd-proposals',
        kind: 'command',
        title: 'Proposed map updates',
        subtitle: 'Review what coding agents proposed',
        run: () => useProposalsStore.getState().setPanelOpen(true),
      },
      {
        id: 'cmd-export',
        kind: 'command',
        title: 'Export…',
        hint: shortcut('Mod+Shift+E'),
        run: () => useUIStore.getState().toggleExportDialog(),
      },
      {
        id: 'cmd-canvas-style',
        kind: 'command',
        title: 'Toggle board look',
        subtitle: 'Cards on a grey board, or ink on white paper: only for you',
        run: () => {
          const store = useCanvasStyleStore.getState();
          store.setStyle(store.style === 'board' ? 'paper' : 'board');
        },
      },
      {
        id: 'cmd-sketchy',
        kind: 'command',
        title: 'Toggle hand-drawn style',
        run: () => {
          const ui = useUIStore.getState();
          ui.setRenderMode(ui.renderMode === 'sketchy' ? 'clean' : 'sketchy');
        },
      },
      {
        id: 'cmd-theme',
        kind: 'command',
        title: 'Toggle dark mode',
        hint: shortcut('Shift+Alt+D'),
        run: () => useThemeStore.getState().toggle(),
      },
      {
        id: 'cmd-minimap',
        kind: 'command',
        title: 'Toggle overview map',
        hint: 'M',
        run: () => useUIStore.getState().toggleMinimap(),
      },
      ...actions.ALIGN_SHORTCUTS.map((a) => ({
        id: `cmd-align-${a.alignment}`,
        kind: 'command' as const,
        title: `${a.label} (selection)`,
        hint: a.keys,
        run: () => actions.align(a.alignment),
      })),
      {
        id: 'cmd-distribute-h',
        kind: 'command',
        title: 'Distribute horizontally (equal gaps)',
        hint: 'Shift+Alt+H',
        run: () => actions.distribute('horizontal'),
      },
      {
        id: 'cmd-distribute-v',
        kind: 'command',
        title: 'Distribute vertically (equal gaps)',
        hint: 'Shift+Alt+V',
        run: () => actions.distribute('vertical'),
      },
      {
        id: 'cmd-flip-h',
        kind: 'command',
        title: 'Flip horizontally (selection)',
        hint: shortcut('Shift+H'),
        run: () => actions.flip('horizontal'),
      },
      {
        id: 'cmd-flip-v',
        kind: 'command',
        title: 'Flip vertically (selection)',
        hint: shortcut('Shift+V'),
        run: () => actions.flip('vertical'),
      },
      {
        id: 'cmd-reverse',
        kind: 'command',
        title: 'Reverse connector direction (selection)',
        run: () => actions.reverseConnectors(),
      },
      {
        id: 'cmd-group',
        kind: 'command',
        title: 'Group (selection)',
        hint: shortcut('Mod+G'),
        run: actions.group,
      },
      {
        id: 'cmd-frame',
        kind: 'command',
        title: 'Put in a frame (selection)',
        run: () => void actions.frameSelection(),
      },
      ...(
        [
          ['bold', 'Bold (selection)', 'Mod+B', () => toggleFormat('bold')],
          ['italic', 'Italic (selection)', 'Mod+I', () => toggleFormat('italic')],
          ['strike', 'Strikethrough (selection)', 'Mod+Shift+X', () => toggleFormat('strike')],
          ['code', 'Code (selection)', 'Mod+E', () => toggleFormat('code')],
          ['bullets', 'Bulleted list (selection)', 'Mod+Shift+8', () => toggleListFormat('bullet')],
          ['numbers', 'Numbered list (selection)', 'Mod+Shift+7', () => toggleListFormat('number')],
        ] as const
      ).map(([id, title, keys, run]) => ({
        id: `cmd-${id}`,
        kind: 'command' as const,
        title,
        subtitle: 'The text in the selected shapes',
        hint: shortcut(keys),
        run: () => void run(),
      })),
      {
        id: 'cmd-link',
        kind: 'command',
        title: 'Add or edit link (selection)',
        subtitle: 'To a web page, or to another diagram of this project',
        hint: shortcut('Mod+Alt+K'),
        run: () => void editSelectionLink(),
      },
      {
        id: 'cmd-ungroup',
        kind: 'command',
        title: 'Ungroup (selection)',
        hint: shortcut('Mod+Shift+G'),
        run: actions.ungroup,
      },
      {
        id: 'cmd-lock',
        kind: 'command',
        title: 'Lock or unlock (selection)',
        hint: shortcut('Mod+Shift+L'),
        run: actions.toggleLock,
      },
      {
        id: 'cmd-duplicate',
        kind: 'command',
        title: 'Duplicate (selection)',
        hint: shortcut('Mod+D'),
        run: actions.duplicate,
      },
      {
        id: 'cmd-delete',
        kind: 'command',
        title: 'Delete (selection)',
        hint: 'Delete',
        run: actions.deleteSelection,
      },
      {
        id: 'cmd-front',
        kind: 'command',
        title: 'Bring to front (selection)',
        hint: shortcut('Mod+Shift+]'),
        run: () => actions.reorder('front'),
      },
      {
        id: 'cmd-back',
        kind: 'command',
        title: 'Send to back (selection)',
        hint: shortcut('Mod+Shift+['),
        run: () => actions.reorder('back'),
      },
      {
        id: 'cmd-copy-style',
        kind: 'command',
        title: 'Copy style',
        hint: shortcut('Mod+Alt+C'),
        run: () => void actions.copyStyle(),
      },
      {
        id: 'cmd-paste-style',
        kind: 'command',
        title: 'Paste style (onto the selection)',
        hint: shortcut('Mod+Alt+V'),
        run: actions.pasteStyle,
      },
      {
        id: 'cmd-paste-in-place',
        kind: 'command',
        title: 'Paste in place',
        hint: shortcut('Mod+Shift+V'),
        run: () => void actions.pasteInPlace(),
      },
      {
        id: 'cmd-select-all',
        kind: 'command',
        title: 'Select all',
        hint: shortcut('Mod+A'),
        run: actions.selectAll,
      },
      {
        id: 'cmd-undo',
        kind: 'command',
        title: 'Undo',
        hint: shortcut('Mod+Z'),
        run: () => useElementsStore.getState().undo(),
      },
      {
        id: 'cmd-redo',
        kind: 'command',
        title: 'Redo',
        hint: shortcut('Mod+Shift+Z'),
        run: () => useElementsStore.getState().redo(),
      },
      {
        id: 'cmd-tree',
        kind: 'command',
        title: 'Toggle diagram tree',
        hint: shortcut('Alt+1'),
        run: () => useUIStore.getState().toggleDiagramTree(),
      },
      {
        id: 'cmd-shortcuts',
        kind: 'command',
        title: 'Keyboard shortcuts',
        subtitle: 'Every shortcut on one page',
        hint: '?',
        run: () => useUIStore.getState().setShowShortcuts(true),
      },
      {
        id: 'cmd-mouse-wheel',
        kind: 'command',
        title:
          useUIStore.getState().mouseWheel === 'scroll'
            ? 'Mouse wheel: zoom (it scrolls now)'
            : 'Mouse wheel: scroll the canvas (it zooms now)',
        hint: 'Ctrl/⌘ + wheel zooms either way',
        run: () => {
          const ui = useUIStore.getState();
          ui.setMouseWheel(ui.mouseWheel === 'scroll' ? 'zoom' : 'scroll');
        },
      },
      {
        id: 'cmd-grid',
        kind: 'command',
        title: 'Toggle grid',
        run: () => useUIStore.getState().toggleGrid(),
      },
      {
        id: 'cmd-snap-grid',
        kind: 'command',
        title: 'Toggle snap to grid',
        run: () => useUIStore.getState().toggleSnapToGrid(),
      },
      {
        id: 'cmd-snap-objects',
        kind: 'command',
        title: 'Toggle snap to shapes (smart guides)',
        run: () => useUIStore.getState().toggleSnapToObjects(),
      },
      {
        id: 'cmd-history',
        kind: 'command',
        title: 'Version history',
        run: () => useUIStore.getState().toggleVersionHistory(),
      },
      {
        id: 'cmd-copy-png',
        kind: 'command',
        title: 'Copy as PNG',
        hint: shortcut('Shift+Alt+C'),
        run: () => void actions.copySelectionAsPng(),
      },
    ],
    [],
  );

  const results = useMemo<Result[]>(() => {
    const q = query.trim();
    const out: Result[] = [];

    const removed = removedLevels(diagrams, useElementsStore.getState().elements);
    for (const d of diagrams.values()) {
      if (removed.has(d.id)) continue;
      const s = score(d.title, q);
      if (s > 0) {
        out.push({
          id: `d-${d.id}`,
          kind: 'diagram',
          title: d.title,
          subtitle: pathTitle(diagrams, d.id),
          score: s + 0.5,
          run: () => goToDiagram(d.id),
        });
      }
    }

    if (q) {
      for (const el of elements.values()) {
        if (el.isDeleted || el.type === 'portal') continue;
        const label = labelOf(el, elements);
        if (!label) continue;
        // By its name; else by a word in the list under it
        const name = (el.type === 'text' ? label : nameIn(el, label)) ?? label;
        const s = score(name, q) || score(label, q) / 2;
        if (s > 0) {
          out.push({
            id: `e-${el.id}`,
            kind: 'element',
            title: name.replace(/\s+/g, ' '),
            subtitle: (el.type === 'frame' ? 'Frame in ' : '') + pathTitle(diagrams, el.diagramId),
            score: s,
            run: () => goToElement(el),
          });
        }
      }
    }

    const editable = usePermissionStore.getState().canEdit;
    for (const c of commands) {
      if (!editable && (EDITING_COMMANDS.has(c.id) || c.id.startsWith('cmd-align-'))) continue;
      const s = score(c.title, q);
      if (s > 0) out.push({ ...c, score: q ? s - 0.25 : 0 });
    }

    return out.sort((a, b) => b.score - a.score).slice(0, 50);
  }, [query, elements, diagrams, commands]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (result: Result | undefined) => {
    if (!result) return;
    onClose();
    void result.run();
  };

  // On screen: what was typed while loading is ours now. React can render
  // the palette a while before it shows it, and until then the loading box
  // still takes keys, so look again: more letters, or Enter, may have come
  // since the render (an Enter lost there left the palette sitting open)
  useEffect(() => {
    // Once: StrictMode runs this twice, and the second would find it cleared
    if (tookDraft.current) return;
    tookDraft.current = true;
    const draft = peekPaletteDraft();
    clearPaletteDraft();
    setQuery(draft.text);
    if (draft.enter) enterFor.current = draft.text;
  }, []);
  // That Enter runs the first match, once the results are for what was typed
  useEffect(() => {
    if (enterFor.current === null || enterFor.current !== query) return;
    enterFor.current = null;
    choose(results[0]);
  });

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const kindLabel = { element: 'Shape', diagram: 'Diagram', command: 'Command' } as const;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-[rgb(10_12_18/0.36)] backdrop-blur-[3px] animate-fade-in pt-[12vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-[560px] max-w-[calc(100vw-32px)] overflow-hidden rounded-2xl border border-ui-border bg-ui-surface shadow-dialog animate-dialog-in"
      >
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded="true"
          aria-controls="command-results"
          aria-activedescendant={results[active] ? `cmd-${results[active].id}` : undefined}
          aria-label="Search shapes, diagrams and commands"
          placeholder="Jump to a shape or diagram, or run a command…"
          className="w-full border-b border-ui-border px-4 py-3 text-base outline-none"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        <ul
          id="command-results"
          role="listbox"
          ref={listRef}
          className="max-h-[50vh] overflow-y-auto py-1"
        >
          {results.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-ui-subtle">No matches</li>
          )}
          {results.map((r, i) => (
            <li
              key={r.id}
              id={`cmd-${r.id}`}
              role="option"
              aria-selected={i === active}
              data-index={i}
              className={`flex cursor-pointer items-center gap-3 px-4 py-2 text-sm ${
                i === active ? 'bg-ui-accent-soft' : ''
              }`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(r);
              }}
            >
              <span className="w-16 shrink-0 text-xs uppercase tracking-wide text-ui-subtle">
                {kindLabel[r.kind]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-ui-fg">{r.title}</span>
                {r.subtitle && (
                  <span className="block truncate text-xs text-ui-subtle">{r.subtitle}</span>
                )}
              </span>
              {r.hint && <span className="text-xs text-ui-subtle">{r.hint}</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
