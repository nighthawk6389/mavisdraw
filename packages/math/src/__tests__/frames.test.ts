import { describe, it, expect } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import {
  compareFrames,
  frameContents,
  frameOfEach,
  withFrameContents,
  withoutFrameContents,
} from '../frames';

const el = (
  id: string,
  type: string,
  [x, y, width, height]: [number, number, number, number],
  extra: Record<string, unknown> = {},
) =>
  ({
    id,
    type,
    diagramId: 'd',
    x,
    y,
    width,
    height,
    groupIds: [],
    isDeleted: false,
    isLocked: false,
    ...extra,
  }) as unknown as MavisElement;
const arrow = (id: string, from: string | null, to: string | null, points: [number, number][]) =>
  el(id, 'arrow', [0, 0, 0, 0], {
    points,
    startBinding: from && { elementId: from, gap: 5 },
    endBinding: to && { elementId: to, gap: 5 },
  });
const frame = el('f', 'frame', [0, 0, 400, 300], { name: 'Payments' });
const inside = (...els: MavisElement[]) => frameContents(frame, [frame, ...els]).map((e) => e.id);
const mapOf = (...els: MavisElement[]) => new Map(els.map((e) => [e.id, e]));

describe('what is in a frame', () => {
  it('is what has its middle inside, and is smaller', () => {
    expect(
      inside(
        el('in', 'rectangle', [50, 50, 100, 60]),
        el('across', 'rectangle', [340, 50, 100, 60]),
        el('mostly out', 'rectangle', [360, 50, 100, 60]),
        el('behind', 'rectangle', [-50, -50, 500, 400]),
        el('elsewhere', 'rectangle', [50, 50, 100, 60], { diagramId: 'other' }),
        el('gone', 'rectangle', [50, 50, 100, 60], { isDeleted: true }),
      ),
    ).toEqual(['in', 'across']);
  });

  it('leaves labels to their shapes', () => {
    expect(
      inside(
        el('box', 'rectangle', [50, 50, 100, 60]),
        el('label', 'text', [60, 60, 80, 20], { containerId: 'box' }),
        el('free', 'text', [60, 160, 80, 20], { containerId: null }),
      ),
    ).toEqual(['box', 'free']);
  });

  it('includes a connector only when both its ends are', () => {
    const a = el('a', 'rectangle', [50, 50, 100, 60]);
    const b = el('b', 'rectangle', [250, 50, 100, 60]);
    const out = el('out', 'rectangle', [600, 50, 100, 60]);
    expect(
      inside(
        a,
        b,
        out,
        arrow('ab', 'a', 'b', [[150, 80], [250, 80]]), // prettier-ignore
        arrow('leaves', 'b', 'out', [[350, 80], [600, 80]]), // prettier-ignore
        arrow('loose', 'a', null, [[150, 80], [200, 200]]), // prettier-ignore
        arrow('loose, out', 'a', null, [[150, 80], [200, 500]]), // prettier-ignore
      ),
    ).toEqual(['a', 'b', 'ab', 'loose']);
  });

  it('takes a group whole, by where the whole of it is', () => {
    const groupIds = ['g'];
    expect(
      inside(
        el('one', 'rectangle', [300, 50, 60, 60], { groupIds }),
        el('two', 'rectangle', [380, 50, 60, 60], { groupIds }),
      ),
    ).toEqual(['one', 'two']);
    expect(
      inside(
        el('one', 'rectangle', [340, 50, 60, 60], { groupIds }),
        el('two', 'rectangle', [560, 50, 60, 60], { groupIds }),
      ),
    ).toEqual([]);
  });

  it('includes a frame only when all of it is inside', () => {
    expect(
      inside(el('nested', 'frame', [20, 20, 200, 200]), el('beside', 'frame', [250, 20, 200, 200])),
    ).toEqual(['nested']);
  });
});

describe('frames in a selection', () => {
  const nested = el('n', 'frame', [20, 20, 200, 200]);
  const box = el('box', 'rectangle', [50, 50, 100, 60]);
  const other = el('other', 'rectangle', [600, 50, 100, 60]);
  const all = mapOf(frame, nested, box, other);

  it('bring what is in them, at any depth', () => {
    expect(withFrameContents(all, ['f']).sort()).toEqual(['box', 'f', 'n']);
    expect(withFrameContents(all, ['other'])).toEqual(['other']);
  });

  it('stay with what is in them when locked, if it is to move', () => {
    const locked = mapOf({ ...frame, isLocked: true }, nested, box);
    expect(withFrameContents(locked, ['f'], { moving: true })).toEqual(['f']);
    expect(withFrameContents(locked, ['f'])).toHaveLength(3);
  });

  it('stand for what is in them', () => {
    expect(withoutFrameContents([frame, nested, box, other]).map((e) => e.id)).toEqual([
      'f',
      'other',
    ]);
  });

  it('know the innermost frame of each thing', () => {
    expect(Object.fromEntries(frameOfEach([box, nested, frame, other]))).toEqual({
      box: 'n',
      n: 'f',
    });
  });

  it('are beneath everything, the larger beneath the smaller', () => {
    expect([box, nested, frame, other].sort(compareFrames).map((e) => e.id)).toEqual([
      'f',
      'n',
      'box',
      'other',
    ]);
  });
});
