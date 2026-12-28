import type { Arrowhead } from '@mavisdraw/types';
import type { ErField } from './er';
import { readRows, type JoinedRows } from './joins';
import type { MermaidEdge, MermaidNode } from './parse';

/**
 * Which fields a relationship between two entities joins. Mermaid doesn't
 * say, but a schema mostly does: the one that belongs to another has a field
 * with its key (`customer_id FK`), which is that one's own key.
 */

export type Relation = MermaidEdge & { heads: [Arrowhead, Arrowhead] };
export type Entity = Pick<MermaidNode, 'id' | 'label' | 'fields'>;

export const MANY: ReadonlySet<Arrowhead> = new Set(['zero-or-many', 'one-or-many', 'many']);

const plain = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** `customers`, `companies`, `addresses`: how a field that points to one says it. */
const singular = (name: string) =>
  name
    .replace(/ies$/, 'y')
    .replace(/(ss|sh|ch|x)es$/, '$1')
    .replace(/([^s])s$/, '$1');

/** Whether a field is named after an entity, and looks like its key. */
function pointsTo(field: ErField, entity: Entity): boolean {
  const name = plain(field.name);
  const key = field.keys.includes('FK') || /(id|key|code|number|no|ref|uuid)$/.test(name);
  return (
    key &&
    [entity.id, entity.label].some((called) => {
      const one = singular(plain(called));
      return one.length > 1 && name.includes(one) && name !== one + 's';
    })
  );
}

/** An entity's own key: the field like `field` when it has several. */
function ownKey(entity: Entity, field?: ErField): ErField | undefined {
  const fields = entity.fields ?? [];
  const keys = fields.filter((f) => f.keys.includes('PK'));
  return (
    keys.find((f) => plain(f.name) === plain(field?.name ?? '')) ??
    keys[0] ??
    fields.find((f) => ['id', `${singular(plain(entity.label))}id`].includes(plain(f.name)))
  );
}

/** The rows a label names itself (`withRows`), if both tables have them. */
function rowsSaid({ label }: Relation, from: Entity, to: Entity) {
  const has = ({ fields }: Entity, name: string | null) =>
    name === null || !!fields?.some((f) => f.name === name);
  return readRows(label ?? '').find(({ rows }) => has(from, rows[0]) && has(to, rows[1]));
}

/** The relationships, each at the fields it joins where that's clear. */
export function joinRows(
  relations: readonly Relation[],
  entityOf: (id: string) => Entity | undefined,
): Relation[] {
  const taken = new Set<ErField>();
  const known = relations.map((relation) => {
    const [from, to] = [entityOf(relation.from), entityOf(relation.to)];
    const said = from && to && rowsSaid(relation, from, to);
    if (!said) return null;
    for (const [entity, name] of [[from, said.rows[0]] as const, [to, said.rows[1]] as const]) {
      const field = entity.fields?.find((f) => f.name === name);
      if (field && field !== ownKey(entity)) taken.add(field);
    }
    return { ...relation, ...said };
  });
  /** How many relationships an entity may have the key to another for. */
  const keysOf = (id: string) =>
    relations.filter(({ from, to, heads: [start, end] }) => {
      const eitherWay = !MANY.has(start) && !MANY.has(end);
      return (to === id && (eitherWay || MANY.has(end))) || (from === id && MANY.has(start));
    }).length;
  return relations.map((relation, i) => {
    if (known[i]) return known[i];
    const [from, to] = [entityOf(relation.from), entityOf(relation.to)];
    if (!from?.fields?.length || !to?.fields?.length) return relation;
    const [startMany, endMany] = relation.heads.map((head) => MANY.has(head));
    // The one there are many of has the other's key; between two of one each,
    // the second belongs to the first
    if (startMany && endMany) return relation;
    const order: Array<[Entity, Entity, boolean]> = startMany
      ? [[from, to, true]]
      : endMany
        ? [[to, from, false]]
        : [
            [to, from, false],
            [from, to, true],
          ];
    // The label may be which field it is, or have that after it: `places (customer_id)`
    const label = relation.label ?? '';
    const after = /^(.*\S)\s*\(([^()]+)\)$/.exec(label);
    const said = plain(label);
    for (const [child, parent, first] of order) {
      const own = ownKey(parent);
      const free = child.fields!.filter((f) => !taken.has(f) && f !== own);
      const loose = free.filter((f) => f.keys.includes('FK'));
      const named = free.filter((f) => pointsTo(f, parent));
      const byLabel = free.find((f) => said && plain(f.name) === said);
      const byTail = after ? free.find((f) => f.name === after[2]) : undefined;
      const field =
        byLabel ??
        byTail ??
        named.find((f) => said.length > 1 && plain(f.name).includes(said)) ??
        named.find((f) => f.keys.includes('FK')) ??
        named[0] ??
        (loose.length === 1 && keysOf(child.id) === 1 ? loose[0] : undefined);
      const key = field && ownKey(parent, field);
      if (!field || !key || (child === parent && field === key)) continue;
      taken.add(field);
      const rows: JoinedRows = first ? [field.name, key.name] : [key.name, field.name];
      // (Said by where it is now)
      if (byLabel) return { ...relation, label: null, rows };
      return { ...relation, label: byTail ? after![1] : relation.label, rows };
    }
    return relation;
  });
}
