import { describe, it, expect } from 'vitest';
import { shiftOutFromUnder, shiftToKeepInView, turnedView } from '../keepInView';

describe('keeping the selection in view when the canvas narrows', () => {
  it('scrolls just enough to bring a shape out from under the new column', () => {
    // 1000px canvas → 776px (the inspector opens); shape at 700–800
    expect(shiftToKeepInView({ left: 700, right: 800 }, 1000, 776)).toBe(48);
  });

  it('leaves the view alone when the shape is still fully visible', () => {
    expect(shiftToKeepInView({ left: 100, right: 300 }, 1000, 776)).toBe(0);
  });

  it('never pushes the shape off the left edge (a wide selection)', () => {
    expect(shiftToKeepInView({ left: 60, right: 990 }, 1000, 776)).toBe(36);
  });

  it('ignores what was already off-screen, and widening', () => {
    expect(shiftToKeepInView({ left: 1100, right: 1200 }, 1000, 776)).toBe(0);
    expect(shiftToKeepInView({ left: 700, right: 800 }, 776, 1000)).toBe(0);
  });
});

describe('a phone', () => {
  const canvas = { left: 0, top: 0, right: 390, bottom: 616 };

  it('lifts what is styled clear of the sheet that came up over it', () => {
    const sheet = { left: 8, top: 300, right: 382, bottom: 548 };
    const low = { left: 140, top: 350, right: 260, bottom: 420 };
    expect(shiftOutFromUnder(low, sheet, canvas)).toEqual({ x: 0, y: -144 });
    // Above it already; and one too tall for the room left stays on the canvas
    expect(shiftOutFromUnder({ ...low, top: 100, bottom: 200 }, sheet, canvas).y).toBe(0);
    expect(shiftOutFromUnder({ ...low, top: 60, bottom: 500 }, sheet, canvas).y).toBe(-36);
  });

  it('moves it aside for a sheet down the right (the phone on its side)', () => {
    const wide = { left: 0, top: 0, right: 844, bottom: 342 };
    const sheet = { left: 592, top: 12, right: 832, bottom: 274 };
    const under = { left: 600, top: 100, right: 700, bottom: 160 };
    expect(shiftOutFromUnder(under, sheet, wide)).toEqual({ x: -132, y: 0 });
  });

  it('keeps the middle in the middle when it is turned, or what is selected on screen', () => {
    const view = { zoom: 1, scrollX: 10, scrollY: 20 };
    const [tall, wide] = [
      { width: 390, height: 600 },
      { width: 780, height: 300 },
    ];
    expect(turnedView(view, tall, wide, null)).toEqual({ zoom: 1, scrollX: 205, scrollY: -130 });
    const low = { left: 90, top: 450, right: 110, bottom: 550 };
    expect(turnedView(view, tall, wide, low)).toEqual({ zoom: 1, scrollX: 110, scrollY: -230 });
    // One that's off the screen doesn't count
    const off = { left: 900, top: 450, right: 950, bottom: 550 };
    expect(turnedView(view, tall, wide, off)).toEqual(turnedView(view, tall, wide, null));
  });
});
