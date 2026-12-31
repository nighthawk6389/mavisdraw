import { describe, it, expect, beforeEach } from 'vitest';
import type { Diagram, MavisElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { preloadNestedLevels } from '../editor/preloadLevels';

const diagram = (id: string): Diagram => ({
  id,
  projectId: 'p1',
  parentDiagramId: id === 'root' ? null : 'root',
  parentPortalId: null,
  title: id,
  viewBackgroundColor: '#fff',
  gridEnabled: true,
  gridSize: 20,
  renderMode: 'clean',
  layers: [],
  createdBy: 'u1',
  createdAt: 1,
  updatedAt: 1,
});

const portal = (id: string, diagramId: string, target: string, isDeleted = false) =>
  ({
    ...useElementsStore.getState().createElement('portal', diagramId, 0, 0, 220, 130),
    id,
    targetDiagramId: target,
    isDeleted,
  }) as MavisElement;

beforeEach(() => {
  const ids = ['root', 'a', 'b', 'c', 'deep', ...Array.from({ length: 120 }, (_, i) => `n${i}`)];
  useDiagramStore.setState({ diagrams: new Map(ids.map((id) => [id, diagram(id)])) });
  useElementsStore.setState({ elements: new Map() });
});

const put = (...els: MavisElement[]) =>
  useElementsStore.setState({ elements: new Map(els.map((e) => [e.id, e])) });

describe('loading the levels behind a diagram’s nested systems', () => {
  it('loads each one once, only one level down, and only levels the project has', async () => {
    put(
      portal('p1', 'root', 'a'),
      portal('p2', 'root', 'b'),
      portal('p2b', 'root', 'b'),
      portal('gone', 'root', 'c', true),
      portal('elsewhere', 'a', 'deep'),
      portal('unknown', 'root', 'not-in-project'),
    );
    const loaded: string[] = [];
    await preloadNestedLevels('root', async (id) => {
      loaded.push(id);
    });
    expect(loaded.sort()).toEqual(['a', 'b']);
  });

  it('a few at a time, at most 100, and one failing doesn’t stop the rest', async () => {
    put(...Array.from({ length: 120 }, (_, i) => portal(`p${i}`, 'root', `n${i}`)));
    let running = 0;
    let most = 0;
    const loaded: string[] = [];
    await preloadNestedLevels('root', async (id) => {
      running++;
      most = Math.max(most, running);
      await new Promise((r) => setTimeout(r, 1));
      running--;
      if (id === 'n3') throw new Error('offline');
      loaded.push(id);
    });
    expect(most).toBeLessThanOrEqual(4);
    expect(loaded).toHaveLength(99);
  });
});
