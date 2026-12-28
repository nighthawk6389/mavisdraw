import type {
  ProposedCell,
  ProposedCellLook,
  ProposedTableEdit,
  ProposedTableLook,
  ProposedTracks,
  TableCell,
  TableElement,
} from '@mavisdraw/types';
import {
  cellKey,
  changeCells,
  formatRange,
  formatted,
  hasHeader,
  insertTracks,
  isCovered,
  KEY_MARK,
  markdownWords,
  mergedCells,
  moveTracks,
  removeTracks,
  setHeader,
  tableLayout,
  textRuns,
  trackField,
  trackOrder,
  type Axis,
} from '@mavisdraw/math';
import { carriedOver } from './labelMarkdown.js';
import {
  lookValue,
  noLooks,
  saidOfCells,
  sayCellLook,
  sayTableLook,
  tableLookValue,
  withLook,
  type TableLooks,
} from './tableLooks.js';
import { cellMarkdown, columnAlign } from './tables.js';

/**
 * A table on the map and what someone wants it to say, as the changes that
 * make one the other: which rows and columns stay (under their own ids, so
 * their colours, connectors and what's in their cells stay with them), which
 * are new, gone or elsewhere, and what cells say. Applied, it changes only
 * that: rows someone added meanwhile are still there.
 */

/** The most changes a reviewer is told one by one. */
const SAID = 12;

const plain = (words: string) => words.replace(/\s+/g, ' ').trim();
const named = (words: string) => plain(words).toLowerCase();

/** What a table's cells say, without how it looks. */
const wordsOf = (table: TableElement): string[][] => {
  const { rows, columns } = tableLayout(table);
  return rows.map(({ id: row }) =>
    columns.map(({ id: column }) =>
      isCovered(table, row, column) ? '' : plain(table.cells?.[cellKey(row, column)]?.text ?? ''),
    ),
  );
};

interface Lines {
  /** What each says, cell by cell. */
  words: string[][];
  /** What it's called: a column's title, a row's first words (not that it's a key). */
  name: (line: string[]) => string;
}

/** For each of `want`'s lines, which of `have`'s it is, if any. */
function matched(have: Lines, want: Lines, titles: boolean): (number | null)[] {
  const found: (number | null)[] = want.words.map(() => null);
  const free = new Set(have.words.map((_, i) => i));
  const pair = (h: number, w: number) => {
    found[w] = h;
    free.delete(h);
  };
  if (titles) pair(0, 0);
  /** The nearest free one that `is`. */
  const claim = (keyOf: (words: string[], of: Lines) => string) => {
    const byKey = new Map<string, number[]>();
    for (const h of free) {
      const key = keyOf(have.words[h], have);
      if (key) byKey.set(key, [...(byKey.get(key) ?? []), h]);
    }
    want.words.forEach((line, w) => {
      if (found[w] !== null) return;
      const candidates = (byKey.get(keyOf(line, want)) ?? []).filter((h) => free.has(h));
      if (candidates.length === 0) return;
      const near = found[w - 1] ?? w - 1;
      pair(
        candidates.reduce((a, b) => (Math.abs(b - near - 1) < Math.abs(a - near - 1) ? b : a)),
        w,
      );
    });
  };
  // All it says; then what it's called
  claim((words) => (words.some(Boolean) ? words.map(named).join('\u0000') : ''));
  claim((words, of) => named(of.name(words)));

  /** How many places two lines say something, and in how many it's the same. */
  const alike = (h: number, w: number) => {
    let [same, said] = [0, 0];
    have.words[h].forEach((a, i) => {
      const b = want.words[w][i] ?? '';
      if (!a && !b) return;
      said += 1;
      if (named(a) === named(b)) same += 1;
    });
    return { same, said };
  };
  // Between two that are known: as many as before are the same ones, changed (unless all of it is)
  for (let w = 0; w < found.length;) {
    if (found[w] !== null) {
      w += 1;
      continue;
    }
    let end = w;
    while (end < found.length && found[end] === null) end += 1;
    const after = w === 0 ? -1 : found[w - 1]!;
    const before = end < found.length ? found[end]! : have.words.length;
    const gap = Array.from(free)
      .filter((h) => h > after && h < before)
      .sort((a, b) => a - b);
    let from = 0;
    for (let at = w; at < end; at++) {
      const i = gap.findIndex((h, k) => {
        if (k < from) return false;
        const { same, said } = alike(h, at);
        if (gap.length === end - w) return k === at - w && (same > 0 || said < 2);
        return same > 0 && same * 2 >= said;
      });
      if (i < 0) continue;
      pair(gap[i], at);
      from = i + 1;
    }
    w = end;
  }
  return found;
}

