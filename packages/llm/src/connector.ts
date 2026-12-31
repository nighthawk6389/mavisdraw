import type { Arrowhead, LinearElement } from '@mavisdraw/types';

/**
 * How a connector is written between what it joins: `-->`, `<-->` or `---`
 * for most; with what its ends say when they say more than a direction, the
 * way Mermaid writes them: `||--o{` (one to zero or many), `--|>` (is a kind
 * of), `*--` (is made of). Dashed: `-.->`, `||..o{`.
 */
export interface ConnectorLook {
  heads: [start: Arrowhead, end: Arrowhead];
  dashed: boolean;
}

/** …said to whoever writes one. */
export const ARROWS_HELP =
  'How it is drawn: `-->` (the usual), `<-->`, `---` (a plain line) or `-.->` (dashed); between tables, how many of each: `||--o{` (one to zero or many; an end is `||`, `o|`, `o{` or `|{`); between classes, `--|>` (is a kind of), `*--` (is made of) or `o--` (has)';

/** An end as it's written on the left of the line, and on its right. */
const SIGNS: Partial<Record<Arrowhead, [string, string]>> = {
  arrow: ['<', '>'],
  'triangle-outline': ['<|', '|>'],
  diamond: ['*', '*'],
  'diamond-outline': ['o', 'o'],
  bar: ['|', '|'],
  one: ['||', '||'],
  many: ['}', '{'],
  'zero-or-one': ['|o', 'o|'],
  'zero-or-many': ['}o', 'o{'],
  'one-or-many': ['}|', '|{'],
};

/** Ends that say where it goes: on its start alone, it goes the other way. */
const POINTS: ReadonlySet<Arrowhead> = new Set(['arrow', 'triangle', 'triangle-outline']);

const headsOf = ({ type, startArrowhead, endArrowhead }: LinearElement): ConnectorLook['heads'] => [
  startArrowhead ?? 'none',
  endArrowhead ?? (type === 'arrow' ? 'arrow' : 'none'),
];

/** Whether it was drawn from what it points to: its only head is where it starts. */
export function pointsBack(connector: LinearElement): boolean {
  const [start, end] = headsOf(connector);
  return POINTS.has(start) && end === 'none';
}

/** What a connector joins, the way it points. */
export function connectorEnds(
  connector: LinearElement,
): Record<'from' | 'to', LinearElement['startBinding']> {
  const { startBinding, endBinding } = connector;
  return pointsBack(connector)
    ? { from: endBinding, to: startBinding }
    : { from: startBinding, to: endBinding };
}

/** …and how it's written between them. */
export function writtenConnector(connector: LinearElement): string {
  const drawn = headsOf(connector);
  const [left, right] = pointsBack(connector) ? [drawn[1], drawn[0]] : drawn;
  const sign = (head: Arrowhead, side: 0 | 1) =>
    head === 'none' ? '' : (SIGNS[head] ?? SIGNS.arrow!)[side];
  const [start, end] = [sign(left, 0), sign(right, 1)];
  const plain = /^<?$/.test(start) && /^>?$/.test(end);
  const dashed = !!connector.strokeStyle && connector.strokeStyle !== 'solid';
  const line = dashed ? (plain ? '-.-' : '..') : start || end ? '--' : '---';
  return start + line + end;
}

const either = (side: 0 | 1) =>
  Object.values(SIGNS)
    .map((signs) => signs[side])
    .sort((a, b) => b.length - a.length)
    .map((sign) => sign.replace(/[|*{}]/g, '\\$&'))
    .join('|');

/** A written connector: for a line that has one in it. */
export const CONNECTOR = `(?:${either(0)})?(?:-\\.+-|-{2,}|={2,}|\\.{2,})(?:>+|${either(1)})?`;
const PARTS = new RegExp(`^(${either(0)})?(-\\.+-|-{2,}|={2,}|\\.{2,})(>+|${either(1)})?$`);

const headOf = (sign: string | undefined, side: 0 | 1): Arrowhead => {
  if (!sign) return 'none';
  const found = Object.entries(SIGNS).find(([, signs]) => signs[side] === sign);
  return (found?.[0] as Arrowhead) ?? 'arrow';
};

/** What a written connector looks like; null for what isn't one. */
export function readConnector(written: string): ConnectorLook | null {
  const parts = PARTS.exec(written.trim());
  if (!parts) return null;
  return { heads: [headOf(parts[1], 0), headOf(parts[3], 1)], dashed: parts[2].includes('.') };
}

/** A connector drawn that way. */
export const connectorLook = ({
  heads: [startArrowhead, endArrowhead],
  dashed,
}: ConnectorLook): Pick<
  LinearElement,
  'type' | 'startArrowhead' | 'endArrowhead' | 'strokeStyle'
> => ({
  type: startArrowhead === 'none' && endArrowhead === 'none' ? 'line' : 'arrow',
  startArrowhead,
  endArrowhead,
  strokeStyle: dashed ? 'dashed' : 'solid',
});
