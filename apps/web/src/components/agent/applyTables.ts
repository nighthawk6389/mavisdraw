import type {
  MavisElement,
  ProposedHold,
  ProposedTable,
  ProposedTableEdit,
  TableElement,
} from '@mavisdraw/types';
import {
  cellNumbered,
  cellsHeld,
  NO_TABLE_EDIT,
  readTable,
  sameCell,
  tableEdit,
  withLooks,
  withTableEdit,
  noLooks,
} from '@mavisdraw/llm';
import {
  boxAround,
  boxOn,
  CELL_ROOM,
  cellBox,
  cellKey,
  firstCell,
  isFrame,
  isTable,
  onCanvas,
  shapesInCells,
  shapesInTracks,
  TABLE,
  trackOrder,
  withCellSize,
  type Box,
  type CellRef,
} from '@mavisdraw/math';
import { nanoid } from 'nanoid';
import { fitColumns } from '../../editor/cellPaste';
import { makingRoom } from '../../editor/makeRoom';
import { useElementsStore } from '../../stores/elementsStore';
import { raisedAbove } from '../../utils/cellDrops';
import { fitTable } from '../../utils/tableFit';

/** The tables of a proposal: made, changed, and with shapes put in their cells. */

/** A shape for a cell, found: it's there, or made by the proposal. */
export interface Held {
  id: string;
  size: { width: number; height: number };
  cell: CellRef;
}

/** Which shape a proposal means (nothing, when that's gone). */
export type FindHeld = (hold: ProposedHold) => MavisElement | undefined;

const isEdit = (table: ProposedTable | ProposedTableEdit): table is ProposedTableEdit =>
  !('markdown' in table);

/** Shapes that can stand in a table's cell, with the cell each goes in. */
function found(
  holds: ProposedHold[] | undefined,
  findHeld: FindHeld,
  cellOf: (hold: ProposedHold) => CellRef | null,
): Held[] {
  return (Array.isArray(holds) ? holds : []).flatMap((hold) => {
    const [shape, cell] = [findHeld(hold), cellOf(hold)];
    if (!shape || !cell || isTable(shape) || isFrame(shape)) return [];
    return [{ id: shape.id, size: { width: shape.width, height: shape.height }, cell }];
  });
}

/** A table with cells large enough for what's to stand in them, one beneath the other. */
function withRoom(table: TableElement, held: readonly Held[]): TableElement {
  const needed = new Map<string, { cell: CellRef; width: number; height: number }>();
  for (const { cell, size } of held) {
    const at = firstCell(table, cell);
    const key = cellKey(at.row, at.column);
    const known = needed.get(key) ?? { cell: at, width: 0, height: CELL_ROOM };
    needed.set(key, {
      cell: at,
      width: Math.max(known.width, size.width + 2 * CELL_ROOM),
      height: known.height + size.height + CELL_ROOM,
    });
  }
  let roomy = table;
  for (const { cell, ...size } of needed.values()) roomy = withCellSize(roomy, cell, size);
  return fitTable(roomy);
}

/** A new table as it's written, as large as its words and what goes in its cells need. */
export function tableToAdd(
  written: ProposedTable | undefined,
  diagramId: string,
  findHeld: FindHeld,
): { table: TableElement; held: Held[] } | null {
  const read = typeof written?.markdown === 'string' ? readTable(written.markdown) : null;
  if (!read || 'error' in read) return null;
  const { rows, columns, cells } = read.table;
  const base = useElementsStore.getState().createElement('table', diagramId, 0, 0, 1, 1);
  // Columns as wide as their words are in the size and font they have, but for those said to be so wide
  const { widths, ...looks } = read.looks;
  const plain = { ...(base as TableElement), rows, columns, cells };
  const fitted = fitColumns(withLooks(plain, { ...looks, widths: {} }));
  const table = withLooks(fitted, { ...noLooks(), widths });
  const held = found(written!.holds, findHeld, (hold) => cellNumbered(read.table, hold));
  return { table: withRoom(table, held), held };
}

export interface TableChange {
  id: string;
  /** The table once it's changed, and as large as it will be. */
  table: TableElement;
  edit: ProposedTableEdit;
  held: Held[];
}

