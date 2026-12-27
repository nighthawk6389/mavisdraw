import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diagram, MavisElement } from '@mavisdraw/types';

const api = vi.hoisted(() => ({
  apiRestoreSnapshot: vi.fn(),
  apiGetDiagram: vi.fn(),
  apiListSnapshots: vi.fn(async () => ({ snapshots: [] })),
  apiListDiagrams: vi.fn(async () => ({ diagrams: [] })),
}));
vi.mock('../services/api', async (original) => ({
  ...(await original<typeof import('../services/api')>()),
  ...api,
}));

const { useVersionStore } = await import('../stores/versionStore');
const { useElementsStore } = await import('../stores/elementsStore');
const { useDiagramStore } = await import('../stores/diagramStore');
const { useToastStore } = await import('../stores/toastStore');
const { useCollaborationStore } = await import('../stores/collaborationStore');
const { markDiagramLoaded, resetDiagramSync } = await import('../services/diagramSync');

const box = (id: string, diagramId: string, version = 1) =>
  ({
    id,
    diagramId,
    type: 'rectangle',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    version,
  }) as MavisElement;
const idsIn = (diagramId: string) =>
  Array.from(useElementsStore.getState().elements.values())
    .filter((e) => e.diagramId === diagramId)
    .map((e) => e.id);

beforeEach(() => {
  vi.clearAllMocks();
  resetDiagramSync(['root', 'pay', 'unopened']);
  markDiagramLoaded('root');
  markDiagramLoaded('pay');
  useCollaborationStore.setState({ connectionStatus: 'disconnected', syncedDiagramId: null });
  useDiagramStore.setState({
    activeDiagramId: 'root',
    diagrams: new Map([['root', { id: 'root', projectId: 'p' } as Diagram]]),
  });
  const now = [box('now', 'root'), box('pay-now', 'pay'), box('else', 'other')];
  useElementsStore.setState({ elements: new Map(now.map((e) => [e.id, e])) });
  useToastStore.setState({ toasts: [] });
});
afterEach(() => resetDiagramSync());

describe('restoring a version', () => {
  it('replaces the diagram and the nested ones this tab has loaded, and nothing else', async () => {
    api.apiRestoreSnapshot.mockResolvedValue({
      diagram: { elements: [box('then', 'root')] },
      restored: ['root', 'pay', 'unopened'],
    });
    api.apiGetDiagram.mockResolvedValue({ diagram: { elements: [box('pay-then', 'pay')] } });

    expect(await useVersionStore.getState().restoreSnapshot('v1')).toBe(true);
    expect(api.apiRestoreSnapshot).toHaveBeenCalledWith('root', 'v1', {});
    expect(idsIn('root')).toEqual(['then']);
    expect(idsIn('pay')).toEqual(['pay-then']);
    expect(idsIn('other')).toEqual(['else']);
    // (One that was never opened loads when it is)
    expect(api.apiGetDiagram.mock.calls).toEqual([['pay']]);
    expect(useToastStore.getState().toasts[0].message).toContain('2 nested diagrams');
  });

  it('says so when it fails, and changes nothing', async () => {
    api.apiRestoreSnapshot.mockRejectedValue(new Error('Access denied'));
    expect(await useVersionStore.getState().restoreSnapshot('v1', { nested: false })).toBe(false);
    expect(idsIn('root')).toEqual(['now']);
    expect(useToastStore.getState().toasts[0].message).toContain('Access denied');
  });
});
