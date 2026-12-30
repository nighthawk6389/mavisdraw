import { describe, it, expect } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import { wrapLines } from '../utils/textLayout';
import { measureText } from '../utils/fonts';
import { boundTextBox, containerHeightForLabel, sizeToFitLabel } from '../stores/elementBindings';

/** Every character 10 units wide. */
const measure = (s: string) => s.length * 10;

describe('wrapping a label', () => {
  it('wraps word by word, keeping line breaks', () => {
    expect(wrapLines('one two three', 80, measure)).toEqual(['one two', 'three']);
    expect(wrapLines('a\nb c', 100, measure)).toEqual(['a', 'b c']);
  });

  it('breaks a word too long for the width, so it stays inside (a URL, an identifier)', () => {
    expect(wrapLines('hi supercalifragilistic', 50, measure)).toEqual([
      'hi',
      'super',
      'calif',
      'ragil',
      'istic',
    ]);
    // What's left of it shares a line with the next word if they fit
    expect(wrapLines('abcdefg hi', 50, measure)).toEqual(['abcde', 'fg hi']);
    // Every line fits
    const url = 'https://api.example.com/v1/authentication/tokens/refresh';
    for (const line of wrapLines(url, 100, measure)) expect(measure(line)).toBeLessThanOrEqual(100);
    expect(wrapLines(url, 100, measure).join('')).toBe(url);
  });
});

describe('a label’s box inside its shape', () => {
  const shape = (type: string, w = 200, h = 100) =>
    ({ type, x: 0, y: 0, width: w, height: h, angle: 0 }) as unknown as MavisElement;

  it('a rectangle’s is its box less a padding', () => {
    expect(boundTextBox(shape('rectangle'))).toEqual({ x: 10, y: 10, width: 180, height: 80 });
  });

  it('an ellipse’s and a diamond’s keep clear of the curve and the corners', () => {
    const e = boundTextBox(shape('ellipse'));
    expect(e.width).toBeCloseTo(200 * Math.SQRT1_2 - 10);
    expect(e.x + e.width / 2).toBeCloseTo(100);
    const d = boundTextBox(shape('diamond'));
    expect(d).toEqual({ x: 55, y: 30, width: 90, height: 40 });
  });

  it('a shape grows to fit a taller label, and never shrinks for a shorter one', () => {
    expect(containerHeightForLabel(shape('rectangle'), 150)).toBe(170);
    expect(containerHeightForLabel(shape('rectangle'), 20)).toBe(100);
    // (60 + 2 × 5 padding) / half the diamond
    expect(containerHeightForLabel(shape('diamond'), 60)).toBe(140);
  });

  it('a database’s keeps clear of its lid and base, a queue’s of its ends', () => {
    // 200 × 100 cylinder: lid and base curves 12 deep (the lid is drawn whole, 24)
    expect(boundTextBox(shape('cylinder'))).toEqual({ x: 10, y: 34, width: 180, height: 44 });
    // 200 × 100 queue: ends 18 wide (the right one's rim takes as much again)
    expect(boundTextBox(shape('queue'))).toEqual({ x: 28, y: 10, width: 126, height: 80 });
  });

  it('a pattern’s keeps clear of its glyph, its lid or its fan', () => {
    const pattern = (stencil: string, w = 200, h = 80) =>
      ({ ...shape('rectangle', w, h), stencil }) as unknown as MavisElement;
    // A router's glyph is on the left: the label starts after it
    const router = boundTextBox(pattern('router'));
    expect(router.x).toBeGreaterThan(40);
    expect(router.x + router.width).toBe(190);
    // A topic's arrows fan out on the right
    const topic = boundTextBox(pattern('topic'));
    expect(topic.x + topic.width).toBeLessThan(150);
    // A warehouse's disks are on top
    expect(boundTextBox(pattern('warehouse', 180, 130)).y).toBeGreaterThan(50);
    // Unknown, or on another kind of shape: as if there were none
    expect(boundTextBox(pattern('nope'))).toEqual(boundTextBox(shape('rectangle', 200, 80)));
    expect(
      boundTextBox({ ...shape('ellipse'), stencil: 'router' } as unknown as MavisElement),
    ).toEqual(boundTextBox(shape('ellipse')));
  });

  it('a small box gets wide enough for its longest word', () => {
    for (const width of [20, 40, 70, 90, 120]) {
      const box = shape('rectangle', width, 60);
      const look = { fontSize: 20, fontFamily: 'serif' as const, lineHeight: 1.25 };
      const label = { text: 'storage', ...look };
      const grown = { ...box, ...sizeToFitLabel(box, label) } as MavisElement;
      const word = measureText('storage', 20, 'serif', 1.25).width;
      expect(boundTextBox(grown).width).toBeGreaterThanOrEqual(word);
      expect(grown.width).toBeLessThan(Math.max(width, word * 1.4 + 4) + 1);
    }
  });

  it('a pattern grows to fit a taller label below its lid', () => {
    const cache = { ...shape('rectangle', 160, 96), stencil: 'cache' } as unknown as MavisElement;
    const height = containerHeightForLabel(cache, 120);
    expect(boundTextBox({ ...cache, height } as MavisElement).height).toBeGreaterThanOrEqual(120);
  });

  it('a database grows to fit a label below its lid', () => {
    // 150 tall + 2 × 10 padding + a lid (36) and base (18) at their deepest
    const height = containerHeightForLabel(shape('cylinder'), 150);
    expect(height).toBe(224);
    expect(boundTextBox(shape('cylinder', 200, height)).height).toBe(150);
  });
});

describe('a shape growing to fit its label', () => {
  const shape = (type: string, w: number, h: number) =>
    ({ type, x: 0, y: 0, width: w, height: h, angle: 0 }) as unknown as MavisElement;
  const label = {
    text: 'Is the user signed in to the account?',
    fontSize: 20,
    fontFamily: 'sans-serif' as const,
    lineHeight: 1.25,
  };

  it('a box grows taller, keeping its width', () => {
    const size = sizeToFitLabel(shape('rectangle', 140, 60), label);
    expect(size.width).toBe(140);
    expect(size.height).toBeGreaterThan(60);
  });

  it('a box grows just wide enough for a word that would be broken by a letter', () => {
    const long = { ...label, text: 'POST AdmissionReview' };
    const box = shape('rectangle', 140, 60);
    const size = sizeToFitLabel(box, long);
    expect(size.width).toBeGreaterThan(140);
    const grown = boundTextBox({ ...box, ...size } as typeof box);
    const word = measureText('AdmissionReview', 20, 'sans-serif', 1.25).width;
    expect(grown.width).toBeGreaterThanOrEqual(word);
    expect(grown.width).toBeLessThan(word + 3);
    // An address isn't one: that's broken over lines
    const address = { ...label, text: 'https://example.com/' + 'a'.repeat(200) };
    expect(sizeToFitLabel(box, address).width).toBe(140);
  });

  it('a diamond grows both ways, keeping its proportions, not into a sliver', () => {
    const size = sizeToFitLabel(shape('diamond', 140, 120), label);
    expect(size.width).toBeGreaterThan(140);
    expect(size.width / size.height).toBeCloseTo(140 / 120, 5);
    expect(size.height).toBeLessThan(400);
  });

  it('a label that already fits changes nothing', () => {
    expect(sizeToFitLabel(shape('ellipse', 300, 200), { ...label, text: 'Yes' })).toEqual({
      width: 300,
      height: 200,
    });
  });
});

