import { describe, it, expect } from 'vitest';
import { sansWidth } from '../letterWidths';

describe('words with no font to measure them in', () => {
  it('are as wide as Arial and Helvetica have them', () => {
    // From the fonts' own tables: H 722, i 222, W 944, bold H 722, i 278
    expect(sansWidth('Hi', 1000, false)).toBe(944);
    expect(sansWidth('Hi', 20, true)).toBeCloseTo(20);
    expect(sansWidth('WWW', 10, false)).toBeCloseTo(28.32);
    expect(sansWidth('', 20, false)).toBe(0);
  });

  it('take other scripts at about what they are', () => {
    expect(sansWidth('é', 1000, false)).toBe(556);
    expect(sansWidth('e\u0301', 1000, false)).toBe(556);
    expect(sansWidth('注文', 1000, false)).toBe(2000);
    expect(sansWidth('주문', 1000, false)).toBe(2000);
    expect(sansWidth('заказ', 1000, false)).toBe(5 * 556);
  });
});
