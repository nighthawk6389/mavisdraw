import type { TableElement } from '@mavisdraw/types';
import type { ClassParts } from '@mavisdraw/compat';
import { formatted, scaleTable, textRuns, type FormattedText } from '@mavisdraw/math';
import { fitTable } from '../utils/tableFit';
import type { PastedCell } from './cellClipboard';
import { fitColumns, tableOf } from './cellPaste';

/** The least one is across, and the most: what a class does can be a long line. */
const ACROSS = { least: 120, most: 520 };

/**
 * A class as a table: what kind it is over its name, then what it has, then
 * what it does, each a cell with a line for every one of them.
 */
export function classTable(name: FormattedText, parts: ClassParts): TableElement {
  const { stereotypes, attributes, methods } = parts;
  const title: PastedCell = {
    ...formatted([
      ...stereotypes.map((kind) => ({ text: `«${kind}»\n` })),
      ...textRuns(name).map((run) => ({ ...run, bold: true })),
    ]),
    textAlign: 'center',
  };
  const inside = [attributes, methods].filter((words) => words !== undefined);
  const cells = [[title], ...inside.map((words): PastedCell[] => [{ ...words }])];
  const table = fitTable(fitColumns(tableOf(cells, { x: 0, y: 0 }, true), undefined, ACROSS.most));
  if (table.width >= ACROSS.least) return table;
  return { ...table, ...scaleTable(table, ACROSS.least, table.height) };
}

/** What a new one says, until someone writes theirs. */
export const newClassTable = () =>
  classTable(
    { text: 'ClassName' },
    {
      stereotypes: [],
      attributes: { text: '- name: string' },
      methods: { text: '+ rename(name): void' },
    },
  );
