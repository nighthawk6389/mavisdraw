import type { TableElement } from '@mavisdraw/types';
import type { ErField } from '@mavisdraw/compat';
import { scaleTable, tableLayout } from '@mavisdraw/math';
import { cellWidthNeeded, fitTable } from '../utils/tableFit';
import type { PastedCell } from './cellClipboard';
import { tableOf } from './cellPaste';

/** The least one is across: when only its name is known, connectors still have room. */
const NARROWEST = 120;
/** …and the most its name is given to be on one line (63 letters is as long as Postgres has). */
const LONGEST_NAME = 640;

/**
 * A table of a database (an entity of a data model): its name over its
 * fields, each with its keys (when any has some), its type and what's said
 * of it.
 */
export function databaseTable(name: string, fields: readonly ErField[]): TableElement {
  const has = (what: (field: ErField) => unknown) => fields.some((field) => !!what(field));
  const columns: Array<(field: ErField) => string> = [
    ...(has((f) => f.keys.length) ? [(f: ErField) => f.keys.join(', ')] : []),
    (f) => f.name,
    ...(has((f) => f.type) ? [(f: ErField) => f.type] : []),
    ...(has((f) => f.comment) ? [(f: ErField) => f.comment ?? ''] : []),
  ];
  const title = columns.map((_, i): PastedCell => {
    if (i > 0) return { text: '' };
    return columns.length > 1 ? { text: name, over: [1, columns.length] } : { text: name };
  });
  const cells = [title, ...fields.map((field) => columns.map((said) => ({ text: said(field) })))];
  const table = tableOf(cells, { x: 0, y: 0 }, true);
  // Its name on one line, however short what's under it is
  const { rows, columns: across } = tableLayout(table);
  const named = cellWidthNeeded(table, { row: rows[0].id, column: across[0].id }, LONGEST_NAME);
  const least = Math.max(NARROWEST, named);
  if (table.width >= least) return table;
  return fitTable({ ...table, ...scaleTable(table, least, table.height) });
}

/** What a new one says, until someone writes theirs. */
const NEW_FIELDS: ErField[] = [
  { name: 'id', type: 'uuid', keys: ['PK'] },
  { name: 'name', type: 'text', keys: [] },
  { name: 'created_at', type: 'timestamp', keys: [] },
];

export const newDatabaseTable = () => databaseTable('table_name', NEW_FIELDS);
