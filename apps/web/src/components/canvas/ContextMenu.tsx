import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type {
  LinearElement,
  MavisElement,
  Point,
  PortalElement,
  RoutingMode,
  TableElement,
} from '@mavisdraw/types';
import { useSelectionStore } from '../../stores/selectionStore';
import { useElementsStore } from '../../stores/elementsStore';
import { useUIStore } from '../../stores/uiStore';
import { usePermissionStore } from '../../stores/permissionStore';
import { useDiagramStore } from '../../stores/diagramStore';
import { columnKind, hasName, isFrame, isTable, titleCount, type ColumnKind } from '@mavisdraw/math';
import { useCellStore } from '../../stores/cellStore';
import { mergedAmong, pickedIn, type PickedCells } from '../../editor/cells';
import {
  addBeside,
  canAddTrack,
  clearPicked,
  duplicatePicked,
  evenTracks,
  fillPicked,
  fitTracks,
  mergePicked,
  removePicked,
  saveTableAsCsv,
  sortBy,
  splitPicked,
  titlesOffered,
  toggleHeader,
} from '../../editor/tableEdits';
import { copyShapeLink, editSelectionLink, openLink, shownLink } from '../../editor/links';
import { getCanvasController } from './canvasController';
import * as actions from '../../editor/actions';
import { addStep, takesSteps } from '../../editor/flowStep';
import { shortcut } from '../../utils/platform';

export interface ContextMenuState {
  /** Position relative to the canvas container, in CSS pixels. */
  x: number;
  y: number;
  canvasPoint: Point;
  onElement: boolean;
}

type MenuItem =
  | {
      kind: 'item';
      id: string;
      label: string;
      hint?: string;
      checked?: boolean;
      danger?: boolean;
      run: () => void;
    }
  | { kind: 'separator'; id: string };

const ROUTING: { mode: RoutingMode; label: string }[] = [
  { mode: 'straight', label: 'Straight' },
  { mode: 'curved', label: 'Curved' },
  { mode: 'elbow', label: 'Elbow' },
];

const short = (name: string) => (name.length > 28 ? `${name.slice(0, 27)}…` : name);

/** What a right-click on a table's cells offers: first what's about them, then about the table. */
function cellItems(picked: PickedCells, canvasPoint: Point): MenuItem[] {
  const { table, rows, columns, whole } = picked;
  const items: MenuItem[] = [];
  const add = (
    id: string,
    label: string,
    run: () => void,
    more: { hint?: string; checked?: boolean; danger?: boolean } = {},
  ) => items.push({ kind: 'item', id, label, run, ...more });
  const sep = (id: string) => items.push({ kind: 'separator', id });

  if (whole !== 'column' && canAddTrack(table, 'row')) {
    add('row-above', 'Insert row above', () => addBeside(picked, 'row', 'before'));
    add('row-below', 'Insert row below', () => addBeside(picked, 'row', 'after'));
  }
  if (whole !== 'row' && canAddTrack(table, 'column')) {
    add('column-left', 'Insert column left', () => addBeside(picked, 'column', 'before'));
    add('column-right', 'Insert column right', () => addBeside(picked, 'column', 'after'));
  }
  sep('s-insert');
  if (picked.cells.length > 1) add('merge-cells', 'Merge cells', () => mergePicked(picked));
  if (mergedAmong(picked)) add('split-cells', 'Split merged cells', () => splitPicked(picked));
  if (whole && canAddTrack(table, whole, (whole === 'row' ? rows : columns).length)) {
    const count = (whole === 'row' ? rows : columns).length;
    add(
      `duplicate-${whole}`,
      count > 1 ? `Duplicate ${count} ${whole}s` : `Duplicate ${whole}`,
      () => duplicatePicked(picked, whole),
      { hint: shortcut('Mod+D') },
    );
  }
  if (!whole && rows.length > 1) {
    add('fill-down', 'Fill down', () => fillPicked(picked, 'row'), { hint: shortcut('Mod+D') });
  }
  if (!whole && columns.length > 1) {
    add('fill-right', 'Fill right', () => fillPicked(picked, 'column'));
  }
  sep('s-cells');
  headerItems(table, picked).forEach((item) => items.push(item));
  sep('s-titles');
  if (whole !== 'row' && columns.length === 1) {
    const [up, down] = SORTS[columnKind(table, columns[0])];
    add('sort-up', up, () => sortBy(table, columns[0], false));
    add('sort-down', down, () => sortBy(table, columns[0], true));
  }
  if (whole !== 'row') {
    const many = columns.length > 1;
    add('fit-columns', many ? 'Fit columns to their words' : 'Fit column to its words', () =>
      fitTracks(table, 'column', columns),
    );
    if (many) {
      add('even-columns', 'Make columns the same width', () => evenTracks(table, 'column', columns));
    }
  }
  if (whole !== 'column' && rows.length > 1) {
    add('even-rows', 'Make rows the same height', () => evenTracks(table, 'row', rows));
  }
  sep('s-size');
  const remove = (axis: 'row' | 'column', count: number) =>
    add(
      `delete-${axis}`,
      count > 1 ? `Delete ${count} ${axis}s` : `Delete ${axis}`,
      () => removePicked(picked, axis),
      { danger: true, ...(whole === axis ? { hint: shortcut('Delete') } : {}) },
    );
  add('cut', 'Cut', () => void actions.cut(), { hint: shortcut('Mod+X') });
  add('copy', 'Copy', () => void actions.copy(), { hint: shortcut('Mod+C') });
  add('paste', 'Paste', () => void actions.paste(canvasPoint), { hint: shortcut('Mod+V') });
  add('save-csv', 'Save as CSV', () => saveTableAsCsv(table));
  if (!whole) add('clear-cells', 'Clear', () => clearPicked(picked), { hint: shortcut('Delete') });
  sep('s-delete-cells');
  if (whole !== 'column') remove('row', rows.length);
  if (whole !== 'row') remove('column', columns.length);
  add('delete', 'Delete table', actions.deleteSelection, { danger: true });
  return items;
}

