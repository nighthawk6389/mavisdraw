import { describe, expect, it } from 'vitest';
import type { LinearElement, MavisElement } from '@mavisdraw/types';
import { endTargetAt, settledConnector } from '../../components/canvas/connectorEnds';
import { getLinearEndpoints } from '../../components/canvas/HitTesting';
import { outlineSpot } from '../../stores/shapeOutline';

const shape = (id: string, type: string, x: number, y: number, w: number, h: number) =>
  ({
    id,
    type,
    x,
    y,
    width: w,
    height: h,
    angle: 0,
    isDeleted: false,
    boundElements: [],
  }) as unknown as MavisElement;

const line = (from: [number, number], to: [number, number]) =>
  ({
    ...shape('l', 'arrow', from[0], from[1], 0, 0),
    points: [
      [0, 0],
      [to[0] - from[0], to[1] - from[1]],
    ],
    routingMode: 'straight',
    startBinding: null,
    endBinding: null,
  }) as unknown as LinearElement;

const none = new Set<string>();

describe('what a connector’s end attaches to', () => {
  const box = shape('a', 'rectangle', 100, 100, 200, 100);
  const at = (x: number, y: number, zoom = 1) => endTargetAt({ x, y }, [box], none, zoom);

  it('the spot on the outline nearest the pointer, from either side of it', () => {
    expect(at(150, 85)).toMatchObject({ element: { id: 'a' }, anchor: [0.25, 0] });
    expect(at(150, 108)).toMatchObject({ anchor: [0.25, 0] });
    expect(at(150, 85)!.side).toBeUndefined();
  });

  it('the exact middle of a side when close to it', () => {
    expect(at(192, 92)).toMatchObject({ anchor: [0.5, 0], side: 'top' });
    expect(at(310, 145)).toMatchObject({ anchor: [1, 0.5], side: 'right' });
  });

  it('the shape as a whole when well inside; nothing when far away', () => {
    expect(at(200, 150)).toEqual({ element: box, gap: 0 });
    expect(at(400, 150)).toBeNull();
  });

  it('reaches as far on screen at any zoom', () => {
    expect(at(150, 70, 1)).not.toBeNull();
    expect(at(150, 70, 2)).toBeNull();
    expect(at(150, 30, 0.5)).not.toBeNull();
  });

  it('leaves a small shape a middle to drop on', () => {
    const small = shape('s', 'rectangle', 0, 0, 30, 30);
    expect(endTargetAt({ x: 15, y: 15 }, [small], none, 1)).toEqual({ element: small, gap: 0 });
  });
});

describe('a connector as it will be once let go', () => {
  const a = shape('a', 'rectangle', 0, 0, 100, 100);
  const b = shape('b', 'rectangle', 300, 0, 100, 100);

  it('runs from outline to outline, not from middle to middle', () => {
    const kept = settledConnector(
      line([50, 50], [350, 50]),
      { element: a, gap: 0 },
      { element: b, gap: 0 },
      [a, b],
    );
    const { start, end } = getLinearEndpoints(kept);
    expect([start.x, start.y]).toEqual([100, 50]);
    expect(end.x).toBeCloseTo(300);
    expect(end.y).toBeCloseTo(50);
  });

  it('keeps a dot on the far side, though the line crosses the shape to get there', () => {
    const kept = settledConnector(
      line([50, 50], [400, 50]),
      { element: a, gap: 0 },
      { element: b, gap: 0, anchor: [1, 0.5], side: 'right' },
      [a, b],
    );
    expect(kept.endBinding).toMatchObject({ elementId: 'b', anchor: [1, 0.5], fixed: true });
    expect(getLinearEndpoints(kept).end.x).toBeCloseTo(400);
  });

  it('an end with nothing near stays at the pointer', () => {
    const kept = settledConnector(line([50, 50], [200, 300]), { element: a, gap: 0 }, null, [a]);
    expect(kept.endBinding).toBeNull();
    expect(getLinearEndpoints(kept).end).toEqual({ x: 200, y: 300 });
  });
});

describe('the nearest spot on a drawn outline', () => {
  it('is on the slope of a triangle, not on the box around it', () => {
    const spot = outlineSpot(shape('t', 'triangle', 0, 0, 100, 100), { x: 10, y: 40 })!;
    // The left side runs from (50, 0) to (0, 100)
    expect(spot.point.y).toBeCloseTo(100 - 2 * spot.point.x);
    expect(spot.inside).toBe(false);
  });

  it('is on the curve of an ellipse', () => {
    const spot = outlineSpot(shape('e', 'ellipse', 0, 0, 200, 100), { x: 190, y: 5 })!;
    const { x, y } = spot.point;
    expect(((x - 100) / 100) ** 2 + ((y - 50) / 50) ** 2).toBeCloseTo(1, 1);
  });

  it('follows a turned shape', () => {
    const turned = { ...shape('r', 'rectangle', 0, 0, 200, 100), angle: Math.PI / 2 };
    // On screen it stands from (50, -50) to (150, 150)
    const spot = outlineSpot(turned, { x: 160, y: 20 })!;
    expect(spot.point.x).toBeCloseTo(150);
    expect(spot.point.y).toBeCloseTo(20);
  });
});

describe('a connector’s end at a frame', () => {
  const frame = (id: string, x: number, y: number, w: number, h: number) =>
    ({ ...shape(id, 'frame', x, y, w, h), name: 'Payments', fillStyle: 'none' }) as MavisElement;
  const outer = frame('f', 0, 0, 800, 600);
  const box = shape('a', 'rectangle', 100, 200, 160, 80);
  const at = (x: number, y: number, elements = [outer, box], zoom = 1) =>
    endTargetAt({ x, y }, elements, none, zoom);

  it('joins it near its edge or on its name, not in its open middle', () => {
    expect(at(790, 200)).toMatchObject({ element: { id: 'f' }, anchor: [1, 200 / 600] });
    expect(at(814, 200)).toMatchObject({ element: { id: 'f' } });
    expect(at(-6, 300)).toMatchObject({ anchor: [0, 0.5], side: 'left' });
    expect(at(20, -14)).toMatchObject({ element: { id: 'f' } });
    expect(at(500, 400)).toBeNull();
    expect(at(830, 200)).toBeNull();
  });

  it('goes to a shape rather than the frame it’s near', () => {
    const near = shape('b', 'rectangle', 640, 200, 150, 80);
    expect(at(792, 230, [outer, near])).toMatchObject({ element: { id: 'b' } });
  });

  it('is at the inner one where two meet', () => {
    const inner = frame('g', 500, 300, 292, 200);
    expect(at(795, 340, [outer, inner])).toMatchObject({ element: { id: 'g' } });
  });
});
