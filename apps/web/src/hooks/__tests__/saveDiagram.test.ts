import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diagram, MavisElement } from '@mavisdraw/types';

/** What a save of one diagram sends: its own fields only when they changed here. */
vi.mock('../../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/api')>()),
  apiUpdateDiagram: vi.fn(async () => ({ diagram: {} })),
}));

const { apiUpdateDiagram } = await import('../../services/api');
const { saveDiagram } = await import('../useAutoSave');
const { hasUnsavedMeta, recordSaved, recordSavedMeta, resetSaveTracking } =
  await import('../../services/saveTracker');

const update = vi.mocked(apiUpdateDiagram);
const level = {
  id: 'd1',
  projectId: 'p1',
  title: 'Orders',
  gridEnabled: true,
  gridSize: 20,
  layers: [],
  updatedAt: 1,
} as unknown as Diagram;
const box = { id: 'a', type: 'rectangle', diagramId: 'd1', version: 1 } as MavisElement;

beforeEach(() => {
  resetSaveTracking();
  update.mockClear();
});

describe('saveDiagram', () => {
  it('a shape drawn doesn’t send the title along: a teammate may have changed it', async () => {
    recordSaved('d1', [], level.updatedAt);
    await saveDiagram(level, [box]);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][1]).toMatchObject({ elements: [box] });
    expect(update.mock.calls[0][1]).not.toHaveProperty('title');
  });

  it('a level renamed from the list, never opened, sends its name and no contents', async () => {
    recordSavedMeta(level);
    const renamed = { ...level, title: 'Checkout', updatedAt: 2 };
    await saveDiagram(renamed, []);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][1]).toMatchObject({ title: 'Checkout' });
    // (Empty contents would delete what's on it)
    expect(update.mock.calls[0][1]).not.toHaveProperty('elements');
    expect(update.mock.calls[0][1]).not.toHaveProperty('deletedIds');
    expect(hasUnsavedMeta(renamed)).toBe(false);
  });
});
