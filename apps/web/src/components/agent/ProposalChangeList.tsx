import { useMemo, type CSSProperties, type ReactNode } from 'react';
import type {
  MavisElement,
  ProposedChange,
  ProposedConnection,
  ProposedContents,
  ProposedTable,
  ProposedTableEdit,
  TableElement,
} from '@mavisdraw/types';
import {
  cellCalled,
  cellNumbered,
  findTarget,
  madeBy,
  readTable,
  readWrittenLink,
  tableEdit,
  tableWords,
  type Targets,
} from '@mavisdraw/llm';
import { cellFill, cellText, isTable, TABLE, tableLayout, tableName } from '@mavisdraw/math';
import { stencilById } from '@mavisdraw/export/library';
import { ArrowUpRight, Link2 } from 'lucide-react';
import { shownLink, type ShownLink } from '../../editor/links';
import { useDiagramStore } from '../../stores/diagramStore';
import { isLinear } from '../../stores/elementBindings';
import { useElementsStore } from '../../stores/elementsStore';
import Words from './Words';

function changeIcon(change: ProposedChange): string {
  switch (change.action) {
    case 'add':
      return '+';
    case 'modify':
      return '~';
    case 'delete':
      return '-';
  }
}

/** What a shape is called where people read it (the style panel's words). */
const SHAPE_WORDS: Record<string, string> = {
  rectangle: 'box',
  ellipse: 'ellipse',
  diamond: 'diamond',
  triangle: 'triangle',
  cylinder: 'datastore',
  queue: 'queue',
};

/** What a change draws something as ("topic"), if it does. */
function drawnAs(change: Extract<ProposedChange, { action: 'add' | 'modify' }>): string | null {
  if (change.elementType === 'portal') return 'nested system';
  const pattern = stencilById(change.properties?.stencil);
  if (pattern) return pattern.name.replace(/ \(.*\)$/, '').toLowerCase();
  if (change.elementType) return SHAPE_WORDS[change.elementType] ?? null;
  return change.properties?.stencil === null ? 'plain box' : null;
}

const withArticle = (noun: string) => `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`;

/** What something's called, or a connection says, in its formats. */
const said = ({ label, written }: { label?: string; written?: string }): ReactNode =>
  written ? <Words markdown={written} /> : label;

/** Names the element by label when the change carries one, otherwise by id. */
function changeLabel(
  change: ProposedChange,
  names: Map<string, string> | undefined,
  onConnector: boolean,
): ReactNode {
  switch (change.action) {
    case 'add':
      if (change.elementType === 'table') return `Add a table, "${change.label}"`;
      if (change.componentId) {
        return `Show "${change.label}" here too${change.drawnOn ? ` (already on ${change.drawnOn})` : ''}`;
      }
      return (
        <>
          Add &quot;{said(change)}&quot; ({drawnAs(change) ?? change.elementType})
        </>
      );
    case 'modify': {
      const current = names?.get(change.elementId);
      if (onConnector && change.label !== undefined) {
        const joins = `"${current ?? change.elementId}"`;
        if (!change.label) return `Remove the label of ${joins}`;
        return (
          <>
            Label {joins}: &quot;{said(change)}&quot;
          </>
        );
      }
      const now = (current ?? change.elementId).replace(/\s+/g, ' ');
      if (change.label && change.written && now.toLowerCase() === change.label.toLowerCase()) {
        return (
          <>
            Format &quot;{now}&quot; as &quot;{said(change)}&quot;
          </>
        );
      }
      if (current && change.label) {
        return (
          <>
            Rename &quot;{current}&quot; to &quot;{said(change)}&quot;
          </>
        );
      }
      const name = change.label ?? current ?? change.elementId;
      if (change.under !== undefined && !change.label) {
        return `${change.under ? 'Change' : 'Remove'} the text under "${name}"`;
      }
      if (change.table) return `Change the table "${current ?? name}"`;
      const as = drawnAs(change);
      if (!as && !change.properties && change.link !== undefined) {
        return change.link === null ? `Remove the link of "${name}"` : `Link "${name}"`;
      }
      return as ? `Draw "${name}" as ${withArticle(as)}` : `Modify "${name}"`;
    }
    case 'delete':
      return change.everywhere
        ? `Remove "${names?.get(change.elementId) ?? change.elementId}" everywhere it’s drawn`
        : `Delete "${names?.get(change.elementId) ?? change.elementId}"`;
  }
}

