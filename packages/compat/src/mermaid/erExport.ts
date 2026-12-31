import type {
  Arrowhead,
  LinearElement,
  MavisElement,
  PortalElement,
  TableElement,
  TextElement,
  TrackBinding,
} from '@mavisdraw/types';
import { isTable, KEY_MARK, tableLayout, tableWords } from '@mavisdraw/math';
import type { ErField } from './er';
import { joinRows, MANY, type Entity, type Relation } from './erRows';
import { word } from './erWord';
import { withRows, type JoinedRows } from './joins';
import { unusedNames } from './unused';

/**
 * A diagram of a database's tables as Mermaid's own kind for those
 * (`erDiagram`): each a name over its fields, joined by how many there are
 * of each.
 */

interface TableEntity {
  name: string;
  /** With the row each is in. */
  fields: Array<ErField & { row: string }>;
  hasKeys: boolean;
}

/** An entity in the file: its fields named as they are there. */
type Written = Omit<Entity, 'fields'> & Pick<TableEntity, 'fields'>;

const oneLine = (words: string) => words.replace(/\s+/g, ' ').trim();
/** What a type looks like: `varchar(99)`, `timestamp with time zone`, not a sentence. */
const TYPE = /^\p{L}[\p{L}\p{N}_ ()[\],.?<>-]{0,39}$/u;

/** A table as an entity: a title over rows that have a name, their keys and type; null if it isn't. */
function entityOf(table: TableElement): TableEntity | null {
  const { rows } = tableLayout(table);
  const words = tableWords(table).map((row) => row.map(oneLine));
  const [title, ...others] = words[0] ? words[0].filter(Boolean) : [];
  if (!title || others.length > 0) return null;
  const said = words
    .map((cells, r) => ({ cells, id: rows[r].id, header: rows[r].header }))
    // (A second row of titles says what the columns are)
    .filter(({ cells, header }, r) => r > 0 && !header && cells.some(Boolean));
  const columns = words[0].map((_, c) => said.map(({ cells }) => cells[c]));
  const isKeys = (column: string[]) =>
    column.some(Boolean) && column.every((word) => !word || KEY_MARK.test(word));
  const keys = columns.findIndex(isKeys);
  const [name, ...rest] = columns.map((_, c) => c).filter((c) => c !== keys);
  if (said.length > 0 && (name === undefined || columns[name].some((word) => !word))) return null;
  const typed =
    rest.length > 0 && columns[rest[0]].every((word) => !word || TYPE.test(word))
      ? rest.shift()
      : undefined;
  const fields = said.map(({ cells, id }) => {
    const comment = rest
      .map((c) => cells[c])
      .filter(Boolean)
      .join(', ');
    return {
      row: id,
      name: cells[name],
      type: typed === undefined ? '' : cells[typed],
      keys: keys < 0 ? [] : (cells[keys].toUpperCase().match(/[PFU]K/g) ?? []),
      ...(comment ? { comment } : {}),
    };
  });
  return { name: title, fields, hasKeys: keys >= 0 };
}

const AS_TO: Partial<Record<Arrowhead, Arrowhead>> = { bar: 'one', many: 'zero-or-many' };
const SIGNS: Partial<Record<Arrowhead, [string, string]>> = {
  one: ['||', '||'],
  'zero-or-one': ['|o', 'o|'],
  'one-or-many': ['}|', '|{'],
  'zero-or-many': ['}o', 'o{'],
};

/** How many there are at each end, as Mermaid needs it said even of a plain arrow. */
function headsOf(arrow: LinearElement, ends: Array<ErField | undefined>): [Arrowhead, Arrowhead] {
  const drawn = [arrow.startArrowhead, arrow.endArrowhead];
  const known = drawn.map((head) => {
    const as = head && (AS_TO[head] ?? head);
    return as && SIGNS[as] ? as : null;
  });
  if (known[0] || known[1]) return [known[0] ?? 'one', known[1] ?? 'one'];
  // From a key to where it's used there can be many; else an arrow goes from
  // one that has the other's key to that
  const isKey = ends.map((field) => !!field?.keys.includes('PK') && !field.keys.includes('FK'));
  const [start, end] =
    isKey[0] !== isKey[1] ? isKey : drawn.map((head) => !!head && head !== 'none');
  if (start === end) return ['one', 'one'];
  return start ? ['one', 'zero-or-many'] : ['zero-or-many', 'one'];
}

/** In quotes, which can't have any in them. */
const quoted = (text: string) => `"${oneLine(text).replace(/"/g, "'").replace(/[%\\]/g, ' ')}"`;
/** A line for a field. What Mermaid can't have in its type (`decimal(10,2)`) is said after it. */
function fieldLine({ name, type, keys, comment }: ErField): string {
  const exact = word(type) === type.replace(/ /g, '_') ? '' : type;
  const said = [exact, comment].filter(Boolean).join(', ');
  return [word(type) || '_', word(name), keys.join(', '), said && quoted(said)]
    .filter(Boolean)
    .join(' ');
}

/**
 * The diagram and those in it as an `erDiagram`, when all there is on it are
 * tables of a database: joined by how many there are of each, or with keys
 * marked. Null for any other diagram.
 */
