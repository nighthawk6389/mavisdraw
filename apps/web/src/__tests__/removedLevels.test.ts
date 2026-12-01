import { describe, it, expect } from 'vitest';
import type { Diagram, MavisElement } from '@mavisdraw/types';
import { removedLevels } from '../editor/removedLevels';

const diagram = (id: string, parent: string | null) => ({ id, parentDiagramId: parent }) as Diagram;
const portal = (id: string, target: string, isDeleted = false) =>
  ({ id, type: 'portal', targetDiagramId: target, isDeleted }) as unknown as MavisElement;

const diagrams = new Map(
  [
    diagram('root', null),
    diagram('platform', 'root'),
    diagram('storage', 'platform'),
    diagram('notes', 'root'),
  ].map((d) => [d.id, d] as const),
);
const map = (...els: MavisElement[]) => new Map(els.map((e) => [e.id, e] as const));

describe('levels whose component was deleted', () => {
  it('none while their portals are there', () => {
    expect(removedLevels(diagrams, map(portal('p', 'platform'), portal('s', 'storage')))).toEqual(
      new Set(),
    );
  });

  it('a deleted portal’s level, and everything under it', () => {
    const removed = removedLevels(
      diagrams,
      map(portal('p', 'platform', true), portal('s', 'storage')),
    );
    expect(removed).toEqual(new Set(['platform', 'storage']));
  });

  it('not while another portal (a copy) still opens it', () => {
    expect(
      removedLevels(diagrams, map(portal('p', 'platform', true), portal('p2', 'platform'))),
    ).toEqual(new Set());
  });

  it('not a level no portal opens (made from the diagram list), or whose portal isn’t loaded', () => {
    expect(removedLevels(diagrams, map())).toEqual(new Set());
  });
});