function changeColor(change: ProposedChange): string {
  switch (change.action) {
    case 'add':
      return 'text-ui-success';
    case 'modify':
      return 'text-ui-warning';
    case 'delete':
      return 'text-ui-danger';
  }
}

/** What a new system holds: how much, the names of it, and where it links to. */
function Contents({ contents, made }: { contents: ProposedContents; made: Targets }) {
  const more = contents.total - contents.shapes.length;
  const links = Array.from(new Set(Object.values(contents.links ?? {})));
  return (
    <>
      <p className="mb-1 ml-5 text-ui-subtle">
        With {contents.total} shape{contents.total === 1 ? '' : 's'} inside:{' '}
        {contents.shapes.join(', ')}
        {more > 0 && ` and ${more} more`}
      </p>
      {links.slice(0, SHOWN_LINES).map((link) => (
        <Goes key={link} link={link} made={made} />
      ))}
      {links.length > SHOWN_LINES && (
        <p className="mb-1 ml-5 text-ui-subtle">
          and {links.length - SHOWN_LINES} more links to the rest of the map
        </p>
      )}
    </>
  );
}

/** What's to be under a name, the first lines of it. */
function Under({ text }: { text: string }) {
  const lines = text.split('\n');
  const more = lines.length - SHOWN_LINES;
  return (
    <div className="mb-1 ml-5 text-ui-subtle" data-testid="proposed-text">
      {lines.slice(0, SHOWN_LINES).map((line, i) => (
        <p key={i}>
          <Words markdown={line} />
        </p>
      ))}
      {more > 0 && <p>and {more} more</p>}
    </div>
  );
}
const SHOWN_LINES = 8;

/** One change, in a line. */
function Change({ change, names }: { change: ProposedChange; names?: Map<string, string> }) {
  const onConnector = useElementsStore((s) => {
    const el = change.action === 'modify' ? s.elements.get(change.elementId) : undefined;
    return !!el && isLinear(el);
  });
  return (
    <div className={`flex items-baseline gap-1 ${changeColor(change)}`}>
      <span className="w-4 shrink-0 text-center font-mono text-xs">{changeIcon(change)}</span>
      <span className="min-w-0">{changeLabel(change, names, onConnector)}</span>
    </div>
  );
}

/** The colours its cells are given: the first few rows' and columns'. */
function cellColors(table: TableElement): CSSProperties[][] {
  const { rows, columns } = tableLayout(table);
  return rows.slice(0, SHOWN_ROWS).map((row) =>
    columns.slice(0, SHOWN_COLUMNS).map((column) => {
      const at = { row: row.id, column: column.id };
      const [text, fill] = [cellText(table, at), cellFill(table, at)];
      const plain = fill === TABLE.background || fill === TABLE.header;
      const ink = text?.strokeColor;
      // (A table without any looks like the rest of the panel, in the dark too)
      return plain && ink === '#1e1e1e' ? {} : { backgroundColor: fill, color: ink };
    }),
  );
}