/** What sorting by a column is called, up and down, by what's in it. */
const SORTS: Record<ColumnKind, [string, string]> = {
  words: ['Sort A to Z', 'Sort Z to A'],
  numbers: ['Sort smallest first', 'Sort largest first'],
  dates: ['Sort oldest first', 'Sort newest first'],
};

/** Whether a table's first row, or column, holds titles; or its first few, when they're picked. */
function headerItems(table: TableElement, picked: PickedCells | null = null): MenuItem[] {
  return (['row', 'column'] as const).map((axis) => {
    const count = titlesOffered(table, axis, picked);
    const has = titleCount(table, axis);
    return {
      kind: 'item',
      id: `header-${axis}`,
      label: count > 1 ? `First ${count} ${axis}s are titles` : `First ${axis} is titles`,
      checked: count > 1 ? has === count : has > 0,
      run: () => toggleHeader(table, axis, count),
    };
  });
}

function buildItems(
  selected: MavisElement[],
  canvasPoint: Point,
  renderMode: 'sketchy' | 'clean',
  showGrid: boolean,
  snap: { grid: boolean; objects: boolean } = { grid: false, objects: true },
): MenuItem[] {
  const items: MenuItem[] = [];
  const sep = (id: string) => items.push({ kind: 'separator', id });

  if (selected.length > 0) {
    const locked = selected.every((el) => el.isLocked);
    const single = selected.length === 1 ? selected[0] : null;

    if (single?.type === 'portal' && (single as PortalElement).targetDiagramId) {
      items.push({
        kind: 'item',
        id: 'open-portal',
        label: 'Open nested diagram',
        hint: 'Double-click',
        run: () => getCanvasController()?.openPortal?.(single.id),
      });
      if (!locked) {
        items.push({
          kind: 'item',
          id: 'unpack',
          label: 'Replace with what’s inside',
          run: () => void actions.unpack(single.id),
        });
      }
      sep('s-portal');
    }

    if (single) {
      const link = shownLink(
        single.link,
        useDiagramStore.getState().diagrams,
        useElementsStore.getState().elements,
      );
      if (link) {
        items.push({
          kind: 'item',
          id: 'open-link',
          label: link.diagramId ? `Open “${short(link.name)}”` : `Open ${short(link.name)}`,
          run: () => openLink(link),
        });
      }
      if (!single.isLocked) {
        items.push({
          kind: 'item',
          id: 'edit-link',
          label: single.link ? 'Edit link…' : 'Add link…',
          hint: shortcut('Mod+Alt+K'),
          run: () => void editSelectionLink(),
        });
      }
    }
    if (single) {
      items.push({
        kind: 'item',
        id: 'copy-link',
        label: 'Copy link to this',
        run: () => void copyShapeLink(),
      });
      sep('s-link');
    }

    const frames = selected.filter(isFrame);
    if (hasName(single ?? undefined) && !single!.isLocked) {
      items.push({
        kind: 'item',
        id: 'rename',
        label: isFrame(single!) ? 'Rename frame' : 'Rename',
        hint: 'F2',
        run: () => getCanvasController()?.editLabel?.(single!.id),
      });
      sep('s-rename');
    }

    if (isTable(single ?? undefined) && !single!.isLocked) {
      headerItems(single as TableElement).forEach((item) => items.push(item));
      items.push({
        kind: 'item',
        id: 'save-csv',
        label: 'Save as CSV',
        run: () => saveTableAsCsv(single as TableElement),
      });
      sep('s-table');
    }

    const labelable =
      single &&
      !single.isLocked &&
      ['rectangle', 'ellipse', 'diamond', 'triangle', 'cylinder', 'queue', 'arrow', 'line', 'text'].includes(
        single.type,
      );
    if (labelable) {
      const hasLabel = single.type === 'text' || single.boundElements.some((b) => b.type === 'text');
      items.push({
        kind: 'item',
        id: 'edit-label',
        label: hasLabel ? 'Edit label' : 'Add label',
        hint: 'Enter',
        run: () => getCanvasController()?.editLabel?.(single.id),
      });
      sep('s-label');
    }

    items.push(
      { kind: 'item', id: 'cut', label: 'Cut', hint: shortcut('Mod+X'), run: actions.cut },
      { kind: 'item', id: 'copy', label: 'Copy', hint: shortcut('Mod+C'), run: actions.copy },
      {
        kind: 'item',
        id: 'paste',
        label: 'Paste',
        hint: shortcut('Mod+V'),
        run: () => void actions.paste(canvasPoint),
      },
      {
        kind: 'item',
        id: 'duplicate',
        label: 'Duplicate',
        hint: shortcut('Mod+D'),
        run: actions.duplicate,
      },
      {
        kind: 'item',
        id: 'copy-png',
        label: 'Copy as PNG',
        hint: shortcut('Shift+Alt+C'),
        run: () => void actions.copySelectionAsPng(),
      },
      {
        kind: 'item',
        id: 'copy-style',
        label: 'Copy style',
        hint: shortcut('Mod+Alt+C'),
        run: () => void actions.copyStyle(),
      },
      {
        kind: 'item',
        id: 'paste-style',
        label: 'Paste style',
        hint: shortcut('Mod+Alt+V'),
        run: actions.pasteStyle,
      },
    );
    sep('s-order');
    // (Frames are always beneath the rest)
    if (frames.length < selected.length) items.push(
      {
        kind: 'item',
        id: 'front',
        label: 'Bring to front',
        hint: shortcut('Mod+Shift+]'),
        run: () => actions.reorder('front'),
      },
      {
        kind: 'item',
        id: 'forward',
        label: 'Bring forward',
        hint: shortcut('Mod+]'),
        run: () => actions.reorder('forward'),
      },
      {
        kind: 'item',
        id: 'backward',
        label: 'Send backward',
        hint: shortcut('Mod+['),
        run: () => actions.reorder('backward'),
      },
      {
        kind: 'item',
        id: 'back',
        label: 'Send to back',
        hint: shortcut('Mod+Shift+['),
        run: () => actions.reorder('back'),
      },
    );

    if (single && (single.type === 'arrow' || single.type === 'line')) {
      sep('s-routing');
      if (takesSteps(single)) {
        items.push({
          kind: 'item',
          id: 'add-step',
          label: 'Add a step here',
          run: () => void addStep(single.id),
        });
      }
      items.push({
        kind: 'item',
        id: 'reverse',
        label: 'Reverse direction',
        run: () => actions.reverseConnectors(),
      });
      const current = (single as LinearElement).routingMode;
      if (current === 'elbow' && (single as LinearElement).elbowManualRoute) {
        items.push({
          kind: 'item',
          id: 'reset-route',
          label: 'Reset route',
          run: () => {
            const linear = single as LinearElement;
            useElementsStore.getState().updateElement(single.id, {
              points: [linear.points[0], linear.points[linear.points.length - 1]],
              elbowManualRoute: false,
            } as Partial<MavisElement>);
          },
        });
      }
      for (const r of ROUTING) {
        items.push({
          kind: 'item',
          id: `route-${r.mode}`,
          label: `${r.label} connector`,
          checked: current === r.mode,
          run: () => {
            const updates: Partial<LinearElement> = { routingMode: r.mode };
            const linear = single as LinearElement;
            if (linear.routingMode === 'elbow' && linear.elbowManualRoute) {
              updates.elbowManualRoute = false;
              updates.points = [linear.points[0], linear.points[linear.points.length - 1]];
            }
            useElementsStore.getState().updateElement(single.id, updates as Partial<MavisElement>);
          },
        });
      }
    }

    sep('s-structure');
    // (A table reads one way only)
    if (!selected.every(isTable)) items.push(
      {
        kind: 'item',
        id: 'flip-h',
        label: 'Flip horizontally',
        hint: shortcut('Shift+H'),
        run: () => actions.flip('horizontal'),
      },
      {
        kind: 'item',
        id: 'flip-v',
        label: 'Flip vertically',
        hint: shortcut('Shift+V'),
        run: () => actions.flip('vertical'),
      },
    );
    if (selected.length >= 2) {
      items.push({
        kind: 'item',
        id: 'tidy-selection',
        label: 'Tidy up selection',
        hint: shortcut('Shift+Alt+T'),
        run: () => void actions.tidyUp(),
      });
    }
    items.push({
      kind: 'item',
      id: 'frame-selection',
      label: 'Put in a frame',
      run: () => void actions.frameSelection(),
    });
    const nesting = actions.nestingOffered();
    if (nesting) items.push({ kind: 'item', id: 'nest', ...nesting });
    if (actions.canGroup()) {
      items.push({ kind: 'item', id: 'group', label: 'Group', hint: shortcut('Mod+G'), run: actions.group });
    }
    if (actions.canUngroup()) {
      items.push({
        kind: 'item',
        id: 'ungroup',
        label: 'Ungroup',
        hint: shortcut('Mod+Shift+G'),
        run: actions.ungroup,
      });
    }
    items.push({
      kind: 'item',
      id: 'lock',
      label: locked ? 'Unlock' : 'Lock',
      hint: shortcut('Mod+Shift+L'),
      run: actions.toggleLock,
    });
    sep('s-delete');
    items.push({
      kind: 'item',
      id: 'delete',
      label: frames.length === selected.length ? 'Delete frame, keep contents' : 'Delete',
      hint: shortcut('Delete'),
      danger: true,
      run: actions.deleteSelection,
    });
    if (frames.length > 0) {
      items.push({
        kind: 'item',
        id: 'delete-with-contents',
        label: 'Delete frame and contents',
        danger: true,
        run: actions.deleteWithContents,
      });
    }
  } else {
    items.push(
      {
        kind: 'item',
        id: 'paste',
        label: 'Paste',
        hint: shortcut('Mod+V'),
        run: () => void actions.paste(canvasPoint),
      },
      {
        kind: 'item',
        id: 'paste-in-place',
        label: 'Paste in place',
        hint: shortcut('Mod+Shift+V'),
        run: () => void actions.pasteInPlace(),
      },
      { kind: 'item', id: 'select-all', label: 'Select all', hint: shortcut('Mod+A'), run: actions.selectAll },
    );
    sep('s-view');
    items.push(
      { kind: 'item', id: 'fit', label: 'Zoom to fit', hint: shortcut('Shift+1'), run: actions.zoomToFit },
      {
        kind: 'item',
        id: 'tidy',
        label: 'Tidy up layout',
        hint: shortcut('Shift+Alt+T'),
        run: () => void actions.tidyUp(),
      },
      {
        kind: 'item',
        id: 'grid',
        label: 'Show grid',
        checked: showGrid,
        run: () => useUIStore.getState().toggleGrid(),
      },
      {
        kind: 'item',
        id: 'snap-grid',
        label: 'Snap to grid',
        checked: snap.grid,
        run: () => useUIStore.getState().toggleSnapToGrid(),
      },
      {
        kind: 'item',
        id: 'snap-objects',
        label: 'Snap to shapes',
        hint: 'Hold Ctrl/⌘ to skip',
        checked: snap.objects,
        run: () => useUIStore.getState().toggleSnapToObjects(),
      },
      {
        kind: 'item',
        id: 'sketchy',
        label: 'Hand-drawn style',
        checked: renderMode === 'sketchy',
        run: () =>
          useUIStore.getState().setRenderMode(renderMode === 'sketchy' ? 'clean' : 'sketchy'),
      },
      {
        kind: 'item',
        id: 'copy-png',
        label: 'Copy diagram as PNG',
        run: () => void actions.copySelectionAsPng(),
      },
    );
  }
  return items;
}

