import { describe, expect, it } from 'vitest';
import { diagramTitle } from '../text.js';

describe('a diagram’s title', () => {
  it('is the words it’s named after, never blank and never longer than is kept', () => {
    expect(diagramTitle('  Orders ')).toBe('Orders');
    for (const blank of ['', ' \u00a0', null, undefined]) {
      expect(diagramTitle(blank)).toBe('Untitled Diagram');
    }
    expect(diagramTitle('a'.repeat(400))).toHaveLength(255);
    // Not half of an emoji at the end
    expect(diagramTitle(`${'a'.repeat(254)}🚀`)).toBe('a'.repeat(254));
  });
});
