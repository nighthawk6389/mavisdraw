import type {
  MavisDrawScene,
  ProposedChange,
  ProposedHold,
  ProposedTableEdit,
  TableElement,
} from '@mavisdraw/types';
import {
  cellCalled,
  cellNumber,
  cellsHeld,
  getElementLabel,
  isTable,
  lookLines,
  NO_TABLE_EDIT,
  readTable,
  sameCell,
  tableEdit,
  tableLayout,
  tableMarkdown,
  tableName,
  trackNamed,
  withTableEdit,
  type CellRef,
} from '@mavisdraw/llm';
import { nanoid } from 'nanoid';

/** Tables in proposals: new ones, and what changes about one that's there. */

/** A table on a diagram, by what people call it. */
export interface TableInfo {
  elementId: string;
  label: string;
  table: TableElement;
  /** Shapes in its cells. */
  held: Map<string, CellRef>;
}

export function tablesOn(scene: MavisDrawScene, diagramId: string): TableInfo[] {
  const here = scene.elements.filter((el) => el.diagramId === diagramId && !el.isDeleted);
  const byId = new Map(here.map((el) => [el.id, el]));
  return here.filter(isTable).map((table) => ({
    elementId: table.id,
    label: getElementLabel(table, byId),
    table,
    held: cellsHeld(table, here),
  }));
}

/** A table as it's asked for. */
export interface TableRequest {
  /** The one to change, by its titles or its id; left out, a new one. */
  table?: string;
  /** All of its rows, what's in its cells and how it looks, in MavisDraw's Markdown. */
  markdown: string;
  /** Shapes no longer in its cells, by their ids. (One that isn't written stays.) */
  out?: string[];
  link?: string;
}

/** What a shape is, by a name or an id; its id when it's there, its name when it's proposed. */
type FindShape = (ref: string) => { elementId?: string; label: string; isTable?: boolean } | null;

export interface BuiltTable {
  change: ProposedChange | null;
  /** What it's called once it's applied, and all it says then. */
  label: string;
  table: TableElement;
}

/** A table to add, or what changes about `have`; or what's wrong with it. */
export function buildTable(
  request: TableRequest,
  have: TableInfo | undefined,
  findShape: FindShape,
): BuiltTable | { errors: string[] } {
  const what = have ? `The table "${have.label}"` : 'A table to add';
  const read = readTable(request.markdown);
  if ('error' in read) return { errors: [`${what}: ${read.error}.`] };
  const { table, looks } = read;
  const label = tableName(table) ?? 'Table';

  const errors: string[] = [];
  const seen = new Set<string>();
  const holds = read.holds.flatMap(({ name, cell }) => {
    const shape = findShape(name);
    if (!shape)
      errors.push(`${what} has "${name}" in a cell, which isn't on this diagram or in "add".`);
    else if (shape.isTable)
      errors.push(`${what} has "${name}" in a cell: a table can't be in one.`);
    if (!shape || shape.isTable) return [];
    // (A shape is in one cell: the first that's written)
    const id = shape.elementId ?? shape.label;
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ ...shape, cell }];
  });
  if (errors.length > 0) return { errors };
  const hold = (shape: { elementId?: string; label: string }, cell: CellRef): ProposedHold => ({
    ...(shape.elementId ? { elementId: shape.elementId } : { label: shape.label }),
    ...cell,
  });

  if (!have) {
    return {
      label,
      table,
      change: {
        action: 'add',
        elementType: 'table',
        label,
        table: {
          markdown: [tableMarkdown(table), ...lookLines(table, looks)].join('\n'),
          ...(holds.length > 0
            ? {
                holds: holds.map(({ cell, ...shape }) => hold(shape, cellNumber(table, cell))),
              }
            : {}),
        },
      },
    };
  }

  const match = tableEdit(have.table, table, () => nanoid(6), looks);
  const said: string[] = [];
  const moved = holds.flatMap(({ cell, ...shape }) => {
    const to = { row: match.rows.get(cell.row)!, column: match.columns.get(cell.column)! };
    const now = shape.elementId ? have.held.get(shape.elementId) : undefined;
    if (now && sameCell(now, to)) return [];
    said.push(`"${shape.label}" in ${cellCalled(table, cell)}`);
    return [hold(shape, to)];
  });
  const out = (request.out ?? []).filter((id) => have.held.has(id) && !seen.has(id));
  for (const id of out) said.push(`"${findShape(id)?.label ?? 'A shape'}" out of its cells`);
  if (!match.edit && said.length === 0) return { label, table: have.table, change: null };
  const edit = match.edit ?? NO_TABLE_EDIT;
  const all: ProposedTableEdit = {
    ...edit,
    ...(moved.length > 0 ? { holds: moved } : {}),
    ...(out.length > 0 ? { out } : {}),
    said: [...edit.said, ...said].slice(0, Math.max(edit.said.length, 12)),
    total: edit.total + said.length,
  };
  return {
    label,
    table: withTableEdit(have.table, all),
    change: { action: 'modify', elementId: have.elementId, table: all },
  };
}

/** What's wrong with an end at a table's row or column, if anything. */
export function trackProblem(label: string, table: TableElement, name: string): string | null {
  if (trackNamed(table, name)) return null;
  const { rows, columns } = tableLayout(table);
  const names = rows
    .map((row) => columns.map((c) => table.cells[`${row.id}:${c.id}`]?.text.trim()).find(Boolean))
    .filter(Boolean)
    .slice(0, 20)
    .map((n) => `"${n!.replace(/\s+/g, ' ')}"`);
  return `The table "${label}" has no row or column "${name}" (its rows: ${names.join(', ')}).`;
}
