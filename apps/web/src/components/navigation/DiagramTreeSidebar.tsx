import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Link as LinkIcon,
  MoreHorizontal,
  PencilLine,
  Plus,
  SquareArrowOutUpRight,
  Trash2,
} from 'lucide-react';
import { useDiagramStore } from '../../stores/diagramStore';
import { useUIStore } from '../../stores/uiStore';
import { useElementsStore } from '../../stores/elementsStore';
import { usePermissionStore } from '../../stores/permissionStore';
import { useCompact } from '../../hooks/useNarrow';
import { removedLevelsKey } from '../../editor/removedLevels';
import { addLevel, deleteLevel, renameLevel } from '../../editor/levels';
import { copyDiagramLink } from '../../editor/links';
import { PanelHeader } from '../ui/Panel';
import IconButton from '../ui/IconButton';
import NameField from '../ui/NameField';
import PointMenu from '../ui/PointMenu';
import type { MenuItem } from '../ui/Menu';
import { elementCountsKey, levelRows, parseCountsKey, type Fold, type LevelRow } from './levelTree';

/** The row a level is on (to move the keyboard's place there). */
const rowId = (diagramId: string) => `tree-node-${diagramId}`;

interface RowProps {
  row: LevelRow;
  isActive: boolean;
  /** Where Tab lands in the list */
  tabbable: boolean;
  /** Its name is being changed */
  editing: boolean;
  shapes: number;
  onOpen: (id: string) => void;
  onFold: (id: string, open: boolean) => void;
  onMenu: (id: string, at: { x: number; y: number }) => void;
  onRenamed: (id: string, name: string | null) => void;
}

const Row = React.memo(function Row({
  row: { diagram, depth, hasChildren, open },
  isActive,
  tabbable,
  editing,
  shapes,
  onOpen,
  onFold,
  onMenu,
  onRenamed,
}: RowProps) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div
      role="treeitem"
      aria-level={depth + 1}
      aria-expanded={hasChildren ? open : undefined}
      aria-selected={isActive}
      aria-current={isActive ? 'page' : undefined}
      aria-label={diagram.title}
      tabIndex={tabbable ? 0 : -1}
      data-testid={rowId(diagram.id)}
      data-level={diagram.id}
      style={{ paddingLeft: `${depth * 14 + 4}px` }}
      onClick={() => onOpen(diagram.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(diagram.id, { x: e.clientX, y: e.clientY });
      }}
      className={`group relative mx-1 flex h-7 cursor-pointer items-center rounded-md pr-1 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ui-accent coarse:h-11 coarse:text-sm ${
        isActive ? 'bg-ui-accent-soft font-semibold text-ui-accent' : 'text-ui-fg hover:bg-ui-hover'
      }`}
    >
      {hasChildren ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label={open ? `Fold ${diagram.title}` : `Unfold ${diagram.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onFold(diagram.id, !open);
          }}
          className="mr-0.5 flex size-5 shrink-0 items-center justify-center rounded text-ui-subtle hover:bg-ui-hover hover:text-ui-fg coarse:h-11 coarse:w-9"
        >
          <Chevron size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : (
        <span className="mr-0.5 w-5 shrink-0 coarse:w-9" aria-hidden="true" />
      )}
      {editing ? (
        <NameField
          name={diagram.title}
          label={`New name for ${diagram.title}`}
          onDone={(name) => onRenamed(diagram.id, name)}
          className="h-5 flex-1 text-xs font-normal coarse:h-9 coarse:text-sm"
        />
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate" title={diagram.title}>
            {diagram.title}
          </span>
          {shapes > 0 && (
            <span
              title={shapes === 1 ? '1 shape' : `${shapes} shapes`}
              className="ml-1 shrink-0 text-[10px] font-normal tabular-nums text-ui-subtle group-hover:hidden coarse:!inline"
            >
              {shapes}
            </span>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Actions for ${diagram.title}`}
            aria-haspopup="menu"
            onClick={(e) => {
              e.stopPropagation();
              const box = e.currentTarget.getBoundingClientRect();
              onMenu(diagram.id, { x: box.left, y: box.bottom + 4 });
            }}
            className="ml-1 hidden size-5 shrink-0 items-center justify-center rounded text-ui-subtle hover:bg-ui-border hover:text-ui-fg group-hover:flex coarse:!flex coarse:size-9"
          >
            <MoreHorizontal size={14} aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
});

