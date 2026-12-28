import { describe, it, expect } from 'vitest';
import { cursorOnScreen } from '../components/collaboration/CursorOverlay';
import {
  followedElsewhere,
  followedViewportKey,
  othersOnCanvasKey,
  pickedFrom,
  type CollaborationUser,
} from '../stores/collaborationStore';

describe('remote cursors', () => {
  const cursor = { x: 100, y: 50, prevX: 0, prevY: 0, timestamp: 1000 };

  it('go through this viewer’s zoom and scroll (they are sent in canvas coordinates)', () => {
    const at = cursorOnScreen(cursor, { zoom: 2, scrollX: -30, scrollY: 40 }, 5000);
    expect(at).toEqual({ x: 170, y: 140, moving: false });
  });

  it('glide to a new position for a moment, then rest', () => {
    const view = { zoom: 1, scrollX: 0, scrollY: 0 };
    const start = cursorOnScreen(cursor, view, 1000);
    expect(start).toMatchObject({ x: 0, y: 0, moving: true });
    const mid = cursorOnScreen(cursor, view, 1050);
    expect(mid.x).toBeGreaterThan(50);
    expect(mid.x).toBeLessThan(100);
    expect(mid.moving).toBe(true);
    expect(cursorOnScreen(cursor, view, 1100)).toEqual({ x: 100, y: 50, moving: false });
  });
});

describe('the cells a teammate has picked, as they arrive', () => {
  const from = { row: 'r1', column: 'c1' };

  it('are kept, with only what they need', () => {
    const picked = { tableId: 't', from, to: { row: 'r2', column: 'c1' }, whole: 'row' };
    expect(pickedFrom({ ...picked, name: 'x', from: { ...from, z: 1 } })).toEqual(picked);
    expect(pickedFrom({ ...picked, whole: 'diagonal' })?.whole).toBeNull();
  });

  it('are nothing when they’re not cells', () => {
    for (const value of [
      null,
      'cells',
      {},
      { tableId: 't' },
      { tableId: 't', from, to: null },
      { tableId: 4, from, to: from },
      { tableId: 't', from: { row: 'r1', column: {} }, to: from },
      { tableId: 'x'.repeat(65), from, to: from },
    ]) {
      expect(pickedFrom(value)).toBeNull();
    }
  });
});

describe('what the canvas re-renders for', () => {
  const user = (over: Partial<CollaborationUser> = {}): CollaborationUser => ({
    id: 'u1',
    name: 'Ana',
    color: '#e03131',
    cursor: { x: 1, y: 2 },
    selectedElementIds: [],
    viewport: { zoom: 1, scrollX: 0, scrollY: 0 },
    diagramId: 'd1',
    ...over,
  });

  it('not someone’s pointer or view moving; their selection or level changing', () => {
    const before = othersOnCanvasKey([user()]);
    expect(
      othersOnCanvasKey([
        user({ cursor: { x: 500, y: 9 }, viewport: { zoom: 2, scrollX: 4, scrollY: 1 } }),
      ]),
    ).toBe(before);
    expect(othersOnCanvasKey([user({ selectedElementIds: ['box'] })])).not.toBe(before);
    expect(othersOnCanvasKey([user({ diagramId: 'd2' })])).not.toBe(before);
    const cell = { row: 'r1', column: 'c1' };
    const pickedCells = { tableId: 't', from: cell, to: cell, whole: null };
    expect(othersOnCanvasKey([user({ pickedCells })])).not.toBe(before);
    // Their pointer leaving the board (their selection then carries their name)
    expect(othersOnCanvasKey([user({ cursor: null })])).not.toBe(before);
  });

  it('following someone: only their view, not their pointer', () => {
    const before = followedViewportKey([user()], 'u1');
    expect(followedViewportKey([user({ cursor: { x: 9, y: 9 } })], 'u1')).toBe(before);
    expect(
      followedViewportKey([user({ viewport: { zoom: 2, scrollX: 0, scrollY: 0 } })], 'u1'),
    ).not.toBe(before);
    expect(followedViewportKey([user()], null)).toBe('');
  });
});

describe('where the person being followed has gone', () => {
  const user = (id: string, diagramId: string | null) =>
    ({
      id,
      name: id,
      color: '#000',
      cursor: null,
      selectedElementIds: [],
      viewport: null,
      diagramId,
    }) as CollaborationUser;

  it('nowhere while they’re on this level, or nobody is followed', () => {
    const users = [user('olivia', 'top'), user('eddie', 'top')];
    expect(followedElsewhere(users, 'olivia', 'top')).toBeNull();
    expect(followedElsewhere(users, null, 'top')).toBeNull();
  });

  it('the level they said they were going to', () => {
    const users = [user('olivia', 'platform'), user('eddie', 'top')];
    expect(followedElsewhere(users, 'olivia', 'top')).toBe('platform');
    // Not someone we aren't following
    expect(followedElsewhere(users, 'eddie', 'top')).toBeNull();
    // Gone without saying where (left the room): nothing to go by
    expect(followedElsewhere([user('eddie', 'top')], 'olivia', 'top')).toBeNull();
  });
});
