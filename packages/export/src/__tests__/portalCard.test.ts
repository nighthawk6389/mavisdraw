import { describe, expect, it } from 'vitest';
import { portalCard, portalLines } from '../portalCard';

const card = (width: number, height: number, portalStyle: 'card' | 'badge' | 'expanded' = 'card') =>
  ({ width, height, portalStyle }) as const;

describe('a nested system’s card', () => {
  it('lies on another sheet, inside its own box', () => {
    const { under, body } = portalCard(card(220, 140));
    const lowest = (d: string) =>
      Math.max(...[...d.matchAll(/[ML] [\d.]+ ([\d.]+)/g)].map((m) => Number(m[1])));
    expect(lowest(under!)).toBeLessThanOrEqual(140);
    expect(lowest(body)).toBeLessThan(lowest(under!));
  });

  it('has its icon, its name and the way in on one line, clear of each other', () => {
    for (const size of [card(220, 140), card(160, 40, 'badge'), card(320, 220, 'expanded')]) {
      const { tile, name, chevron } = portalCard(size);
      expect(name.x).toBeGreaterThan(tile!.x + tile!.size);
      const [, from] = /^M ([\d.]+)/.exec(chevron)!;
      expect(name.x + name.width).toBeLessThanOrEqual(Number(from));
      expect(name.y).toBeCloseTo(tile!.y + tile!.size / 2, 0);
    }
  });

  it('lists what’s inside below its name, as much as fits', () => {
    const { list, name } = portalCard(card(220, 140));
    expect(list!.y).toBeGreaterThan(name.y);
    expect(list!.y + list!.fits * list!.line).toBeLessThanOrEqual(140);
    // A line fewer when its first says which repository it's drawn from
    const said = portalCard(card(220, 140), true);
    expect(said.repository).toBeGreaterThan(name.y);
    expect(said.list!.y).toBe(list!.y + list!.line);
    // A badge is its name alone, as is a card with no room for more
    expect(portalCard(card(160, 40, 'badge')).list).toBeNull();
    expect(portalCard(card(160, 40)).list).toBeNull();
  });

  it('says how many more there are, on a line of its own', () => {
    expect(portalLines(['a', 'b'], 2).map((l) => l.text)).toEqual(['a', 'b']);
    expect(portalLines(['a', 'b', 'c', 'd'], 3)).toEqual([
      { text: 'a', more: false },
      { text: 'b', more: false },
      { text: '+2 more', more: true },
    ]);
    expect(portalLines(['a', 'b'], 1)).toEqual([{ text: '+2 more', more: true }]);
  });
});
