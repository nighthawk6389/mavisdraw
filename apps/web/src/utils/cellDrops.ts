import type { MavisElement, TableElement } from '@mavisdraw/types';
import { cellUnder, isFrame, isTable, settledIn, sitsInCell, type CellRef } from '@mavisdraw/math';

/**
 * Shapes put in a table's cells, by dropping, placing or pasting them there,
 * or by making them larger: the cell makes room for them.
 */

export interface CellTarget {
  table: TableElement;
  cell: CellRef;
}

interface Update {
  id: string;
  changes: Partial<MavisElement>;
}

const isConnector = (el: MavisElement) => el.type === 'arrow' || el.type === 'line';

/** What goes in a cell as one: a whole group, or a shape. Not connectors, frames or tables. */
export function cellUnits(elements: readonly MavisElement[]): MavisElement[][] {
  const units = new Map<string, MavisElement[]>();
  for (const el of elements) {
    if (el.isDeleted || (el.type === 'text' && el.containerId)) continue;
    const key = el.groupIds[0] ?? el.id;
    units.set(key, [...(units.get(key) ?? []), el]);
  }
  return Array.from(units.values()).filter(
    (unit) => !unit.every(isConnector) && !unit.some((el) => isFrame(el) || isTable(el)),
  );
}

/** The middle and size of what's drawn (connectors in a group follow its shapes). */
function boxOf(unit: readonly MavisElement[]) {
  const shapes = unit.filter((el) => !isConnector(el));
  const x0 = Math.min(...shapes.map((el) => el.x));
  const y0 = Math.min(...shapes.map((el) => el.y));
  const x1 = Math.max(...shapes.map((el) => el.x + el.width));
  const y1 = Math.max(...shapes.map((el) => el.y + el.height));
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, area: (x1 - x0) * (y1 - y0) };
}

/** The cell this would go in where it is now: of the innermost of these tables. */
export function cellTarget(
  unit: readonly MavisElement[],
  tables: readonly TableElement[],
): CellTarget | null {
  if (tables.length === 0) return null;
  const { x, y, area } = boxOf(unit);
  let found: CellTarget | null = null;
  let least = Infinity;
  for (const table of tables) {
    const size = table.width * table.height;
    if (table.isLocked || size >= least || size <= area) continue;
    const cell = cellUnder(table, x, y);
    if (!cell || !sitsInCell(table, unit)) continue;
    found = { table, cell };
    least = size;
  }
  return found;
}

/** Tables a shape can be put in the cells of: those on a diagram, but for some. */
export const tablesAmong = (
  elements: Iterable<MavisElement>,
  except: { has(id: string): boolean } = new Set(),
): TableElement[] =>
  Array.from(elements).filter(
    (el): el is TableElement => isTable(el) && !el.isDeleted && !except.has(el.id),
  );

/**
 * Makes room in their cells for these shapes, and puts them inside: one
 * after the other, as a cell that grows moves what's beside and below it.
 */
export function settleInCells(
  ids: Iterable<string>,
  diagramId: string,
  store: {
    elements: () => ReadonlyMap<string, MavisElement>;
    update: (updates: Update[]) => void;
  },
): boolean {
  const first = store.elements();
  const shapes = Array.from(ids).flatMap((id) => first.get(id) ?? []);
  const units = cellUnits(shapes.filter((el) => !el.isLocked && el.diagramId === diagramId));
  let settled = false;
  for (const unit of units) {
    const now = store.elements();
    const live = unit.flatMap((el) => now.get(el.id) ?? []);
    const tables = tablesAmong(now.values()).filter((t) => t.diagramId === diagramId);
    const target = cellTarget(live, tables);
    const fit = target && settledIn(target.table, live);
    if (!target || !fit) continue;
    const { rows, columns } = fit.table;
    store.update([
      { id: target.table.id, changes: { rows, columns } as Partial<MavisElement> },
      ...live.map((el) => ({ id: el.id, changes: { x: el.x + fit.dx, y: el.y + fit.dy } })),
    ]);
    settled = true;
  }
  return settled;
}

/** The connectors that join any of these shapes. */
export function joinedTo(
  unit: readonly MavisElement[],
  elements: readonly MavisElement[],
): MavisElement[] {
  const ids = new Set(unit.map((el) => el.id));
  return elements.filter(
    (el) =>
      (el.type === 'arrow' || el.type === 'line') &&
      [el.startBinding, el.endBinding].some((end) => end && ids.has(end.elementId)),
  );
}

/**
 * New stacking places, on top of everything, for a shape put in a cell from
 * beneath the table, and the connectors at it (they'd be hidden behind it
 * too). Empty when it's above the table already.
 */
export function raisedAbove(
  table: TableElement,
  unit: readonly MavisElement[],
  elements: readonly MavisElement[],
): Map<string, number> {
  const raised = new Map<string, number>();
  const at = new Map(elements.map((el, i) => [el.id, i]));
  const level = (el: MavisElement) => el.zIndex ?? Number.NEGATIVE_INFINITY;
  const isAbove = (el: MavisElement) =>
    level(el) === level(table)
      ? (at.get(el.id) ?? 0) > (at.get(table.id) ?? 0)
      : level(el) > level(table);
  if (unit.every(isAbove)) return raised;
  let top = 0;
  for (const el of elements) top = Math.max(top, el.zIndex ?? 0);
  const under = joinedTo(unit, elements).filter((el) => !isAbove(el));
  const order = (a: MavisElement, b: MavisElement) =>
    (a.zIndex ?? 0) - (b.zIndex ?? 0) || (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0);
  for (const el of [...under.sort(order), ...[...unit].sort(order)]) raised.set(el.id, ++top);
  return raised;
}
