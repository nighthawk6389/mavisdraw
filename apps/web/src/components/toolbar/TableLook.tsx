import type { TableElement, TableLines } from '@mavisdraw/types';
import { lookOfTables } from '../../editor/tableEdits';
import { Choice } from './styleControls';

const LINES: { value: TableLines; label: string }[] = [
  { value: 'all', label: 'All lines' },
  { value: 'rows', label: 'Lines between rows' },
  { value: 'columns', label: 'Lines between columns' },
  { value: 'outline', label: 'Only the outline' },
  { value: 'none', label: 'No lines' },
];

/** A small table with those lines: the rest faint, to show where they'd be. */
function LinesIcon({ value }: { value: TableLines }) {
  const line = (d: string, on: boolean) => (
    <path d={d} strokeOpacity={on ? 1 : 0.28} strokeDasharray={on ? undefined : '1 2'} />
  );
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      aria-hidden="true"
    >
      {line('M2 2.5H14V13.5H2Z', value !== 'none')}
      {line('M2 6.2H14M2 9.8H14', value === 'all' || value === 'rows')}
      {line('M8 2.5V13.5', value === 'all' || value === 'columns')}
    </svg>
  );
}

/** Which of a table's lines are drawn, whether every other row is shaded, and how close its words are. */
export default function TableLook({ tables }: { tables: TableElement[] }) {
  const lines = tables.map((t) => t.lines ?? 'all');
  const striped = tables.every((t) => t.striped);
  const compact = tables.every((t) => t.compact);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-1">
        {LINES.map(({ value, label }) => (
          <Choice
            key={value}
            label={label}
            pressed={lines.every((l) => l === value)}
            onClick={() => lookOfTables(tables, { lines: value === 'all' ? undefined : value })}
            className="w-8"
          >
            <LinesIcon value={value} />
          </Choice>
        ))}
      </div>
      <div className="flex gap-1">
        <Choice
          label="Shade every other row"
          pressed={striped}
          onClick={() => lookOfTables(tables, { striped: striped ? undefined : true })}
          className="px-2.5"
        >
          Striped rows
        </Choice>
        <Choice
          label="Less room around the words, so that more fits"
          pressed={compact}
          onClick={() => lookOfTables(tables, { compact: compact ? undefined : true })}
          className="px-2.5"
        >
          Compact
        </Choice>
      </div>
    </div>
  );
}