export default function ContextMenu({
  state,
  onClose,
}: {
  state: ContextMenuState;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: state.x, top: state.y });
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const elements = useElementsStore((s) => s.elements);
  const renderMode = useUIStore((s) => s.renderMode);
  const showGrid = useUIStore((s) => s.showGrid);
  const snapToGrid = useUIStore((s) => s.snapToGrid);
  const snapToObjects = useUIStore((s) => s.snapToObjects);

  const pickedCells = useCellStore((s) => s.picked);
  const editable = usePermissionStore((s) => s.canEdit);
  const items = useMemo(() => {
    const selected = Array.from(selectedIds)
      .map((id) => elements.get(id))
      .filter((el): el is MavisElement => !!el && !el.isDeleted);
    const [only] = selected;
    const cells =
      editable && selected.length === 1 && isTable(only) && !only.isLocked
        ? pickedIn(only, pickedCells)
        : null;
    if (cells) return cellItems(cells, state.canvasPoint);
    const all = buildItems(selected, state.canvasPoint, renderMode, showGrid, {
      grid: snapToGrid,
      objects: snapToObjects,
    });
    if (editable) return all;
    // Viewers: look, copy and navigate only
    const allowed = new Set(['open-portal', 'copy', 'copy-png', 'select-all', 'fit', 'grid', 'sketchy']);
    return all.filter((item) => item.kind === 'separator' || allowed.has(item.id));
  }, [
    selectedIds,
    elements,
    pickedCells,
    state.canvasPoint,
    renderMode,
    showGrid,
    snapToGrid,
    snapToObjects,
    editable,
  ]);

  // Keep the menu inside the canvas area
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const parent = menu?.offsetParent as HTMLElement | null;
    if (!menu || !parent) return;
    const maxLeft = parent.clientWidth - menu.offsetWidth - 8;
    const maxTop = parent.clientHeight - menu.offsetHeight - 8;
    setPosition({
      left: Math.max(8, Math.min(state.x, maxLeft)),
      top: Math.max(8, Math.min(state.y, maxTop)),
    });
  }, [state.x, state.y, items.length]);

  // Focus the first item, for keyboard users (highlighted only when the menu
  // was opened from the keyboard: focus-visible). Once: again on a later
  // render, it would take the arrow keys back to the top
  useEffect(() => {
    const menu = menuRef.current;
    const first = menu?.querySelector<HTMLButtonElement>('[role^="menuitem"]');
    // (A finger's menu has no item to start from: it would only look picked)
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    (coarse ? menu : first)?.focus({ preventScroll: true });
  }, []);

  // Close on outside click / Escape
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [],
    );
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? index + 1 : index - 1;
    buttons[(next + buttons.length) % buttons.length]?.focus({ preventScroll: true });
  };

  // Drop leading/trailing/double separators produced by conditional sections
  const visible = items.filter((item, i, arr) => {
    if (item.kind !== 'separator') return true;
    if (i === 0 || i === arr.length - 1) return false;
    return arr[i - 1].kind !== 'separator';
  });

  return (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label="Canvas actions"
      data-testid="context-menu"
      onKeyDown={onMenuKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      // No entrance animation (see BACKLOG: with one, a click after "Send to back" picked the shape behind)
      className="ui-popover absolute z-50 max-h-[calc(100%-16px)] min-w-[230px] overflow-y-auto p-1 outline-none"
      style={{ left: position.left, top: position.top }}
    >
      {visible.map((item) =>
        item.kind === 'separator' ? (
          <div key={item.id} role="separator" className="ui-menu-separator" />
        ) : (
          <button
            key={item.id}
            type="button"
            role={item.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
            aria-checked={item.checked}
            className={`ui-menu-item ${item.danger ? 'text-ui-danger' : ''}`}
            onClick={() => {
              item.run();
              onClose();
              getCanvasController()?.invalidate();
            }}
          >
            <span className="flex w-4 justify-center text-ui-accent" aria-hidden="true">
              {item.checked ? <Check size={14} strokeWidth={2.25} /> : null}
            </span>
            <span className="flex-1">{item.label}</span>
            {item.hint && <span className="ui-menu-hint">{item.hint}</span>}
          </button>
        ),
      )}
    </div>
  );
}
