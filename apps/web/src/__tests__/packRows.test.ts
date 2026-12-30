import { describe, expect, it } from 'vitest';
import { computeLayout, type LayoutEdge, type LayoutNode } from '../layout/autoLayout';
import { packRows } from '@mavisdraw/export/pack-rows';

const BOX = { width: 160, height: 80 };

describe('packRows', () => {
  it('leaves a few alone, whichever way they run', () => {
    const three = [BOX, BOX, BOX];
    expect(packRows(three, { width: 160, height: 400 })).toBeNull();
    expect(packRows(three, { width: 640, height: 80 })).toBeNull();
    expect(packRows([BOX], { width: 160, height: 4000 })).toBeNull();
  });

  it('puts many in rows, in the order they come, about the shape of a screen', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ width: 160 + (i % 3) * 60, height: 80 }));
    const at = packRows(many, { width: 280, height: 40 * 140 })!;
    const right = Math.max(...at.map((p, i) => p.x + many[i].width));
    const bottom = Math.max(...at.map((p, i) => p.y + many[i].height));
    expect(right / bottom).toBeGreaterThan(1);
    expect(right / bottom).toBeLessThan(2.4);
    for (let i = 1; i < at.length; i++) {
      const sameRow = at[i].y === at[i - 1].y;
      if (sameRow) expect(at[i].x).toBe(at[i - 1].x + many[i - 1].width + 80);
      else expect(at[i]).toEqual({ x: 0, y: at[i - 1].y + 160 });
    }
  });

  it('never makes it worse: one wide group stays above the next', () => {
    const wide = { width: 4000, height: 80 };
    expect(packRows([wide, wide], { width: 4000, height: 220 })).toBeNull();
  });
});

describe('Groups with nothing between them', () => {
  /** `count` groups of three in a line, with a name on the first arrow of each. */
  const groups = (count: number) => {
    const nodes: LayoutNode[] = [];
    const edges: LayoutEdge[] = [];
    for (let i = 0; i < count; i++) {
      for (const n of 'abc') nodes.push({ id: `${n}${i}`, ...BOX });
      edges.push({ from: `a${i}`, to: `b${i}`, label: { width: 90, height: 30 } });
      edges.push({ from: `b${i}`, to: `c${i}` });
    }
    return { nodes, edges };
  };

  for (const direction of ['LR', 'TB'] as const) {
    it(`a hundred of them (${direction}) fit a screen’s shape, each kept whole`, async () => {
      const { nodes, edges } = groups(100);
      const at = await computeLayout(nodes, edges, direction);
      const width = Math.max(...nodes.map((n) => at.get(n.id)!.x + n.width));
      const height = Math.max(...nodes.map((n) => at.get(n.id)!.y + n.height));
      expect(width / height).toBeGreaterThan(1);
      expect(width / height).toBeLessThan(2.4);

      // As one group on its own is laid out
      const one = groups(1);
      const alone = await computeLayout(one.nodes, one.edges, direction);
      const [a, b] = [alone.get('a0')!, alone.get('b0')!];
      for (let i = 0; i < 100; i++) {
        const [p, q] = [at.get(`a${i}`)!, at.get(`b${i}`)!];
        expect(q.x - p.x).toBeCloseTo(b.x - a.x);
        expect(q.y - p.y).toBeCloseTo(b.y - a.y);
      }
      // Nothing on anything else
      const boxes = nodes.map((n) => ({ ...n, ...at.get(n.id)! }));
      const over = boxes.some((m, i) =>
        boxes
          .slice(i + 1)
          .some(
            (n) =>
              m.x < n.x + n.width &&
              n.x < m.x + m.width &&
              m.y < n.y + n.height &&
              n.y < m.y + m.height,
          ),
      );
      expect(over).toBe(false);
    });
  }

  it('two or three stay as they were: one above the other', async () => {
    const { nodes, edges } = groups(3);
    const at = await computeLayout(nodes, edges, 'LR');
    expect(new Set([0, 1, 2].map((i) => at.get(`a${i}`)!.x)).size).toBe(1);
    expect(at.get('a0')!.y).toBeLessThan(at.get('a1')!.y);
    expect(at.get('a1')!.y).toBeLessThan(at.get('a2')!.y);
  });
});
