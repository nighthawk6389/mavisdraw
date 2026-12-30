import { describe, it, expect } from 'vitest';
import type { LinearElement, MavisElement } from '@mavisdraw/types';
import { computeElbowPoints, connectorLabelPoint } from '../components/canvas/HitTesting';
import { labelSpots } from '../layout/labelSpots';
import { wrappedTextSize } from '../utils/textLayout';

const shape = (id: string, x: number, y: number, connectors: string[] = []) =>
  ({
    id,
    type: 'rectangle',
    diagramId: 'd',
    x,
    y,
    width: 100,
    height: 60,
    angle: 0,
    isDeleted: false,
    boundElements: connectors.map((c) => ({ id: c, type: 'arrow' })),
  }) as unknown as MavisElement;

const elbow = (id: string, from: MavisElement, to: MavisElement) =>
  ({
    id,
    type: 'arrow',
    diagramId: 'd',
    x: from.x + 100,
    y: from.y + 30,
    points: [
      [0, 0],
      [to.x - from.x - 100, to.y + 30 - (from.y + 30)],
    ],
    routingMode: 'elbow',
    startBinding: { elementId: from.id, gap: 0 },
    endBinding: { elementId: to.id, gap: 0 },
    isDeleted: false,
    boundElements: [],
  }) as unknown as LinearElement;

describe('a connector’s label', () => {
  // A hub with three connectors fanning out to targets stacked on the right
  const hub = shape('hub', 0, 300, ['c1', 'c2', 'c3']);
  const targets = [0, 1, 2].map((i) => shape(`t${i}`, 400, i * 300, [`c${i + 1}`]));
  const connectors = targets.map((t, i) => elbow(`c${i + 1}`, hub, t));
  const map = new Map([hub, ...targets, ...connectors].map((e) => [e.id, e]));

  it('in a fan-out, sits on the leg that’s only its own (into its target)', () => {
    const top = connectors[0];
    const at = connectorLabelPoint(top, map);
    // On the level of its target, between the trunk and the target
    expect(at.y).toBeCloseTo(30);
    const route = computeElbowPoints(top, map).map(([x, y]) => [top.x + x, top.y + y]);
    const trunkX = route[route.length - 2][0];
    expect(at.x).toBeGreaterThan(trunkX);
    expect(at.x).toBeLessThan(400);
  });

  it('once slid along, sits where it was put', () => {
    const slid = { ...connectors[0], labelPosition: 0.1 } as LinearElement;
    expect(connectorLabelPoint(slid, map)).not.toEqual(connectorLabelPoint(connectors[0], map));
  });
});

describe('where laid-out connectors’ labels go', () => {
  const label = (id: string, text: string) =>
    ({
      id,
      type: 'text',
      text,
      fontSize: 16,
      fontFamily: 'sans-serif',
      lineHeight: 1.25,
      diagramId: 'd',
      // (Whatever it was before it was wrapped)
      width: 700,
      height: 20,
      containerId: id.slice(1),
    }) as unknown as MavisElement;
  /** As large as its words are drawn. */
  const sizeOf = (text: string) => wrappedTextSize(text, 200, 16, 'sans-serif', 1.25);

  it('off another connector’s line, wherever along its own there’s room', () => {
    const [a, b] = [shape('a', 0, 0, ['ab']), shape('b', 700, 400, ['ab'])];
    const [c, d] = [shape('c', 0, 200, ['cd']), shape('d', 700, 200, ['cd'])];
    const ab = { ...elbow('ab', a, b), boundElements: [{ id: 'lab', type: 'text' as const }] };
    const cd = elbow('cd', c, d);
    const all = [a, b, c, d, ab, cd, label('lab', 'reads all of it')] as MavisElement[];
    const map = new Map(all.map((e) => [e.id, e]));
    // Halfway along it's where the other goes across it
    const plain = connectorLabelPoint(ab, map);
    expect(plain.y).toBeCloseTo(230);
    const at = labelSpots([ab, cd], map).get('ab');
    expect(at).toBeDefined();
    const moved = connectorLabelPoint({ ...ab, ...at }, map);
    expect(Math.abs(moved.y - 230)).toBeGreaterThan(10);
    // …and is on the line, clear of the shapes at its ends
    const { width } = sizeOf('reads all of it');
    expect(moved.x - width / 2).toBeGreaterThan(100);
    expect(moved.x + width / 2).toBeLessThan(700);
  });

  it('beside its line, when it has no room on it that isn’t on another’s too', () => {
    // There and back, down the page: each line is behind the other's words
    const words = ['its owner was reported gone', 'its owner was reported alive'];
    const [a, b] = [shape('a', 0, 0, ['go', 'back']), shape('b', 0, 220, ['go', 'back'])];
    const line = (id: string, x: number, from: MavisElement, to: MavisElement) =>
      ({
        ...elbow(id, from, to),
        x: 100 * x,
        y: from === a ? 60 : 220,
        points: [
          [0, 0],
          [0, from === a ? 160 : -160],
        ],
        startBinding: { elementId: from.id, gap: 0, anchor: [x, from === a ? 1 : 0] },
        endBinding: { elementId: to.id, gap: 0, anchor: [x, from === a ? 0 : 1] },
        boundElements: [{ id: `l${id}`, type: 'text' as const }],
      }) as unknown as LinearElement;
    const [go, back] = [line('go', 0.35, a, b), line('back', 0.65, b, a)];
    const all = [a, b, go, back, label('lgo', words[0]), label('lback', words[1])];
    const map = new Map(all.map((e) => [e.id, e]));
    const spots = labelSpots([go, back], map);
    const boxes = [go, back].map((connector, i) => {
      const at = connectorLabelPoint({ ...connector, ...spots.get(connector.id) }, map);
      const { width, height } = sizeOf(words[i]);
      return { left: at.x - width / 2, right: at.x + width / 2, top: at.y - height / 2, height };
    });
    // One to the left of both lines and the other to the right, near them
    expect(boxes[0].right).toBeLessThan(35);
    expect(boxes[0].right).toBeGreaterThan(25);
    expect(boxes[1].left).toBeGreaterThan(65);
    expect(boxes[1].left).toBeLessThan(75);
    for (const { top, height } of boxes) {
      expect(top).toBeGreaterThan(60);
      expect(top + height).toBeLessThan(220);
    }
  });
});
