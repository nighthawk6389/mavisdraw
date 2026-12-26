import { describe, expect, it } from 'vitest';
import { PERSON_COLORS, personColor } from '../utils/personColor';
import { keysOf } from '../components/command/ShortcutsDialog';

/** WCAG contrast of white text on a colour. */
function onWhiteText(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

describe('a person’s colour', () => {
  it('is always the same one, and readable under their name', () => {
    expect(personColor('user-1')).toBe(personColor('user-1'));
    for (const color of PERSON_COLORS) expect(onWhiteText(color), color).toBeGreaterThan(4.5);
  });
});

describe('a shortcut’s keys', () => {
  it('are taken one by one, as each system writes them', () => {
    expect(keysOf('Ctrl+Shift+Z')).toEqual(['Ctrl', 'Shift', 'Z']);
    expect(keysOf('⌘⇧Z')).toEqual(['⌘', '⇧', 'Z']);
    expect(keysOf('⌥Arrow')).toEqual(['⌥', 'Arrow']);
    expect(keysOf('?')).toEqual(['?']);
  });
});
