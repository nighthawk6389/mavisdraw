import type { TableElement } from '@mavisdraw/types';
import { newClassTable } from './classTable';
import { newDatabaseTable } from './databaseTable';

/** A table with something to fill in: it's in the library and the command palette. */
export interface ReadyTable {
  id: 'database' | 'class';
  name: string;
  description: string;
  /** What else it's looked for by. */
  words: string;
  /** How it's drawn on its tile, 60 by 36: lines in it, and a line for its name. */
  lines: string;
  title: string;
  make: () => TableElement;
}

export const READY_TABLES: readonly ReadyTable[] = [
  {
    id: 'database',
    name: 'Database table',
    description: 'Its name over its columns, with their keys and types',
    words: 'entity relationship er schema data model crow’s foot sql',
    lines: 'M8.5 11.5h43M8.5 18.5h43M8.5 25.5h43M17.5 11.5v22M37.5 11.5v22',
    title: 'M12 7h17',
    make: newDatabaseTable,
  },
  {
    id: 'class',
    name: 'Class',
    description: 'Its name over what it has and what it does (UML)',
    words: 'uml interface type attributes methods diagram',
    lines: 'M8.5 11.5h43M8.5 21.5h43',
    title: 'M21 7h18M12.5 16.5h20M12.5 26h26M12.5 30h16',
    make: newClassTable,
  },
];
