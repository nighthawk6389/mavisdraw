import { describe, it, expect } from 'vitest';
import type { LinearElement, MavisElement } from '@mavisdraw/types';
import { computeElbowPoints, connectorLabelPoint } from '../components/canvas/HitTesting';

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
