import { describe, expect, it } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import { applyValues, sameElementContent } from '../stores/history';

const el = (fields: object) => ({ id: 'a', version: 1, ...fields }) as unknown as MavisElement;

describe('sameElementContent', () => {
  it('ignores the order of fields and bookkeeping, not a change', () => {
    const mine = el({
      bind: { elementId: 'b', gap: 4 },
      points: [
        [0, 0],
        [1, 2],
      ],
    });
    expect(
      sameElementContent(
        mine,
        el({
          version: 9,
          points: [
            [0, 0],
            [1, 2],
          ],
          bind: { gap: 4, elementId: 'b' },
        }),
      ),
    ).toBe(true);
    expect(
      sameElementContent(
        mine,
        el({
          bind: { elementId: 'b', gap: 5 },
          points: [
            [0, 0],
            [1, 2],
          ],
        }),
      ),
    ).toBe(false);
    expect(
      sameElementContent(mine, el({ bind: { elementId: 'b', gap: 4 }, points: [[0, 0]] })),
    ).toBe(false);
    expect(
      sameElementContent(
        mine,
        el({
          bind: { elementId: 'b', gap: 4 },
          points: [
            [1, 2],
            [0, 0],
          ],
        }),
      ),
    ).toBe(false);
  });

  it('takes an undefined field for an absent one, and null for neither', () => {
    expect(sameElementContent(el({ bind: { a: 1, b: undefined } }), el({ bind: { a: 1 } }))).toBe(
      true,
    );
    expect(sameElementContent(el({ bind: { a: 1 } }), el({ bind: { a: 1, b: undefined } }))).toBe(
      true,
    );
    expect(sameElementContent(el({ bind: { a: 1, b: null } }), el({ bind: { a: 1 } }))).toBe(false);
    expect(sameElementContent(el({ bind: [] }), el({ bind: {} }))).toBe(false);
  });
});

describe('undo after a save', () => {
  it("doesn't take the server's order of fields for a teammate's change", () => {
    const before = el({ bind: null });
    const after = el({ version: 2, bind: { elementId: 'b', gap: 4 } });
    const saved = el({ version: 2, bind: { gap: 4, elementId: 'b' } });
    const next = new Map([['a', saved]]);
    applyValues(next, new Map([['a', before]]), new Map([['a', after]]));
    expect(next.get('a')).toMatchObject({ bind: null });
  });
});
