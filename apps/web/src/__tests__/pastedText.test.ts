import { describe, expect, it } from 'vitest';
import { pastedTextBox, readableBox } from '../editor/pastedText';

const look = { fontSize: 20, fontFamily: 'sans-serif' as const, lineHeight: 1.25 };
const WORDS = 'Orders are written to the ledger once a payment has cleared, never before that. ';
const view = { width: 1280, height: 720 };

describe('text pasted on the canvas', () => {
  it('is as wide as its words when they’re short, about the pointer', () => {
    const box = pastedTextBox({ ...look, text: 'Orders API\nJava 21' }, { x: 100, y: 50 }, view);
    expect(box.autoResize).toBeUndefined();
    expect(box.height).toBe(50);
    expect(box.y).toBe(25);
    expect(box.x + box.width / 2).toBe(100);
  });

  it('wraps a paragraph at a width that’s easy to read', () => {
    const box = pastedTextBox({ ...look, text: WORDS.repeat(3) }, { x: 0, y: 0 }, view);
    expect(box).toMatchObject({ width: 600, autoResize: false, verticalAlign: 'top' });
    expect(box.height).toBeGreaterThan(3 * 25);
    expect(box.y).toBe(-box.height / 2);
  });

  it('is no wider than what’s visible, on a phone or zoomed in, down to a limit', () => {
    const words = { ...look, text: WORDS };
    expect(readableBox(words, 390)?.width).toBe(312);
    expect(readableBox(words, 60)?.width).toBe(200);
    // Zoomed far out there's room, but a line is still a line to read
    expect(readableBox(words, 20_000)?.width).toBe(600);
  });

  it('starts at the pointer when it’s taller than the window', () => {
    const box = pastedTextBox({ ...look, text: WORDS.repeat(80) }, { x: 0, y: 40 }, view);
    expect(box.height).toBeGreaterThan(720);
    expect(box.y).toBe(40);
  });
});
