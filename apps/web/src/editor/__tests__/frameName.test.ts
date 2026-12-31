import { describe, expect, it } from 'vitest';
import type { FrameElement, PortalElement } from '@mavisdraw/types';
import { isUnnamed } from '../frameName';

describe('isUnnamed', () => {
  const frame = (name: string) => ({ type: 'frame', name }) as FrameElement;
  const card = (label: string) => ({ type: 'portal', label }) as PortalElement;

  it('knows the names shapes are drawn with from ones people gave them', () => {
    expect([frame(''), frame('Frame 1'), frame('Frame 12')].every(isUnnamed)).toBe(true);
    expect([frame('Frames'), frame('Frame 1b'), frame('Edge')].some(isUnnamed)).toBe(false);
    expect([card(''), card('Nested diagram'), card('Portal')].every(isUnnamed)).toBe(true);
    expect([card('Portal API'), card('Payments')].some(isUnnamed)).toBe(false);
  });
});
