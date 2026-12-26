import { describe, it, expect } from 'vitest';
import type { MavisDrawScene, MavisElement } from '@mavisdraw/types';
import { indexComponents } from '../components';
import { deserializeScene } from '../deserialize';
import { buildProjectModel } from '../model';
import { serializeScene } from '../serialize';

const el = (id: string, type: string, x: number, extra: Record<string, unknown> = {}) =>
  ({
    id,
    type,
    diagramId: 'd',
    x,
    y: 40,
    width: 100,
    height: 60,
    groupIds: [],
    boundElements: [],
    isDeleted: false,
    ...extra,
  }) as unknown as MavisElement;
const box = (id: string, name: string, x: number) => [
  el(id, 'rectangle', x, { boundElements: [{ id: `${id}-label`, type: 'text' }] }),
  el(`${id}-label`, 'text', x, { containerId: id, text: name }),
];
const scene = {
  rootDiagramId: 'd',
  diagrams: [{ id: 'd', title: 'Shop', parentDiagramId: null }],
  elements: [
    el('f', 'frame', 0, { y: 0, width: 300, height: 200, name: 'Payments\nteam' }),
    ...box('api', 'API', 20),
    ...box('db', 'Orders DB', 160),
    ...box('web', 'Web', 500),
  ],
} as unknown as MavisDrawScene;

describe('frames in the Markdown', () => {
  it('say what they are drawn round', () => {
    expect(serializeScene(scene)).toContain('- [frame] "Payments team" around "API", "Orders DB"');
  });

  it("aren't components, and don't come back as boxes", () => {
    expect(indexComponents(scene).map((c) => c.label)).toEqual(['API', 'Orders DB', 'Web']);
    expect(buildProjectModel(scene).components.map((c) => c.name)).not.toContain('Payments team');
    const back = deserializeScene(serializeScene(scene));
    expect(back.elements.filter((e) => e.type === 'rectangle')).toHaveLength(3);
  });
});