/** The rows of a table it adds, the first few. */
function NewRows({ table, names }: { table: ProposedTable; names?: Map<string, string> }) {
  const [words, colors] = useMemo(() => {
    const read = readTable(table.markdown);
    return 'error' in read ? [[], []] : [tableWords(read.table), cellColors(read.table)];
  }, [table]);
  if (words.length === 0) return null;
  const more = words.length - SHOWN_ROWS;
  const held = (table.holds ?? []).flatMap((h) => h.label ?? names?.get(h.elementId ?? '') ?? []);
  return (
    <div className="mb-1 ml-5 text-ui-subtle">
      <table className="max-w-full table-fixed border-collapse text-left">
        <tbody>
          {words.slice(0, SHOWN_ROWS).map((row, r) => (
            <tr key={r}>
              {row.slice(0, SHOWN_COLUMNS).map((said, c) => (
                <td
                  key={c}
                  title={said}
                  style={colors[r][c]}
                  className="max-w-[9rem] truncate border border-ui-border px-1.5 py-0.5"
                >
                  {said}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {(more > 0 || words[0].length > SHOWN_COLUMNS) && (
        <p className="mt-0.5">
          {words.length} rows, {words[0].length} column{words[0].length === 1 ? '' : 's'} in all
        </p>
      )}
      {held.length > 0 && (
        <p className="mt-0.5">
          In its cells: {held.slice(0, 12).join(', ')}
          {held.length > 12 && ` and ${held.length - 12} more`}
        </p>
      )}
    </div>
  );
}
const SHOWN_ROWS = 6;
const SHOWN_COLUMNS = 4;

/** A line with the colours in it that have no name (`#rrggbb`) shown, too. */
function Colors({ line }: { line: string }) {
  return line.split(/(#[0-9a-f]{6}(?= (?:fill|text|lines)\b))/).map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : (
      <span key={i} className="whitespace-nowrap">
        <span
          aria-hidden="true"
          className="mr-1 inline-block size-2.5 rounded-sm border border-ui-border align-baseline"
          style={{ backgroundColor: part }}
        />
        {part}
      </span>
    ),
  );
}

/** The table of this name: the assistant in the editor knows them by that. */
function tableCalled(elements: ReadonlyMap<string, MavisElement>, name: string) {
  const wanted = name.trim().toLowerCase();
  for (const el of elements.values()) {
    if (isTable(el) && !el.isDeleted && tableName(el)?.toLowerCase() === wanted) return el;
  }
  return undefined;
}

/** What it changes about a table that's there, in words. */
function TableChanges({ id, table }: { id: string; table: ProposedTable | ProposedTableEdit }) {
  const now = useElementsStore((s) => s.elements.get(id) ?? tableCalled(s.elements, id));
  const { said, total } = useMemo(() => {
    // (What it's to say, from the assistant: compared with what it says)
    if (!('markdown' in table)) return { said: table.said ?? [], total: table.total ?? 0 };
    const read = readTable(table.markdown);
    let n = 0;
    const edit = 'error' in read || !isTable(now) ? null : tableEdit(now, read.table, () => `${n++}`, read.looks).edit; // prettier-ignore
    const held = (table.holds ?? []).flatMap((hold) => {
      const cell = 'error' in read ? null : cellNumbered(read.table, hold);
      return cell && hold.label && 'table' in read
        ? [`"${hold.label}" in ${cellCalled(read.table, cell)}`]
        : [];
    });
    return {
      said: [...(edit?.said ?? []), ...held.slice(0, 12)],
      total: (edit?.total ?? 0) + held.length,
    };
  }, [now, table]);
  if (said.length === 0) return null;
  return (
    <ul className="mb-1 ml-5 list-disc pl-4 text-ui-subtle">
      {said.map((line, i) => (
        <li key={i} className="break-words">
          <Colors line={line} />
        </li>
      ))}
      {total > said.length && <li>and {total - said.length} more</li>}
    </ul>
  );
}

/** An end of a connection: a shape, and the row of a table it's at. */
const endName = (label: string, row: string | undefined) =>
  row ? `"${label}" › "${row}"` : `"${label}"`;

/**
 * Where a link it sets goes: the address in full (hover), as the badge will.
 * One written by names goes to something this makes (`made`), or that another
 * proposal does: said, for it's left out until that one's applied.
 */
function Goes({ link, made }: { link: string; made: Targets }) {
  const diagrams = useDiagramStore((s) => s.diagrams);
  const elements = useElementsStore((s) => s.elements);
  const to = useMemo((): (Partial<ShownLink> & { name: string; later?: boolean }) | null => {
    const names = readWrittenLink(link);
    if (!names) return shownLink(link, diagrams, elements);
    const name = [names.title, names.shape].filter((n) => n !== undefined).join(' › ');
    const map = {
      diagrams: Array.from(diagrams.values()),
      elements: Array.from(elements.values()),
    };
    const there = [made, map].some((targets) => findTarget(targets, names)?.shapeFound);
    return { name, diagramId: '', later: !there };
  }, [link, made, diagrams, elements]);
  if (!to) return <p className="mb-1 ml-5 text-ui-subtle">Its link goes nowhere: left out</p>;
  const inMap = to.diagramId !== null;
  const Icon = inMap ? ArrowUpRight : Link2;
  return (
    <p className="mb-1 ml-5 flex min-w-0 items-center gap-1 text-ui-subtle">
      <Icon size={12} className="shrink-0" aria-hidden="true" />
      <span className="sr-only">Opens</span>
      <span className="truncate" title={inMap ? undefined : to.href}>
        {to.name}
      </span>
      {to.later && <span className="shrink-0">(once that’s on the map)</span>}
    </p>
  );
}

/** What a proposal adds, changes, removes and connects. */
export default function ProposalChangeList({
  changes,
  connections,
  names,
  diagramId,
  className = '',
}: {
  changes: ProposedChange[];
  connections: ProposedConnection[];
  /** Current labels by element id, to describe renames and removals. */
  names?: Map<string, string>;
  /** The diagram it's for (the one that's open, unless said). */
  diagramId?: string;
  className?: string;
}) {
  const diagramTitle = useDiagramStore(
    (s) => s.diagrams.get(diagramId ?? s.activeDiagramId)?.title,
  );
  /** What its links can go to that isn't on the map yet. */
  const made = useMemo(
    () => madeBy(changes, { id: 'here', title: diagramTitle ?? '' }, (id) => names?.get(id)),
    [changes, diagramTitle, names],
  );
  return (
    <ul className={`space-y-1 ${className}`}>
      {changes.map((change, i) => (
        <li key={i}>
          <Change change={change} names={names} />
          {change.action !== 'delete' && change.under && <Under text={change.under} />}
          {change.action !== 'delete' && change.contents && (
            <Contents contents={change.contents} made={made} />
          )}
          {change.action === 'add' && change.table && (
            <NewRows table={change.table} names={names} />
          )}
          {change.action === 'modify' && change.table && (
            <TableChanges id={change.elementId} table={change.table} />
          )}
          {change.action !== 'delete' && change.link && <Goes link={change.link} made={made} />}
        </li>
      ))}
      {connections.map((conn, i) => (
        <li key={`conn-${i}`}>
          <div className="flex items-baseline gap-1 text-ui-accent">
            <span className="w-4 shrink-0 text-center font-mono text-xs">&rarr;</span>
            <span className="min-w-0">
              {endName(conn.fromLabel, conn.fromRow)}{' '}
              {conn.arrow && conn.arrow !== '-->' ? <code>{conn.arrow}</code> : '→'}{' '}
              {endName(conn.toLabel, conn.toRow)}
              {conn.label && <span className="text-ui-subtle"> ({said(conn)})</span>}
              {(conn.fromComponentId || conn.toComponentId) && (
                <span className="text-ui-subtle"> — recorded: one end is on another diagram</span>
              )}
            </span>
          </div>
          {conn.link && <Goes link={conn.link} made={made} />}
        </li>
      ))}
    </ul>
  );
}
