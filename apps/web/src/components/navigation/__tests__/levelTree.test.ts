import { describe, expect, it } from 'vitest';
import type { Diagram, MavisElement } from '@mavisdraw/types';
import { elementCountsKey, levelRows, SHOW_ALL, type Fold } from '../levelTree';

const level = (id: string, parentDiagramId: string | null, createdAt = 0) =>
  ({ id, title: id, parentDiagramId, createdAt }) as Diagram;
const mapOf = (...levels: Diagram[]) => new Map(levels.map((d) => [d.id, d]));
const shown = (rows: ReturnType<typeof levelRows>) =>
  rows.map(
    (r) => `${'-'.repeat(r.depth)}${r.diagram.id}${r.hasChildren ? (r.open ? ' v' : ' >') : ''}`,
  );

const small = mapOf(
  level('root', null),
  level('a', 'root', 1),
  level('b', 'root', 2),
  level('a1', 'a'),
);

describe('the list of levels', () => {
  it('shows every level of a small map, each under the one it is in', () => {
    expect(shown(levelRows(small, ['root'], new Map()))).toEqual(['root v', '-a v', '--a1', '-b']);
  });

  it('has them by name, wherever they came from: 2 before 10', () => {
    const names = ['service 10', 'Zebra', 'api', 'service 2', 'Billing'];
    const levels = names.map((name, i) => level(name, 'root', i));
    const rows = levelRows(mapOf(level('root', null), ...levels), ['root'], new Map());
    expect(rows.slice(1).map((r) => r.diagram.title)).toEqual([
      'api',
      'Billing',
      'service 2',
      'service 10',
      'Zebra',
    ]);
  });

  it('keeps folded what was folded, until someone goes in there', () => {
    const folds = new Map<string, Fold>([['a', { open: false, at: 'root' }]]);
    expect(shown(levelRows(small, ['root'], folds))).toEqual(['root v', '-a >', '-b']);
    // ⌘K, or a card: the level on screen is never hidden in the list
    expect(shown(levelRows(small, ['root', 'a', 'a1'], folds))).toContain('--a1');
    // Folded while in there, it does as it's told
    const here = new Map<string, Fold>([['a', { open: false, at: 'a1' }]]);
    expect(shown(levelRows(small, ['root', 'a', 'a1'], here))).not.toContain('--a1');
  });

  it('starts a large map folded, but for the way to where you are', () => {
    const many = [level('root', null)];
    for (let i = 0; i < SHOW_ALL; i++)
      many.push(level(`s${i}`, 'root', i), level(`s${i}x`, `s${i}`));
    const large = mapOf(...many);
    const rows = levelRows(large, ['root', 's7'], new Map());
    expect(rows).toHaveLength(1 + SHOW_ALL);
    const inside = levelRows(large, ['root', 's7', 's7x'], new Map());
    expect(inside).toHaveLength(2 + SHOW_ALL);
    expect(inside.find((r) => r.diagram.id === 's7x')).toMatchObject({ parentId: 's7', depth: 2 });
  });
});

describe('how many shapes a level says it has', () => {
  it('leaves out the lines between them and the words in them', () => {
    const el = (id: string, type: string, more = {}) =>
      ({ id, type, diagramId: 'd', isDeleted: false, ...more }) as unknown as MavisElement;
    const elements = new Map(
      [
        el('box', 'rectangle'),
        el('label', 'text', { containerId: 'box' }),
        el('note', 'text', { containerId: null }),
        el('arrow', 'arrow'),
        el('line', 'line'),
        el('gone', 'ellipse', { isDeleted: true }),
      ].map((e) => [e.id, e]),
    );
    expect(elementCountsKey(elements)).toBe('d:2');
  });
});