export function exportEr(
  rootDiagramId: string,
  live: (diagramId: string) => MavisElement[],
  isPart: (el: MavisElement) => boolean,
  direction: string,
): string | null {
  const lines: string[] = [];
  const entities = new Map<string, Written>();
  const connectors: Array<{ arrow: LinearElement; label: string | null }> = [];
  const used = new Set<string>();
  const unused = unusedNames(used);
  const visited = new Set<string>();
  let evidence = false;

  const idFor = (name: string) => {
    const plain = oneLine(name)
      .replace(/["%\\]/g, ' ')
      .trim();
    const id = unused(plain || 'table');
    used.add(id);
    return id;
  };
  const written = (id: string) =>
    /^[A-Za-z_][\w-]*$/.test(id) && !RESERVED.test(id) ? id : `"${id}"`;

  const writeLevel = (diagramId: string, indent: string): boolean => {
    visited.add(diagramId);
    const elements = live(diagramId);
    const labels = new Map(
      elements.flatMap((el) =>
        el.type === 'text' && (el as TextElement).containerId
          ? [[(el as TextElement).containerId!, oneLine((el as TextElement).text)] as const]
          : [],
      ),
    );
    const shapes = elements.filter(isPart).sort((a, b) => a.y - b.y || a.x - b.x);
    for (const el of shapes) {
      if (el.type === 'portal') {
        const { label, targetDiagramId } = el as PortalElement;
        const id = idFor(label || 'Nested diagram');
        entities.set(el.id, { id, label: id, fields: [] });
        lines.push(`${indent}subgraph ${written(id)}`);
        const inner =
          !targetDiagramId ||
          visited.has(targetDiagramId) ||
          writeLevel(targetDiagramId, `${indent}  `);
        if (!inner) return false;
        lines.push(`${indent}end`);
        continue;
      }
      const entity = isTable(el) ? entityOf(el) : null;
      if (!entity) return false;
      const id = idFor(entity.name);
      if (entity.hasKeys) evidence = true;
      const fields = entity.fields.map((field) => ({ ...field, name: word(field.name) }));
      entities.set(el.id, { id, label: entity.name, fields });
      const alias = id === entity.name ? '' : `[${quoted(entity.name)}]`;
      if (fields.length === 0) lines.push(`${indent}${written(id)}${alias}`);
      else {
        lines.push(`${indent}${written(id)}${alias} {`);
        lines.push(...entity.fields.map((field) => `${indent}  ${fieldLine(field)}`));
        lines.push(`${indent}}`);
      }
    }
    for (const el of elements) {
      if (el.type !== 'arrow' && el.type !== 'line') continue;
      connectors.push({ arrow: el as LinearElement, label: labels.get(el.id) || null });
    }
    return true;
  };
  if (!writeLevel(rootDiagramId, '  ') || entities.size === 0) return null;

  const relations: Relation[] = [];
  const rowsOf: JoinedRows[] = [];
  for (const { arrow, label } of connectors) {
    const ends = [arrow.startBinding, arrow.endBinding].map((binding) => ({
      entity: binding && entities.get(binding.elementId),
      track: binding?.track as TrackBinding | undefined,
    }));
    const [from, to] = ends.map(({ entity }) => entity);
    if (!from || !to) continue;
    const at = ends.map(({ entity, track }) =>
      track?.axis === 'row' ? entity!.fields.find((f) => f.row === track.id) : undefined,
    );
    const heads = headsOf(arrow, at);
    if ([arrow.startArrowhead, arrow.endArrowhead].some((head) => head && SIGNS[head])) {
      evidence = true;
    }
    rowsOf.push([at[0]?.name ?? null, at[1]?.name ?? null]);
    relations.push({
      from: from.id,
      to: to.id,
      label,
      style: arrow.strokeStyle === 'solid' ? 'solid' : 'dotted',
      arrowStart: false,
      arrowEnd: false,
      heads,
    });
  }
  if (!evidence) return null;

  return [
    'erDiagram',
    `  direction ${direction}`,
    ...lines,
    ...labelled(relations, rowsOf, new Map(Array.from(entities.values(), (e) => [e.id, e]))).map(
      ({ from, to, label, style, heads: [start, end] }) =>
        `  ${written(from)} ${SIGNS[start]![0]}${style === 'solid' ? '--' : '..'}${SIGNS[end]![1]} ` +
        `${written(to)} : ${quoted(label ?? '')}`,
    ),
    '',
  ].join('\n');
}

/** Words that start a statement of Mermaid's, or are part of one. */
const RESERVED =
  /^(?:title|direction|style|class|classDef|click|subgraph|end|acc(?:Title|Descr)|to|one|zero|only|many|optionally|erDiagram|TB|BT|LR|RL|PK|FK|UK)$/i;

/**
 * Relationships labelled so that whoever reads them knows the rows they
 * join: by the field, when they have no label; and when they'd be read as
 * other rows than these (`joinRows`), with those after it.
 */
function labelled(
  relations: Relation[],
  rowsOf: JoinedRows[],
  entities: ReadonlyMap<string, Entity>,
): Relation[] {
  const ways = relations.map((relation, i): Array<string | null> => {
    const { label, heads } = relation;
    const [from, to] = rowsOf[i];
    if (!from && !to) return [label];
    const key = MANY.has(heads[0]) ? from : to;
    const field = key ? [label ? `${label} (${key})` : key] : [];
    return [...(label ? [label] : []), ...field, withRows(label, rowsOf[i])];
  });
  let now = relations.map((relation, i) => ({ ...relation, label: ways[i][0] }));
  for (let round = 0; round < 3; round++) {
    const read = joinRows(now, (id) => entities.get(id));
    now = now.map((relation, i) => {
      const as = read[i].rows ?? [null, null];
      const right = rowsOf[i].every((row, end) => row === null || row === as[end]);
      const next = ways[i][ways[i].indexOf(relation.label) + 1];
      return right || next === undefined ? relation : { ...relation, label: next };
    });
  }
  return now;
}