/** The map's levels (its nested diagrams), as a list to go through and to change. */
function LevelList() {
  const compact = useCompact();
  const canEdit = usePermissionStore((s) => s.canEdit);
  const toggleDiagramTree = useUIStore((s) => s.toggleDiagramTree);
  const diagrams = useDiagramStore((s) => s.diagrams);
  const path = useDiagramStore((s) => s.diagramPath);
  const active = path[path.length - 1];
  // Subscribe to the counts only (a string), not the elements Map: moving
  // shapes must not re-render the list on every pointer move.
  const countsKey = useElementsStore((s) => elementCountsKey(s.elements));
  const counts = useMemo(() => parseCountsKey(countsKey), [countsKey]);

  const [folds, setFolds] = useState<ReadonlyMap<string, Fold>>(() => new Map());
  const [editing, setEditing] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; at: { x: number; y: number } } | null>(null);
  /** Where the arrow keys are in the list (the level on screen, until they're used) */
  const [cursor, setCursor] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Levels whose component was deleted aren't listed (undo brings them back)
  const removedKey = useElementsStore((s) =>
    removedLevelsKey(useDiagramStore.getState().diagrams, s.elements),
  );
  const rows = useMemo(() => {
    if (!removedKey) return levelRows(diagrams, path, folds);
    const removed = new Set(removedKey.split('|'));
    const shown = new Map(Array.from(diagrams).filter(([id]) => !removed.has(id)));
    return levelRows(shown, path, folds);
  }, [diagrams, removedKey, path, folds]);

  // The level on screen is always in sight in the list
  const rowOf = (id: string) =>
    listRef.current?.querySelector<HTMLElement>(`[data-level="${CSS.escape(id)}"]`);
  useEffect(() => {
    rowOf(active)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const actions = useMemo(
    () => ({
      open: (id: string) => {
        setCursor(null);
        useDiagramStore.getState().navigateToDiagram(id);
        // (On a phone it covers the diagram just picked)
        if (compact) toggleDiagramTree();
      },
      fold: (id: string, open: boolean) =>
        setFolds((prev) =>
          new Map(prev).set(id, { open, at: useDiagramStore.getState().activeDiagramId }),
        ),
      menu: (id: string, at: { x: number; y: number }) => setMenu({ id, at }),
      renamed: (id: string, name: string | null) => {
        setEditing(null);
        if (name) void renameLevel(id, name);
        // Back to the list, for the keyboard
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) rowOf(id)?.focus({ preventScroll: true });
        });
      },
      add: (id: string) => {
        if (compact) toggleDiagramTree();
        void addLevel(id);
      },
    }),
    [compact, toggleDiagramTree],
  );

  const items = (row: LevelRow): MenuItem[] => {
    const { id } = row.diagram;
    return [
      { id: 'open', label: 'Open', icon: SquareArrowOutUpRight, run: () => actions.open(id) },
      { id: 'link', label: 'Copy link', icon: LinkIcon, run: () => void copyDiagramLink(id) },
      ...(canEdit
        ? [
            {
              id: 'rename',
              label: 'Rename',
              hint: 'F2',
              icon: PencilLine,
              separated: true,
              run: () => setEditing(id),
            },
            { id: 'add', label: 'Add nested diagram', icon: Plus, run: () => actions.add(id) },
          ]
        : []),
      ...(canEdit && row.parentId
        ? [
            {
              id: 'delete',
              label: 'Delete',
              icon: Trash2,
              danger: true,
              separated: true,
              run: () => void deleteLevel(id),
            },
          ]
        : []),
    ];
  };

  const indexOf = (id: string | undefined) => rows.findIndex((r) => r.diagram.id === id);
  const current = Math.max(0, indexOf(cursor ?? active));
  const moveTo = (row: LevelRow | undefined) => {
    if (!row) return;
    setCursor(row.diagram.id);
    rowOf(row.diagram.id)?.focus();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    // The one with the focus, however it got it
    const focused = (e.target as HTMLElement).closest<HTMLElement>('[data-level]');
    const at = indexOf(focused?.dataset.level);
    const row = rows[at];
    if (!row || editing || e.ctrlKey || e.metaKey || e.altKey) return;
    const { id } = row.diagram;
    const keys: Record<string, () => void> = {
      ArrowDown: () => moveTo(rows[at + 1]),
      ArrowUp: () => moveTo(rows[at - 1]),
      Home: () => moveTo(rows[0]),
      End: () => moveTo(rows[rows.length - 1]),
      ArrowRight: () =>
        row.hasChildren && !row.open ? actions.fold(id, true) : moveTo(childOf(rows, at)),
      ArrowLeft: () =>
        row.open
          ? actions.fold(id, false)
          : moveTo(rows.find((r) => r.diagram.id === row.parentId)),
      Enter: () => actions.open(id),
      ' ': () => actions.open(id),
      F2: () => canEdit && setEditing(id),
      Delete: () => canEdit && row.parentId && void deleteLevel(id),
      Backspace: () => canEdit && row.parentId && void deleteLevel(id),
    };
    const run = keys[e.key];
    if (!run) return;
    // (The canvas has its own use for most of these)
    e.preventDefault();
    e.stopPropagation();
    run();
  };

  const menuRow = menu && rows.find((r) => r.diagram.id === menu.id);
  return (
    <aside
      aria-label="Diagrams"
      className="ui-side-panel z-10 w-56 select-none border-r"
      data-testid="diagram-tree-sidebar"
    >
      <PanelHeader
        title="Diagrams"
        actions={
          canEdit && (
            <IconButton
              label="Add nested diagram"
              icon={Plus}
              data-tip-align="end"
              onClick={() => actions.add(active)}
              className="size-7"
            />
          )
        }
        closeLabel="Close the diagram tree"
        onClose={toggleDiagramTree}
      />
      <div
        ref={listRef}
        role="tree"
        aria-label="Diagrams of this map"
        onKeyDown={onKeyDown}
        className="flex-1 overflow-y-auto py-1"
      >
        {rows.map((row, i) => (
          <Row
            key={row.diagram.id}
            row={row}
            isActive={row.diagram.id === active}
            tabbable={i === current}
            editing={editing === row.diagram.id}
            shapes={counts.get(row.diagram.id) ?? 0}
            onOpen={actions.open}
            onFold={actions.fold}
            onMenu={actions.menu}
            onRenamed={actions.renamed}
          />
        ))}
      </div>
      {menu && menuRow && (
        <PointMenu
          at={menu.at}
          label={`${menuRow.diagram.title} actions`}
          items={items(menuRow)}
          onClose={() => setMenu(null)}
        />
      )}
    </aside>
  );
}

const childOf = (rows: LevelRow[], at: number): LevelRow | undefined =>
  rows[at + 1]?.parentId === rows[at].diagram.id ? rows[at + 1] : undefined;

export default function DiagramTreeSidebar() {
  const shown = useUIStore((s) => s.showDiagramTree);
  return shown ? <LevelList /> : null;
}
