import type { MavisElement, RectangleElement } from '@mavisdraw/types';
import { isStickyNote } from '@mavisdraw/export/library';
import { cellKey, isTable, tableLayout } from '@mavisdraw/math';
import type { PickedCells } from '../../editor/cells';
import { labelFor } from '../../services/modelSync';

/** Shapes Tab moves between: everything on the diagram except labels (they go with their shape). */
export function tabbableShapes(elements: MavisElement[]): MavisElement[] {
  return elements.filter((el) => !el.isDeleted && !(el.type === 'text' && el.containerId));
}

/**
 * Where Tab (or Shift+Tab) goes from the current selection: the next shape
 * in stacking order, or null to leave the canvas (past the last one, so a
 * keyboard user is never trapped in it).
 */
export function nextTabStop(
  shapes: MavisElement[],
  selected: ReadonlySet<string>,
  backwards: boolean,
): string | null {
  if (shapes.length === 0) return null;
  const at = shapes.findIndex((el) => selected.has(el.id));
  if (at === -1) return backwards ? shapes[shapes.length - 1].id : shapes[0].id;
  const next = at + (backwards ? -1 : 1);
  return next >= 0 && next < shapes.length ? shapes[next].id : null;
}

const TYPE_NAMES: Record<string, string> = {
  rectangle: 'Rectangle',
  ellipse: 'Ellipse',
  diamond: 'Diamond',
  cylinder: 'Datastore',
  queue: 'Queue',
  line: 'Line',
  arrow: 'Arrow',
  freedraw: 'Drawing',
  text: 'Text',
  portal: 'Nested diagram',
  image: 'Image',
  triangle: 'Triangle',
  frame: 'Frame',
  table: 'Table',
};

/** What a screen reader says about the selection ("Rectangle “API” selected"). */
export function describeSelection(
  elements: Map<string, MavisElement>,
  selected: ReadonlySet<string>,
): string {
  if (selected.size === 0) return '';
  if (selected.size > 1) return `${selected.size} shapes selected`;
  const [id] = Array.from(selected);
  const el = elements.get(id);
  if (!el) return '';
  if (isTable(el)) {
    const { rows, columns } = tableLayout(el);
    return `Table, ${rows.length} rows and ${columns.length} columns, selected`;
  }
  const kind = isStickyNote(el as RectangleElement)
    ? 'Sticky note'
    : (TYPE_NAMES[el.type] ?? 'Shape');
  const label = el.type === 'text' ? (el as { text?: string }).text : labelFor(elements, id);
  const short = label ? label.trim().slice(0, 80) : '';
  return short ? `${kind} “${short}” selected` : `${kind} selected`;
}

/** What a screen reader says as cells are picked ("Row 2, column 1: Checkout"). */
export function describeCells(picked: PickedCells): string {
  const { table, rows, columns, cells, whole, from } = picked;
  const layout = tableLayout(table);
  const place = (tracks: { id: string }[], id: string) => tracks.findIndex((t) => t.id === id) + 1;
  const text = table.cells[cellKey(from.row, from.column)]?.text.trim();
  if (whole) {
    const [ids, tracks] = whole === 'row' ? [rows, layout.rows] : [columns, layout.columns];
    return ids.length > 1
      ? `${ids.length} ${whole}s selected`
      : `${whole === 'row' ? 'Row' : 'Column'} ${place(tracks, ids[0])} selected`;
  }
  if (cells.length > 1) {
    return `${rows.length} by ${columns.length} cells selected`;
  }
  const over = rows.length * columns.length > 1;
  const merged = over ? `, merged over ${rows.length} by ${columns.length} cells` : '';
  const at = `Row ${place(layout.rows, from.row)}, column ${place(layout.columns, from.column)}`;
  const where = `${at}${merged}`;
  return text ? `${where}: ${text.slice(0, 80)}` : `${where}, empty`;
}
