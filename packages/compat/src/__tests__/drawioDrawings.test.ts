import { describe, expect, it } from 'vitest';
import type { Diagram, LinearElement, MavisElement } from '@mavisdraw/types';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';

const line = (over: Partial<LinearElement>): LinearElement => ({
  id: 'a',
  type: 'freedraw',
  diagramId: 'd',
  x: 100,
  y: 50,
  width: 60,
  height: 30,
  angle: 0,
  opacity: 100,
  strokeColor: '#e03131',
  backgroundColor: 'transparent',
  fillStyle: 'none',
  strokeWidth: 3,
  strokeStyle: 'solid',
  roughness: 0,
  seed: 1,
  renderMode: 'clean',
  layerId: 'default',
  groupIds: [],
  isLocked: false,
  isDeleted: false,
  boundElements: [],
  version: 1,
  updatedAt: 0,
  points: [
    [0, 0],
    [20.25, 14],
    [41, -16],
    [60, 4],
  ],
  startBinding: null,
  endBinding: null,
  routingMode: 'straight',
  startArrowhead: 'none',
  endArrowhead: 'none',
  ...over,
});

const written = (elements: MavisElement[]) =>
  exportToDrawio([{ id: 'd', title: 'Page' } as Diagram], new Map([['d', elements]]));

const roundTrip = (elements: MavisElement[]) =>
  importFromDrawio(written(elements)).elements as LinearElement[];

describe('pen drawings in draw.io files', () => {
  it('are there, and drawings again when they’re back', () => {
    const [drawing, ...rest] = roundTrip([line({})]);
    expect(rest).toEqual([]);
    expect(drawing).toMatchObject({
      type: 'freedraw',
      x: 100,
      y: 50,
      strokeColor: '#e03131',
      strokeWidth: 3,
      startArrowhead: 'none',
      endArrowhead: 'none',
    });
    const points = drawing.points.map((p) => p.map((v) => Math.round(v)));
    expect(points).toEqual([
      [0, 0],
      [20, 14],
      [41, -16],
      [60, 4],
    ]);
  });

  it('a marker’s is as see-through, and so is any line', () => {
    const [marker, arrow] = roundTrip([
      line({ opacity: 40, strokeWidth: 16 }),
      line({ id: 'b', type: 'arrow', endArrowhead: 'arrow', opacity: 55 }),
    ]);
    expect(marker).toMatchObject({ type: 'freedraw', opacity: 40, strokeWidth: 16 });
    expect(arrow).toMatchObject({ type: 'arrow', opacity: 55 });
  });

  it('one of a single point is nothing to see', () => {
    expect(written([line({ points: [[0, 0]] })])).not.toContain('edge="1"');
  });
});
