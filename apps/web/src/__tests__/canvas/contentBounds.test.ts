import { describe, expect, it } from 'vitest';
import type { LinearElement, MavisElement } from '@mavisdraw/types';
import { computeElementsBounds } from '@mavisdraw/export/svg-markup';
import { connectorPath, contentBounds } from '../../components/canvas/HitTesting';
import { syncBoundElements } from '../../stores/elementBindings';

/** What's framed by "Zoom to fit", opening a level, thumbnails and exports. */

const box = (id: string, x: number, y: number) =>
  ({
    id,
    type: 'rectangle',
    diagramId: 'd',
    x,
    y,
    width: 100,
    height: 60,
    angle: 0,
    strokeWidth: 2,
    isDeleted: false,
    boundElements: [{ id: 'arrow', type: 'arrow' }],
  }) as unknown as MavisElement;

/** An auto-routed connector as a layout leaves it, with the corners it had then. */
const arrow = (over: Partial<LinearElement> = {}) =>
  ({
    id: 'arrow',
    type: 'arrow',
    diagramId: 'd',
    x: 104,
    y: 30,
    width: 700,
    height: 400,
    angle: 0,
    strokeWidth: 2,
    isDeleted: false,
    boundElements: [],
    points: [
      [0, 0],
      [350, 0],
      [350, 400],
      [692, 400],
    ],
    startBinding: { elementId: 'a', gap: 4 },
    endBinding: { elementId: 'b', gap: 4 },
    routingMode: 'elbow',
    startArrowhead: 'none',
    endArrowhead: 'arrow',
    elbowManualRoute: false,
    ...over,
  }) as unknown as LinearElement;

const mapOf = (...els: MavisElement[]) => new Map(els.map((el) => [el.id, el]));

describe('the part of the canvas a diagram takes', () => {
  it('forgets where a connector ran once its shape has moved', () => {
    // b was at 800,400; now it's beside a
    const next = mapOf(box('a', 0, 0), box('b', 200, 0), arrow());
    syncBoundElements(next, 'b');
    const moved = next.get('arrow') as LinearElement;
    expect(moved.points).toHaveLength(2);
    const all = [...next.values()];
    expect(contentBounds(all, next)).toEqual({ x: 0, y: 0, width: 300, height: 60 });
    expect(computeElementsBounds(all)).toEqual({ x: 0, y: 0, width: 300, height: 60 });
  });

  it('reads a map saved with outdated corners as it’s drawn', () => {
    const points = [
      [0, 0],
      [350, 0],
      [350, 400],
      [92, 0],
    ] as [number, number][];
    const saved = mapOf(box('a', 0, 0), box('b', 200, 0), arrow({ points }));
    const all = [...saved.values()];
    expect(contentBounds(all, saved)).toEqual({ x: 0, y: 0, width: 300, height: 60 });
    expect(computeElementsBounds(all)).toEqual({ x: 0, y: 0, width: 300, height: 60 });
  });

  it('counts the way a connector goes around a shape between its ends', () => {
    const elements = [
      box('a', 0, 0),
      { ...box('between', 160, -60), height: 200, boundElements: [] } as MavisElement,
      box('b', 320, 0),
      arrow({
        points: [
          [0, 0],
          [212, 0],
        ],
      }),
    ];
    for (const bounds of [
      contentBounds(elements, mapOf(...elements)),
      computeElementsBounds(elements)!,
    ]) {
      // Over or under it, clear of its sides
      expect(bounds.height).toBeGreaterThan(200);
      expect(bounds.width).toBe(420);
    }
  });

  it('keeps corners put in by hand', () => {
    const next = mapOf(box('a', 0, 0), box('b', 200, 0), arrow({ elbowManualRoute: true }));
    syncBoundElements(next, 'b');
    const { x, points } = next.get('arrow') as LinearElement;
    expect(points).toHaveLength(4);
    // The leg that was put at 454 is still there, out past b; the corners at its ends came along
    expect(points.slice(1, 3).map(([px]) => x + px)).toEqual([454, 454]);
    const { width, height } = contentBounds([...next.values()], next);
    expect([width, height]).toEqual([454, 60]);
  });
});

describe('the way a connector goes, for what lights up along it', () => {
  const free = (over: Partial<LinearElement>) =>
    arrow({ x: 10, y: 20, startBinding: null, endBinding: null, ...over });

  it('through its points when straight', () => {
    const line = free({ routingMode: 'straight', points: [[0, 0], [100, 50]] }); // prettier-ignore
    expect(connectorPath(line)).toBe('M10 20L110 70');
  });

  it('round the corners an elbow one is drawn with, not straight across', () => {
    const corners = connectorPath(
      free({ routingMode: 'elbow', points: [[0, 0], [100, 50]] }), // prettier-ignore
    )
      .slice(1)
      .split('L')
      .map((p) => p.split(' ').map(Number));
    expect(corners.length).toBeGreaterThan(2);
    for (let i = 1; i < corners.length; i++) {
      const [x, y] = corners[i];
      expect(x === corners[i - 1][0] || y === corners[i - 1][1]).toBe(true);
    }
  });

  it('along the curve of a curved one', () => {
    const curve = free({ routingMode: 'curved', points: [[0, 0], [100, 50]] }); // prettier-ignore
    expect(connectorPath(curve)).toMatch(/^M10 20C.* 110 70$/);
  });
});