const turned = (rows: string[][]): string[][] =>
  (rows[0] ?? []).map((_, c) => rows.map((row) => row[c]));

/** What a row, or a column, is called where a person reads it. */
function calling(words: string[][], axis: Axis, i: number): string {
  const said =
    axis === 'row'
      ? (words[i].find((w) => w && !KEY_MARK.test(w)) ?? words[i].find(Boolean))
      : words[0]?.[i];
  return said ? quoted(said) : `${axis} ${i + 1}`;
}

const quoted = (words: string) => `"${words.length > 60 ? `${words.slice(0, 59)}…` : words}"`;

export interface TableMatch {
  /** What to change; null when it says all of it already. */
  edit: ProposedTableEdit | null;
  /** The wanted table's rows and columns, by the ids they have on the map (or will). */
  rows: ReadonlyMap<string, string>;
  columns: ReadonlyMap<string, string>;
}

/**
 * What makes `have` say what `want` (a table read from Markdown) says, and
 * look as it's said to (`looks`): what isn't said of that stays as it is.
 */
export function tableEdit(
  have: TableElement,
  want: TableElement,
  newId: () => string,
  looks: TableLooks = noLooks(),
): TableMatch {
  const titled = (axis: Axis) => hasHeader(have, axis) && hasHeader(want, axis);
  const [now, then] = [wordsOf(have), wordsOf(want)];
  const [here, there] = [tableLayout(have), tableLayout(want)];

  // Columns by their titles, then rows by what they say in the same columns
  const byTitle = {
    name: (line: string[]) => (hasHeader(have, 'row') || hasHeader(want, 'row') ? line[0] : ''),
  };
  const across = matched(
    { words: turned(now), ...byTitle },
    { words: turned(then), ...byTitle },
    titled('column'),
  );
  const byName = { name: (line: string[]) => line.find((w) => w && !KEY_MARK.test(w)) ?? '' };
  // (Only by the columns both have, as the wanted one has them)
  const lined = now.map((row) => across.map((h) => (h === null ? '' : row[h])));
  const seen = then.map((row) => row.map((words, c) => (across[c] === null ? '' : words)));
  const down = matched({ words: lined, ...byName }, { words: seen, ...byName }, titled('row'));

  const said: string[] = [];
  const tracks = (axis: Axis, found: (number | null)[]): ProposedTracks => {
    const [mine, theirs] = [here[trackField(axis)], there[trackField(axis)]];
    const added: string[] = [];
    const order = theirs.map((_, i) => {
      const h = found[i];
      if (h !== null) return mine[h].id;
      const id = newId();
      added.push(id);
      return id;
    });
    const removed = mine.filter((_, h) => !found.includes(h)).map((t) => t.id);
    return { order, added, removed };
  };
  const [rows, columns] = [tracks('row', down), tracks('column', across)];
  const rowOf = new Map(there.rows.map((t, i) => [t.id, rows.order[i]]));
  const columnOf = new Map(there.columns.map((t, i) => [t.id, columns.order[i]]));

  // What goes, comes and moves
  for (const [axis, found, change] of [
    ['column', across, columns],
    ['row', down, rows],
  ] as const) {
    here[trackField(axis)].forEach(({ id }, i) => {
      if (change.removed.includes(id)) said.push(`${axis} ${calling(now, axis, i)} goes`);
    });
    change.order.forEach((id, i) => {
      if (!change.added.includes(id)) return;
      const all = axis === 'row' ? then[i] : then.map((row) => row[i]);
      const words = all.filter(Boolean);
      const list = words.slice(0, 6).join(' · ') + (words.length > 6 ? ' …' : '');
      said.push(list ? `new ${axis}: ${list}` : `a new, empty ${axis}`);
    });
    const kept = found.filter((h) => h !== null);
    if (kept.some((h, i) => i > 0 && h < kept[i - 1])) said.push(`its ${axis}s in another order`);
  }

  // The table with that done, and what's still not as it should be
  const titles: ProposedTableEdit['titles'] = {};
  for (const axis of ['row', 'column'] as const) {
    const has = hasHeader(want, axis);
    if (hasHeader(have, axis) === has) continue;
    titles[axis] = has;
    said.push(`its first ${axis} ${has ? 'is' : 'isn’t'} titles`);
  }
  const structure = {
    rows,
    columns,
    ...(Object.keys(titles).length > 0 ? { titles } : {}),
  };
  let soFar = withTableEdit(have, { ...NO_TABLE_EDIT, ...structure });

  // How far cells are merged
  const changed = new Map<string, ProposedCell>();
  const cellAt = (row: string, column: string) => {
    const key = cellKey(row, column);
    if (!changed.has(key)) changed.set(key, { row, column });
    return changed.get(key)!;
  };
  const reach = (table: TableElement, row: string, column: string) => {
    const area = mergedCells(table).get(cellKey(row, column));
    return area?.cell.row === row && area.cell.column === column ? area : null;
  };
  there.rows.forEach(({ id: wantRow }, r) =>
    there.columns.forEach(({ id: wantColumn }, c) => {
      const [row, column] = [rows.order[r], columns.order[c]];
      const area = reach(want, wantRow, wantColumn);
      const own = reach(soFar, row, column);
      const to = area
        ? cellKey(rowOf.get(area.rows.at(-1)!)!, columnOf.get(area.columns.at(-1)!)!)
        : null;
      if (to !== (own && cellKey(own.rows.at(-1)!, own.columns.at(-1)!))) {
        cellAt(row, column).to = to;
      }
    }),
  );
  if (changed.size > 0) said.push('some cells are merged differently');
  soFar = withTableEdit(soFar, { ...NO_TABLE_EDIT, cells: Array.from(changed.values()) });

  // What they say
  there.rows.forEach(({ id: wantRow }, r) =>
    there.columns.forEach(({ id: wantColumn }, c) => {
      const [row, column] = [rows.order[r], columns.order[c]];
      const words = cellMarkdown(want, { row: wantRow, column: wantColumn });
      if (cellMarkdown(soFar, { row, column }) === words) return;
      cellAt(row, column).words = words;
      const [h, k] = [down[r], across[c]];
      if (h === null || k === null) return;
      const at = `${calling(now, 'row', h)}, ${calling(now, 'column', k)}`;
      const [before, after] = [now[h][k], then[r][c]];
      if (!before) said.push(`${at}: ${quoted(after)}`);
      else if (!after) said.push(`${at}: empty (it says ${quoted(before)})`);
      else if (before === after) said.push(`${at}: ${quoted(after)}, formatted differently`);
      else said.push(`${at}: ${quoted(before)} → ${quoted(after)}`);
    }),
  );
  soFar = withTableEdit(soFar, { ...NO_TABLE_EDIT, cells: Array.from(changed.values()) });

  // Which side they're on (but for cells that are said to be on one of their own)
  const lookOf = saidOfCells(want, looks.cells);
  const rowIn = new Map(rows.order.map((id, i) => [id, there.rows[i].id]));
  const aligned: NonNullable<ProposedTableEdit['aligned']> = {};
  there.columns.forEach(({ id }, c) => {
    const column = columns.order[c];
    const own = (row: string) => lookOf.get(cellKey(row, id))?.textAlign !== undefined;
    const side = columnAlign(want, id, own);
    if (columnAlign(soFar, column, (row) => own(rowIn.get(row) ?? '')) === side) return;
    aligned[column] = side ?? 'left';
    const where = side === 'center' ? 'in the middle' : `on the ${side ?? 'left'}`;
    if (across[c] !== null) said.push(`${calling(then, 'column', c)} ${where}`);
  });

  soFar = withTableEdit(soFar, { ...NO_TABLE_EDIT, aligned });

  // How it looks: as a whole, its sizes, then its cells
  const look: ProposedTableLook = {};
  const lookingSo = withLook(soFar, { table: looks.table });
  const whole = Object.keys(looks.table).flatMap((field) => {
    const to = tableLookValue(lookingSo, field);
    return tableLookValue(soFar, field) === to ? [] : [[field, to] as const];
  });
  if (whole.length > 0) {
    look.table = Object.fromEntries(whole) as ProposedTableLook['table'];
    said.push(...sayTableLook(look.table!).map((words) => `the table: ${words}`));
    soFar = withLook(soFar, look);
  }
  const trackAt = (axis: Axis, id: string) => {
    const i = there[trackField(axis)].findIndex((t) => t.id === id);
    if (axis === 'row' && there.rows[i].header) return 'its titles';
    const name = calling(then, axis, i);
    return name.startsWith('"') ? `${axis} ${name}` : name;
  };
  // (None too small to use)
  const sizeOf = (axis: Axis, id: string, size: number) =>
    withLook(soFar, { [axis === 'row' ? 'heights' : 'widths']: { [id]: size } })[trackField(axis)][
      id
    ].size;
  for (const [id, asked] of Object.entries(looks.widths)) {
    const column = columnOf.get(id)!;
    const [was, width] = [Math.round(soFar.columns[column].size), sizeOf('column', column, asked)];
    if (was === width) continue;
    (look.widths ??= {})[column] = width;
    const before = columns.added.includes(column) ? '' : ` (now ${was})`;
    said.push(`${trackAt('column', id)} ${width} wide${before}`);
  }
  for (const [id, asked] of Object.entries(looks.heights)) {
    const row = rowOf.get(id)!;
    const height = asked === null ? null : sizeOf('row', row, asked);
    const least = soFar.rows[row].min;
    if (height === (least === undefined ? null : Math.round(least))) continue;
    (look.heights ??= {})[row] = height;
    said.push(
      `${trackAt('row', id)} ${height === null ? 'as high as its words need' : `at least ${height} high`}`,
    );
  }
  const cellLooks: Record<string, ProposedCellLook> = {};
  for (const [key, wanted] of lookOf) {
    const [wantRow, wantColumn] = key.split(':');
    const [row, column] = [rowOf.get(wantRow)!, columnOf.get(wantColumn)!];
    if (isCovered(soFar, row, column)) continue;
    const cell = soFar.cells[cellKey(row, column)];
    const differs = Object.entries(wanted).flatMap(([name, value]) => {
      const field = name as keyof ProposedCellLook;
      const to = lookValue(soFar, { [field]: value ?? undefined }, field);
      return lookValue(soFar, cell, field) === to ? [] : [[field, to] as const];
    });
    if (differs.length > 0) cellLooks[cellKey(row, column)] = Object.fromEntries(differs);
  }
  if (Object.keys(cellLooks).length > 0) look.cells = cellLooks;
  // …said as it's written: of rows, columns and cells, as far as it changes any of theirs
  for (const { row, column, look: wanted } of looks.cells) {
    const area = (row ? [row] : there.rows.map((t) => t.id)).flatMap((r) =>
      (column ? [column] : there.columns.map((t) => t.id)).map((c) => ({
        said: lookOf.get(cellKey(r, c)),
        change: cellLooks[cellKey(rowOf.get(r)!, columnOf.get(c)!)],
      })),
    );
    const changes = Object.entries(wanted).filter(([name, value]) => {
      const field = name as keyof ProposedCellLook;
      return area.some(({ said, change }) => said?.[field] === value && change && field in change);
    });
    if (changes.length === 0) continue;
    const words = sayCellLook(Object.fromEntries(changes) as ProposedCellLook).join(', ');
    const at = [row && trackAt('row', row), column && trackAt('column', column)];
    said.push(
      row && column
        ? `${at.map((name) => name!.replace(/^(row|column) "/, '"')).join(', ')}: ${words}`
        : `${at[0] ?? at[1]}: ${words}`,
    );
  }

  const cells = Array.from(changed.values());
  const looksNew = Object.keys(look).length > 0;
  const same =
    said.length === 0 && cells.length === 0 && Object.keys(aligned).length === 0 && !looksNew;
  const edit = {
    ...structure,
    cells,
    ...(Object.keys(aligned).length > 0 ? { aligned } : {}),
    ...(looksNew ? { look } : {}),
    said: said.slice(0, SAID),
    total: said.length,
  };
  return { edit: same ? null : edit, rows: rowOf, columns: columnOf };
}

