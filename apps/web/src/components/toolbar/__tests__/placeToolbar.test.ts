import { describe, expect, it } from 'vitest';
import { placeToolbar } from '../placeToolbar';

const BAR = { width: 200, height: 40 };
const CANVAS = { width: 1000, height: 600 };

describe('placeToolbar', () => {
  it('is centred above the selection, past its handles', () => {
    const at = placeToolbar({ x: 400, y: 300, width: 100, height: 60 }, BAR, CANVAS)!;
    expect(at).toEqual({ x: 350, y: 300 - 56 - 40, side: 'above' });
  });

  it('goes below when there is no room above', () => {
    const at = placeToolbar({ x: 400, y: 50, width: 100, height: 60 }, BAR, CANVAS)!;
    expect(at.side).toBe('below');
    expect(at.y).toBeGreaterThan(110);
  });

  it('stays inside the canvas beside an edge', () => {
    expect(placeToolbar({ x: 0, y: 300, width: 40, height: 40 }, BAR, CANVAS)!.x).toBe(8);
    expect(placeToolbar({ x: 980, y: 300, width: 40, height: 40 }, BAR, CANVAS)!.x).toBe(792);
  });

  it('sits at the top of the canvas when the selection fills it', () => {
    const at = placeToolbar({ x: -50, y: -50, width: 1200, height: 800 }, BAR, CANVAS)!;
    expect(at.y).toBe(8);
  });

  it('is nowhere when the selection is off screen, and nearer to a connector', () => {
    expect(placeToolbar({ x: 1100, y: 300, width: 40, height: 40 }, BAR, CANVAS)).toBeNull();
    const line = placeToolbar({ x: 400, y: 300, width: 100, height: 0 }, BAR, CANVAS, 'near')!;
    expect(line.y).toBe(240);
  });
});
