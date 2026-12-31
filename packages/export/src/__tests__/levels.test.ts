import { describe, expect, it } from 'vitest';
import type { MavisElement, TextElement } from '@mavisdraw/types';
import { levelsBelow, stackLevels } from '../levels';
import { largestScale } from '../png';
import { computeElementsBounds } from '../utils/bounds';

const el = (id: string, diagramId: string, over: object = {}) =>
  ({
    id,
    diagramId,
    type: 'rectangle',
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    isDeleted: false,
    ...over,
  }) as unknown as MavisElement;
const portal = (id: string, diagramId: string, targetDiagramId: string, over: object = {}) =>
  el(id, diagramId, { type: 'portal', targetDiagramId, ...over });

describe('levels of a map', () => {
  it('each system followed by what’s in it, in reading order, each once', () => {
    const elements = [
      portal('p-b', 'root', 'b', { y: 200 }),
      portal('p-a', 'root', 'a', { y: 0 }),
      portal('p-deep', 'a', 'deep'),
      // Back up, and to one already there
      portal('p-up', 'deep', 'root'),
      portal('p-again', 'b', 'deep'),
      el('elsewhere', 'other'),
    ];
    expect(levelsBelow('root', elements)).toEqual(['root', 'a', 'deep', 'b']);
    expect(levelsBelow('a', elements).slice(0, 2)).toEqual(['a', 'deep']);
  });

  it('nothing deleted or empty, but always the one asked for', () => {
    const elements = [
      portal('gone', 'root', 'a', { isDeleted: true }),
      portal('empty', 'root', 'nothing'),
      el('x', 'a'),
    ];
    expect(levelsBelow('root', elements)).toEqual(['root']);
    expect(levelsBelow('blank', [])).toEqual(['blank']);
  });
});

describe('several levels in one picture', () => {
  const elements = [
    el('one', 'root', { x: 500, y: 300 }),
    el('line', 'a', {
      type: 'arrow',
      x: 10,
      y: 10,
      points: [
        [0, 0],
        [-60, 40],
      ],
    }),
    el('two', 'a', { x: 0, y: 0 }),
    el('gone', 'a', { isDeleted: true, y: 9000 }),
  ];
  const names: Record<string, string> = { root: 'Shop', a: 'Checkout\nBackend' };

  it('one under another, none covering another, each under its name', () => {
    const out = stackLevels(['root', 'a'], elements, (id) => names[id]);
    const titles = out.filter((e) => e.type === 'text') as TextElement[];
    expect(titles.map((t) => t.text)).toEqual(['Shop', 'Checkout Backend']);
    const box = (id: string) =>
      computeElementsBounds(out.filter((e) => e.diagramId === id && e.type !== 'text'))!;
    const [root, a] = [box('root'), box('a')];
    expect(titles[0].y + titles[0].height).toBeLessThan(root.y);
    expect(root.y + root.height).toBeLessThan(titles[1].y);
    expect(titles[1].y + titles[1].height).toBeLessThan(a.y);
    expect([root.x, a.x]).toEqual([0, 0]);
    expect(out.map((e) => e.id)).not.toContain('gone');
    // Within a level nothing moved against anything else
    const at = (id: string) => out.find((e) => e.id === id)!;
    expect([at('line').x - at('two').x, at('line').y - at('two').y]).toEqual([10, 10]);
    // …and the map itself wasn't touched
    expect(elements[0]).toMatchObject({ x: 500, y: 300 });
  });

  it('many are laid out like a page: the first on top, the rest in rows', () => {
    const ids = Array.from({ length: 41 }, (_, i) => (i === 0 ? 'top' : `l${i}`));
    const shapes = ids.map((id, i) =>
      el(`${id}-box`, id, {
        x: i * 7,
        y: -i,
        width: i === 0 ? 1200 : 400 + (i % 3) * 60,
        height: 300,
      }),
    );
    const out = stackLevels(ids, shapes, (id) => id);
    const whole = computeElementsBounds(out)!;
    expect(whole.width / whole.height).toBeGreaterThan(0.9);
    expect(whole.width / whole.height).toBeLessThan(2);
    const boxes = ids.map((id) => computeElementsBounds(out.filter((e) => e.diagramId === id))!);
    // None over another, and each after the one before: beside it, or in the next row
    boxes.forEach((a, i) => {
      for (const b of boxes.slice(i + 1)) {
        expect(b.y >= a.y + a.height || b.x >= a.x + a.width || a.x >= b.x + b.width).toBe(true);
      }
      const next = boxes[i + 1];
      if (next) expect(next.y > a.y || (next.y === a.y && next.x > a.x)).toBe(true);
    });
    expect(boxes[1].y).toBeGreaterThan(boxes[0].y + boxes[0].height);
    expect(boxes[1].y).toBe(boxes[2].y);
  });

  it('one level alone is just itself', () => {
    expect(stackLevels(['root'], elements, () => 'x')).toEqual([elements[0]]);
    expect(stackLevels(['root', 'blank'], elements, () => 'x')).toEqual([elements[0]]);
    expect(stackLevels(['blank'], elements, () => 'x')).toEqual([]);
  });
});

describe('a picture too big for a canvas', () => {
  it('is drawn as large as browsers can', () => {
    expect(largestScale({ width: 1000, height: 800 }, 20)).toBeGreaterThan(3);
    const tall = { width: 2000, height: 40_000 };
    const scale = largestScale(tall, 20);
    expect(Math.ceil(40_040 * scale)).toBeLessThanOrEqual(16_384);
    expect(scale).toBeGreaterThan(0.35);
  });
});