/** What a proposal makes of a table that's there, as it is by now; null for nothing. */
export function tableToChange(
  table: TableElement,
  asked: ProposedTable | ProposedTableEdit,
  findHeld: FindHeld,
): TableChange | null {
  let edit: ProposedTableEdit;
  // (In a cell that's gone since: it goes beside the table)
  let held: Held[];
  if (isEdit(asked)) {
    edit = asked;
    held = found(edit.holds, findHeld, ({ row, column }) => ({ row, column }));
  } else {
    const read = typeof asked.markdown === 'string' ? readTable(asked.markdown) : null;
    if (!read || 'error' in read) return null;
    const match = tableEdit(table, read.table, () => nanoid(6), read.looks);
    edit = match.edit ?? NO_TABLE_EDIT;
    held = found(asked.holds, findHeld, (hold) => {
      const cell = cellNumbered(read.table, hold);
      const [row, column] = [
        match.rows.get(cell?.row ?? ''),
        match.columns.get(cell?.column ?? ''),
      ];
      return row && column ? { row, column } : null;
    });
  }
  let next = withTableEdit(table, edit);
  const { rows, columns } = next;
  if (
    Object.keys(rows).length * Object.keys(columns).length > TABLE.maxCells ||
    Object.keys(columns).length > TABLE.maxColumns
  ) {
    throw new Error('the table would be too big');
  }
  next = fitColumns(
    next,
    trackOrder(columns).filter((id) => !table.columns[id] && !edit.look?.widths?.[id]),
  );
  return { id: table.id, table: withRoom(next, held), edit, held };
}

const now = () => useElementsStore.getState().elements;

/** A shape with those it's grouped with. */
const unitOf = (shape: MavisElement): MavisElement[] => {
  const group = shape.groupIds?.[0];
  if (!group) return [shape];
  return Array.from(now().values()).filter(
    (el) => !el.isDeleted && el.diagramId === shape.diagramId && el.groupIds?.[0] === group,
  );
};

const moveBy = (unit: readonly MavisElement[], dx: number, dy: number) =>
  useElementsStore
    .getState()
    .updateElementsSilent(
      unit.map((el) => ({ id: el.id, changes: { x: el.x + dx, y: el.y + dy } })),
    );

/** Puts a shape in a cell, beneath what's in it already, and the cell makes room. */
export function putInCell(tableId: string, { id, cell }: Held): boolean {
  const [table, shape] = [now().get(tableId), now().get(id)];
  if (!isTable(table) || table.isDeleted || !shape || shape.isDeleted) return false;
  if (!cellBox(table, cell)) return false;
  const at = firstCell(table, cell);
  const mine = new Set(unitOf(shape).map((el) => el.id));
  const inside = shapesInCells(table, now().values()).filter(({ cell }) => sameCell(cell, at));
  if (inside.some(({ elements }) => elements.some((el) => mine.has(el.id)))) return true;
  const top = Math.max(0, ...inside.map(({ y, height }) => y + height)) + CELL_ROOM;

  const boxIn = (table: TableElement): Box =>
    unitOf(now().get(id)!)
      .map((el) => boxOn(table, el))
      .reduce(boxAround);
  const box = boxIn(table);
  const [width, height] = [box.x1 - box.x0, box.y1 - box.y0];
  const { rows, columns } = withCellSize(table, at, {
    width: width + 2 * CELL_ROOM,
    height: top + height + CELL_ROOM,
  });
  if (rows !== table.rows || columns !== table.columns) {
    const changes = { rows, columns } as Partial<MavisElement>;
    makingRoom(tableId, () =>
      useElementsStore.getState().updateElementsSilent([{ id: tableId, changes }]),
    );
  }
  // (It may have gone along with another cell of the table)
  const grown = now().get(tableId) as TableElement;
  const from = boxIn(grown);
  const to = cellBox(grown, at)!;
  const middle = { x: to.x + CELL_ROOM + width / 2, y: to.y + top + height / 2 };
  const was = { x: (from.x0 + from.x1) / 2 - grown.x, y: (from.y0 + from.y1) / 2 - grown.y };
  const [a, b] = [onCanvas(grown, was), onCanvas(grown, middle)];
  const unit = unitOf(now().get(id)!);
  moveBy(unit, b.x - a.x, b.y - a.y);

  const here = Array.from(now().values()).filter((el) => el.diagramId === table.diagramId);
  const raised = raisedAbove(grown, unitOf(now().get(id)!), here);
  useElementsStore
    .getState()
    .updateElementsSilent(Array.from(raised, ([el, zIndex]) => ({ id: el, changes: { zIndex } })));
  return true;
}

