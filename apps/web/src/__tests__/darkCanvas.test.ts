import { describe, expect, it } from 'vitest';
import type { TextElement } from '@mavisdraw/types';
import { BACKGROUND_COLORS } from '../editor/styleChanges';
import { keepInDark, keptInDark, shownInDark } from '../editor/darkCanvas';

const channels = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

describe('a sticky note in the dark theme', () => {
  it('ink on it stays the ink it is', () => {
    expect(shownInDark(keptInDark('#1e1e1e', 'stroke'))).toBe('#1e1e1e');
  });

  it.each(BACKGROUND_COLORS.map((c) => [c.name, c.value]))('stays %s', (_name, color) => {
    if (color === 'transparent') return expect(keptInDark(color, 'fill')).toBe('transparent');
    const shown = channels(shownInDark(keptInDark(color, 'fill')));
    // A little dimmer than on white (a strong yellow also a little paler: the
    // filter goes no further)
    channels(color).forEach((v, i) => expect(Math.abs(shown[i] - v * 0.85)).toBeLessThan(28));
  });

  it('has dark words on light paper, whatever its colour', () => {
    const light = (hex: string) => {
      const [r, g, b] = channels(hex);
      return 0.213 * r + 0.715 * g + 0.072 * b;
    };
    const ink = light(shownInDark(keptInDark('#1e1e1e', 'stroke')));
    for (const { value } of BACKGROUND_COLORS.filter((c) => c.value !== 'transparent')) {
      expect(light(shownInDark(keptInDark(value, 'fill'))) - ink).toBeGreaterThan(120);
    }
  });

  it('keeps its words’ own colours too, and leaves what’s stored alone', () => {
    const text = {
      type: 'text',
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
      runs: [{ text: 'a', highlight: '#ffec99' }, { text: 'b' }],
    } as unknown as TextElement;
    const kept = keepInDark(text);
    expect(kept.runs).toEqual([
      { text: 'a', highlight: keptInDark('#ffec99', 'fill') },
      { text: 'b' },
    ]);
    expect(kept.backgroundColor).toBe('transparent');
    expect(text.runs![0].highlight).toBe('#ffec99');
  });
});
