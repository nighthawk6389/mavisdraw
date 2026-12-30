import { describe, expect, it } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import { isCovering, labelPaper, papersOf } from '../labelPaper';

const box = (id: string, more: Record<string, unknown> = {}) =>
  ({
    id,
    type: 'rectangle',
    x: 0,
    y: 0,
    width: 300,
    height: 200,
    angle: 0,
    opacity: 100,
    fillStyle: 'solid',
    backgroundColor: '#a5d8ff',
    ...more,
  }) as unknown as MavisElement;
const arrow = box('arrow', { type: 'arrow', fillStyle: 'none' });
const words = { x: 100, y: 80, width: 60, height: 20 };
const under = (...els: MavisElement[]) => labelPaper(papersOf(els), 'arrow', words);

describe('what a connector’s label is written on', () => {
  it('is the topmost box it is all in, under its connector', () => {
    const inner = box('inner', {
      x: 50,
      y: 50,
      width: 200,
      height: 80,
      backgroundColor: '#fff3bf',
    });
    expect(under(box('a'), inner, arrow)).toEqual({ color: '#fff3bf', torn: false });
    expect(under(inner, box('a'), arrow)).toEqual({ color: '#a5d8ff', torn: false });
    expect(under(box('a'), arrow, inner)).toEqual({ color: '#a5d8ff', torn: false });
  });

  it('is the page where nothing is, or only something apart from it', () => {
    expect(under(arrow)).toEqual({ color: null, torn: false });
    expect(under(box('a', { x: 160 }), arrow)).toEqual({ color: null, torn: false });
  });

  it('is torn over the edge of a box, but not across a bar', () => {
    expect(under(box('a', { x: 130 }), arrow)).toEqual({ color: null, torn: true });
    const edge = box('edge', { x: 130, backgroundColor: '#fff3bf' });
    expect(under(box('a'), edge, arrow)).toEqual({ color: '#a5d8ff', torn: true });
    const bar = box('bar', { x: 125, width: 10, backgroundColor: '#ffffff' });
    expect(under(box('a'), bar, arrow)).toEqual({ color: '#a5d8ff', torn: false });
  });

  it('only counts what is filled with one colour all over', () => {
    expect(isCovering(box('a'))).toBe(true);
    expect(isCovering(box('a', { type: 'frame' }))).toBe(true);
    for (const more of [
      { fillStyle: 'hachure' },
      { backgroundColor: 'transparent' },
      { opacity: 40 },
      { angle: 0.2 },
      { type: 'ellipse' },
      { stencil: 'titled-box' },
      { isDeleted: true },
    ]) {
      expect(isCovering(box('a', more))).toBe(false);
    }
  });
});
