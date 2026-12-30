import { describe, expect, it } from 'vitest';
import type { Arrowhead, Diagram, LinearElement, MavisElement } from '@mavisdraw/types';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';
import { mapArrowheadToExcalidraw, mapArrowheadToMavis } from '../excalidraw/mapping';
import { mapArrowheadToMiro } from '../miro/mapping';

const ALL: Arrowhead[] = [
  'none',
  'arrow',
  'triangle',
  'triangle-outline',
  'dot',
  'circle',
  'diamond',
  'diamond-outline',
  'bar',
  'one',
  'many',
  'one-or-many',
  'zero-or-one',
  'zero-or-many',
];

const line = (id: string, startArrowhead: Arrowhead, endArrowhead: Arrowhead) =>
  ({
    id,
    diagramId: 'd',
    type: 'arrow',
    x: 0,
    y: 0,
    width: 100,
    height: 0,
    points: [
      [0, 0],
      [100, 0],
    ],
    startArrowhead,
    endArrowhead,
    routingMode: 'straight',
    startBinding: null,
    endBinding: null,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'none',
    strokeWidth: 2,
    strokeStyle: 'solid',
    opacity: 100,
    angle: 0,
    groupIds: [],
    boundElements: [],
    isDeleted: false,
  }) as unknown as LinearElement;

describe('arrowheads in other apps’ files', () => {
  it('draw.io has every one, at either end', () => {
    const lines = ALL.map((kind, i) => line(`l${i}`, kind, ALL[ALL.length - 1 - i]));
    const xml = exportToDrawio(
      [{ id: 'd', title: 'D' } as Diagram],
      new Map<string, MavisElement[]>([['d', lines]]),
    );
    const back = importFromDrawio(xml).elements.filter(
      (el): el is LinearElement => el.type === 'arrow',
    );
    expect(back.map((el) => el.startArrowhead)).toEqual(ALL);
    expect(back.map((el) => el.endArrowhead)).toEqual([...ALL].reverse());
  });

  it('Excalidraw has every one, and what it called some before is still read', () => {
    const there = ALL.map((kind) => mapArrowheadToMavis(mapArrowheadToExcalidraw(kind)));
    expect(there).toEqual(ALL);
    const before = ['crowfoot_one', 'crowfoot_many', 'crowfoot_one_or_many'];
    const now = ['cardinality_one', 'cardinality_many', 'cardinality_one_or_many'];
    expect(now.map(mapArrowheadToMavis)).toEqual(before.map(mapArrowheadToMavis));
  });

  it('Miro gets names it knows', () => {
    expect(mapArrowheadToMiro('triangle')).toBe('filled_triangle');
    expect(mapArrowheadToMiro('dot')).toBe('filled_oval');
    expect(mapArrowheadToMiro('many')).toBe('erd_many');
    expect(new Set(ALL.map(mapArrowheadToMiro)).size).toBe(ALL.length);
  });
});
