import { describe, expect, it, vi } from 'vitest';

vi.mock('../db/client.js', () => ({ db: {} }));
const { opensInto } = await import('../services/versionService.js');

describe('the levels a version holds', () => {
  it('are those a shape on the diagram opens, not those of deleted ones', () => {
    expect(
      opensInto([
        { id: 'a', type: 'portal', targetDiagramId: 'payments' },
        { id: 'b', type: 'portal', targetDiagramId: 'gone', isDeleted: true },
        { id: 'c', type: 'rectangle', targetDiagramId: 'not-a-portal' },
        { id: 'd', type: 'portal', targetDiagramId: null },
      ]),
    ).toEqual(['payments']);
  });
});