/** Puts shapes beside a table, one beneath the other, where nothing is. */
export function putBeside(tableId: string, ids: readonly string[]): void {
  const table = now().get(tableId);
  if (!isTable(table)) return;
  const corners = [0, 1].flatMap((x) =>
    [0, 1].map((y) => onCanvas(table, { x: table.width * x, y: table.height * y })),
  );
  const x = Math.max(...corners.map((p) => p.x)) + 40;
  let y = Math.min(...corners.map((p) => p.y));
  const done = new Set<string>();
  for (const id of ids) {
    const shape = now().get(id);
    if (!shape || shape.isDeleted || done.has(id)) continue;
    const unit = unitOf(shape);
    for (const el of unit) done.add(el.id);
    const mine = new Set(unit.map((el) => el.id));
    const upright = { ...table, angle: 0 } as MavisElement;
    const box = unit.map((el) => boxOn(upright, el)).reduce(boxAround);
    const [width, height] = [box.x1 - box.x0, box.y1 - box.y0];
    const others = Array.from(now().values()).filter(
      (el) =>
        el.diagramId === table.diagramId &&
        !el.isDeleted &&
        !mine.has(el.id) &&
        !['text', 'arrow', 'line', 'frame'].includes(el.type),
    );
    for (let tries = 0; tries < 100; tries++) {
      const hit = others.find(
        (el) =>
          el.x < x + width + 20 &&
          el.x + el.width + 20 > x &&
          el.y < y + height + 20 &&
          el.y + el.height + 20 > y,
      );
      if (!hit) break;
      y = hit.y + hit.height + 20;
    }
    moveBy(unit, x - box.x0, y - box.y0);
    y += height + 20;
  }
}

/**
 * Changes a table, with the shapes in its cells: those in rows and columns
 * that go are put beside it (unless the proposal takes them away as well).
 */
export function changeTable(change: TableChange, goingAway: ReadonlySet<string>): void {
  const before = now().get(change.id);
  if (!isTable(before)) return;
  const { rows, columns, cells, width, height } = change.table;
  const { lines, striped, compact, fontSize, fontFamily, backgroundColor, strokeColor } =
    change.table;
  const elements = Array.from(now().values());
  const gone = (['row', 'column'] as const).flatMap((axis) => {
    const [had, has] = axis === 'row' ? [before.rows, rows] : [before.columns, columns];
    const ids = Object.keys(had).filter((id) => !has[id]);
    return ids.length > 0 ? shapesInTracks(before, elements, axis, ids) : [];
  });
  const held = cellsHeld(before, elements);
  const placed = new Set(change.held.map((h) => h.id));
  const out = (Array.isArray(change.edit.out) ? change.edit.out : []).filter((id) => held.has(id));
  const beside = new Set([...out, ...gone.map((el) => el.id)]);
  const changes = {
    ...{ rows, columns, cells, width, height },
    // (How it looks as a whole only when that's changed: it may be someone else's change)
    ...(change.edit.look?.table
      ? { lines, striped, compact, fontSize, fontFamily, backgroundColor, strokeColor }
      : {}),
  } as Partial<MavisElement>;
  makingRoom(change.id, () => useElementsStore.getState().updateElement(change.id, changes));
  const leaves = new Set([...goingAway, ...beside]);
  for (const { id, cell } of change.held) {
    const [at, was] = [firstCell(change.table, cell), held.get(id)];
    if (was && !sameCell(was, at)) leaves.add(id);
  }
  closeUp(before, elements, leaves);
  putBeside(
    change.id,
    Array.from(beside).filter((id) => !placed.has(id) && !goingAway.has(id) && isShape(id)),
  );
  putHeld(change.id, change.held);
}

/**
 * What's beneath a shape that leaves its cell moves up to where that was, so
 * a list of cards stays one. `before`: the table and shapes as they were.
 */
export function closeUp(
  before: TableElement,
  elements: Iterable<MavisElement>,
  leaving: ReadonlySet<string>,
): void {
  const table = now().get(before.id);
  if (!isTable(table) || table.isDeleted || leaving.size === 0) return;
  const inside = shapesInCells(before, elements);
  const leaves = ({ elements }: (typeof inside)[number]) => elements.some((e) => leaving.has(e.id));
  // From the bottom, so that each finds the ones beneath it where they were
  const gone = inside.filter(leaves).sort((a, b) => b.y - a.y);
  for (const { cell, x, y, width, height } of gone) {
    if (!cellBox(table, cell)) continue;
    const beneath = inside.filter(
      (other) =>
        !leaves(other) &&
        sameCell(other.cell, cell) &&
        other.y >= y + height - 1 &&
        other.x < x + width &&
        other.x + other.width > x,
    );
    if (beneath.length === 0) continue;
    const by = Math.min(...beneath.map((other) => other.y)) - y;
    const [from, to] = [onCanvas(table, { x: 0, y: by }), onCanvas(table, { x: 0, y: 0 })];
    for (const { elements } of beneath) {
      const ids = elements.flatMap((el) => now().get(el.id) ?? []);
      moveBy(ids, to.x - from.x, to.y - from.y);
    }
  }
}

const isShape = (id: string) => {
  const el = now().get(id);
  return !!el && !el.isDeleted && !(el.type === 'text' && el.containerId);
};

/** Puts shapes in the cells they're for; beside the table when they've gone. */
export function putHeld(tableId: string, held: readonly Held[]): void {
  const left = held.filter((h) => !putInCell(tableId, h));
  putBeside(
    tableId,
    left.map((h) => h.id),
  );
}
