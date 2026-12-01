import { describe, it, expect } from 'vitest';
import { parseColour, parseFontSize } from '../utils/styleInput';

describe('what can be typed into the style panel', () => {
  it('a colour: hex, short or long, with or without #, or transparent', () => {
    expect(parseColour('#1E1E1E')).toBe('#1e1e1e');
    expect(parseColour('e03131')).toBe('#e03131');
    expect(parseColour('#f0a')).toBe('#ff00aa');
    expect(parseColour(' transparent ')).toBe('transparent');
    for (const bad of ['', '#', '#00', 'banana', '#12345', '#1234567']) {
      expect(parseColour(bad)).toBeNull();
    }
  });

  it('a font size: whole, and kept between 8 and 200', () => {
    expect(parseFontSize('32')).toBe('32');
    expect(parseFontSize('3')).toBe('8');
    expect(parseFontSize('9.8')).toBe('10');
    expect(parseFontSize('900')).toBe('200');
    expect(parseFontSize('')).toBeNull();
    expect(parseFontSize('big')).toBeNull();
  });
});