/** Changes nothing. */
export const NO_TABLE_EDIT: ProposedTableEdit = {
  rows: { order: [], added: [], removed: [] },
  columns: { order: [], added: [], removed: [] },
  cells: [],
  said: [],
  total: 0,
};

/** Everything in an order of its own: what the proposal doesn't know of, after what it was after. */
function inOrder(current: string[], { order }: ProposedTracks): string[] {
  const out = order.filter((id) => current.includes(id));
  current.forEach((id, i) => {
    if (order.includes(id)) return;
    let before = i - 1;
    while (before >= 0 && !out.includes(current[before])) before -= 1;
    out.splice(before < 0 ? 0 : out.indexOf(current[before]) + 1, 0, id);
  });
  return out;
}

const ids = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];

/**
 * A table with a proposal's changes made to it, as it is by now. Rows and
 * columns that have gone since stay gone, and what was to change in them
 * with them. (A proposal is from outside: anything malformed changes nothing.)
 */
export function withTableEdit(table: TableElement, edit: ProposedTableEdit): TableElement {
  let next = table;
  const change = (by: object | null) => {
    if (by) next = { ...next, ...by };
  };
  /** Titles in the first rows (or columns), in bold; what no longer is one isn't. */
  const retitle = (axis: Axis, on: boolean, count = 1) => {
    const before = next;
    change(setHeader(next, axis, on, count));
    const [was, are] = [new Set(titlesOf(before, axis)), new Set(titlesOf(next, axis))];
    for (const id of new Set([...was, ...are])) {
      if (was.has(id) !== are.has(id))
        change(changeCells(next, inBold(next, axis, id, are.has(id))));
    }
  };
  const known = (tracks: Partial<ProposedTracks> | undefined): ProposedTracks => ({
    order: Array.from(new Set(ids(tracks?.order))),
    added: ids(tracks?.added),
    removed: ids(tracks?.removed),
  });
  for (const [axis, tracks] of [
    ['column', known(edit.columns)],
    ['row', known(edit.rows)],
  ] as const) {
    const field = trackField(axis);
    const titled = titlesOf(next, axis).length > 0;
    const order = () => trackOrder(next[field]);
    // What's new first, so there's always something left when others go
    tracks.order.forEach((id, i) => {
      if (!tracks.added.includes(id) || next[field][id] || id.includes(':')) return;
      const before = tracks.order.slice(0, i).reverse();
      const after = before.find((other) => next[field][other]);
      change(insertTracks(next, axis, after ? order().indexOf(after) + 1 : 0, [id]));
    });
    const gone = tracks.removed.filter((id) => next[field][id]);
    if (gone.length > 0) change(removeTracks(next, axis, gone));
    inOrder(order(), tracks).forEach((id, i) => {
      if (order()[i] !== id) change(moveTracks(next, axis, [id], i));
    });
    // Titles are the first of them, whichever those are now
    const titles = titlesOf(next, axis);
    if (titled && (titles.length === 0 || titles.some((id, i) => order()[i] !== id))) {
      retitle(axis, true, Math.max(1, titles.length));
    }
  }

  const cells = Array.isArray(edit.cells) ? edit.cells : [];
  const reaches = cells.filter(({ to }) => to !== undefined);
  change(
    changeCells(
      next,
      Object.fromEntries(
        reaches.map(({ row, column, to }) => [cellKey(row, column), { to: to ?? undefined }]),
      ),
    ),
  );
  const { titles } = edit;
  for (const axis of ['row', 'column'] as const) {
    const on = titles?.[axis];
    if (typeof on !== 'boolean' || on === hasHeader(next, axis)) continue;
    retitle(axis, on);
  }
  const written: Record<string, Partial<TableCell>> = {};
  for (const { row, column, words } of cells) {
    if (typeof words !== 'string') continue;
    const isTitle = next.rows[row]?.header || next.columns[column]?.header;
    // (Its colours, and all that Markdown can't say, stay on the words that do)
    const now = next.cells[cellKey(row, column)];
    const says = carriedOver({ text: now?.text ?? '', runs: now?.runs }, markdownWords(words));
    written[cellKey(row, column)] = {
      runs: undefined,
      ...(isTitle ? formatted(formatRange(textRuns(says), { bold: true })) : says),
    };
  }
  for (const [column, side] of Object.entries(edit.aligned ?? {})) {
    if (!['left', 'center', 'right'].includes(side)) continue;
    for (const row of trackOrder(next.rows)) {
      const key = cellKey(row, column);
      written[key] = { ...written[key], textAlign: side === 'left' ? undefined : side };
    }
  }
  change(changeCells(next, written));
  return edit.look ? withLook(next, edit.look) : next;
}

const titlesOf = (table: TableElement, axis: Axis) =>
  trackOrder(table[trackField(axis)]).filter((id) => table[trackField(axis)][id].header);

/** The words of a row (or column) in bold, or not: those that are titles the other way stay. */
function inBold(
  table: TableElement,
  axis: Axis,
  id: string,
  on: boolean,
): Record<string, Partial<TableCell>> {
  const across = trackOrder(axis === 'row' ? table.columns : table.rows);
  return Object.fromEntries(
    across.flatMap((other) => {
      const [row, column] = axis === 'row' ? [id, other] : [other, id];
      const key = cellKey(row, column);
      const cell = table.cells[key];
      const stays = !on && (table.rows[row]?.header || table.columns[column]?.header);
      if (!cell?.text || stays) return [];
      const { text, runs } = formatted(formatRange(textRuns(cell), { bold: on }));
      return [[key, { text, runs }]];
    }),
  );
}
