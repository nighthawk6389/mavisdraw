import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diagram, PortalElement } from '@mavisdraw/types';

/**
 * A level and the card that opens it are named, made and deleted together,
 * from the canvas, the list of levels or the path. The API is mocked.
 */
vi.mock('../../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/api')>()),
  apiCreateDiagram: vi.fn(async () => ({ diagram: {} })),
  apiGetDiagram: vi.fn(async () => ({ diagram: { elements: [] } })),
  apiDeleteDiagram: vi.fn(async () => undefined),
}));

const { apiDeleteDiagram } = await import('../../services/api');
const { cardsInto, deleteLevel, giveLevel, renameLevel } = await import('../levels');
const { renameEverywhere } = await import('../../services/modelSync');
const { findDirtyDiagrams, resetSaveTracking } = await import('../../services/saveTracker');
const { markDiagramLoaded, resetDiagramSync } = await import('../../services/diagramSync');
const { useDiagramStore } = await import('../../stores/diagramStore');
const { useElementsStore } = await import('../../stores/elementsStore');
const { useToastStore } = await import('../../stores/toastStore');

const diagrams = () => useDiagramStore.getState();
const elements = () => useElementsStore.getState();
const root = { id: 'root', projectId: 'p1', parentDiagramId: null, title: 'Shop' } as Diagram;

/** Draw a nested system on a diagram, as the canvas does. */
function draw(on = 'root'): { card: () => PortalElement; levelId: string } {
  const el = elements().createElement('portal', on, 0, 0, 200, 140) as PortalElement;
  elements().addElement(el);
  giveLevel(el);
  const card = () => elements().elements.get(el.id) as PortalElement;
  return { card, levelId: card().targetDiagramId };
}
const titleOf = (id: string) => diagrams().diagrams.get(id)?.title;

beforeEach(() => {
  resetDiagramSync(['root']);
  resetSaveTracking();
  useDiagramStore.setState({
    diagrams: new Map([['root', root]]),
    activeDiagramId: 'root',
    diagramPath: ['root'],
  });
  elements().setElements([]);
  markDiagramLoaded('root');
  useToastStore.setState({ toasts: [] });
  vi.mocked(apiDeleteDiagram).mockClear();
});

describe('naming a level', () => {
  it('a name typed on the card right after drawing it is its level’s too, and gets saved', () => {
    const { card, levelId } = draw();
    // (The project's model hasn't heard of the card yet)
    elements().updateElement(card().id, { label: 'Control plane' } as Partial<PortalElement>);
    renameEverywhere(card().id);
    expect(titleOf(levelId)).toBe('Control plane');
    const unsaved = findDirtyDiagrams(elements().elements, diagrams().diagrams);
    expect(unsaved.map((d) => d.diagram.title)).toContain('Control plane');
  });

  it('counts as unsaved however soon after the last change it is', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    try {
      const { levelId } = draw();
      const before = diagrams().diagrams.get(levelId)!.updatedAt;
      diagrams().updateDiagram(levelId, { title: 'Orders' });
      const once = diagrams().diagrams.get(levelId)!.updatedAt;
      diagrams().updateDiagram(levelId, { title: 'Payments' });
      expect(once).toBeGreaterThan(before);
      expect(diagrams().diagrams.get(levelId)!.updatedAt).toBeGreaterThan(once);
    } finally {
      vi.useRealTimers();
    }
  });

  it('naming the level names its card, and undo takes both back', async () => {
    const { card, levelId } = draw();
    await renameLevel(levelId, '  Payments ');
    expect(card().label).toBe('Payments');
    expect(titleOf(levelId)).toBe('Payments');
    elements().undo();
    expect(card().label).toBe('Nested diagram');
    expect(titleOf(levelId)).toBe('Nested diagram');
  });

  it('the top level, which no card opens, is named on its own', async () => {
    await renameLevel('root', 'Store');
    expect(titleOf('root')).toBe('Store');
    await renameLevel('root', '   ');
    expect(titleOf('root')).toBe('Store');
  });
});

describe('deleting a level', () => {
  it('deletes its card, with undo, and steps out of it first', async () => {
    const { card, levelId } = draw();
    await renameLevel(levelId, 'Payments');
    const inside = draw(levelId);
    diagrams().navigateToDiagram(inside.levelId);
    await deleteLevel(levelId);
    expect(diagrams().activeDiagramId).toBe('root');
    expect(card().isDeleted).toBe(true);
    expect(cardsInto(levelId)).toEqual([]);
    const [notice] = useToastStore.getState().toasts;
    expect(notice.message).toContain('Payments');
    notice.action!.run();
    expect(card().isDeleted).toBe(false);
    expect(apiDeleteDiagram).not.toHaveBeenCalled();
  });

  it('one that no card opens is deleted for good, only once asked', async () => {
    const loose = diagrams().createDiagram('root', null, 'Old notes');
    const ask = vi.fn(() => false);
    vi.stubGlobal('confirm', ask);
    await deleteLevel(loose.id);
    expect(apiDeleteDiagram).not.toHaveBeenCalled();
    ask.mockReturnValue(true);
    await deleteLevel(loose.id);
    expect(apiDeleteDiagram).toHaveBeenCalledWith(loose.id);
    expect(diagrams().diagrams.has(loose.id)).toBe(false);
    vi.unstubAllGlobals();
  });

  it('leaves the top level and locked cards alone', async () => {
    const { card, levelId } = draw();
    elements().updateElement(card().id, { isLocked: true });
    await deleteLevel(levelId);
    await deleteLevel('root');
    expect(card().isDeleted).toBe(false);
    expect(diagrams().diagrams.has('root')).toBe(true);
  });
});
