import { describe, expect, it } from 'vitest';
import { placePopover, placeToolbar } from '../placeToolbar';

const BAR = { width: 200, height: 40 };
const CANVAS = { width: 1000, height: 600 };

describe('placeToolbar', () => {
  it('is centred above the selection, past its handles', () => {
    const at = placeToolbar({ x: 400, y: 300, width: 100, height: 60 }, BAR, CANVAS)!;
    expect(at).toEqual({ x: 350, y: 300 - 46 - 40, side: 'above' });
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
    expect(line.y).toBe(236);
  });

  it('keeps clear of the tools and the panels over the canvas, where there’s room', () => {
    const tools = { x: 12, y: 12, width: 44, height: 500 };
    const panel = { x: 780, y: 12, width: 208, height: 200 };
    const place = (x: number, y: number) =>
      placeToolbar({ x, y, width: 40, height: 40 }, BAR, CANVAS, 'handles', [tools, panel])!;
    expect(place(80, 300).x).toBe(64);
    expect(place(900, 200).x).toBe(780 - 8 - 200);
    // Below the panel there's nothing to clear
    expect(place(900, 400).x).toBe(792);
    // A phone hasn't room for both
    const phone = { width: 230, height: 600 };
    expect(
      placeToolbar({ x: 80, y: 300, width: 40, height: 40 }, BAR, phone, 'handles', [tools])!.x,
    ).toBe(8);
  });

  it('goes to the other side of the selection when what’s in the way leaves no room beside it', () => {
    const phone = { width: 220, height: 600 };
    const place = (y: number, taken: Parameters<typeof placeToolbar>[4]) =>
      placeToolbar({ x: 60, y, width: 80, height: 60 }, BAR, phone, 'handles', taken)!;
    const message = { x: 8, y: 0, width: 204, height: 60 };
    const tools = { x: 8, y: 530, width: 204, height: 62 };
    // A message above, the tools below
    expect(place(110, [message, tools])).toMatchObject({ y: 216, side: 'below' });
    expect(place(440, [message, tools])).toMatchObject({ y: 354, side: 'above' });
    // Nowhere is free: where the least of it is covered
    const sheet = { x: 8, y: 200, width: 204, height: 400 };
    expect(place(110, [{ ...message, height: 30 }, sheet]).y).toBe(24);
  });

  it('stays off the shapes a short arrow joins, not going far for that', () => {
    const line = { x: 400, y: 300, width: 40, height: 0 };
    const place = (height: number) =>
      placeToolbar(
        line,
        BAR,
        CANVAS,
        'near',
        [],
        [
          { x: 260, y: 300 - height / 2, width: 140, height },
          { x: 440, y: 300 - height / 2, width: 140, height },
        ],
      )!;
    expect(place(100)).toMatchObject({ y: 250 - 6 - 40, side: 'above' });
    // (A shape as tall as the canvas: by the arrow after all)
    expect(place(500).y).toBe(236);
    // One that's not under it is no matter
    const far = [{ x: 0, y: 200, width: 100, height: 200 }];
    expect(placeToolbar(line, BAR, CANVAS, 'near', [], far)!.y).toBe(236);
  });
});

describe('placePopover', () => {
  const at = (y: number) => ({ x: 300, y, ...BAR });
  const button = { x: 40, width: 40 };

  it('opens away from the selection, by its button', () => {
    const up = placePopover(at(300), button, { width: 224, height: 150 }, CANVAS, 'above');
    expect(up).toMatchObject({ x: 32, y: -156 });
    const down = placePopover(at(300), button, { width: 224, height: 150 }, CANVAS, 'below');
    expect(down.y).toBe(46);
  });

  it('opens the other way when it would be cut off, and scrolls when neither side holds it', () => {
    const near = placePopover(at(60), button, { width: 224, height: 150 }, CANVAS, 'above');
    expect(near.y).toBe(46);
    const tall = placePopover(at(100), button, { width: 224, height: 900 }, CANVAS, 'above');
    expect(tall.y).toBe(46);
    expect(100 + tall.y + tall.maxHeight).toBe(CANVAS.height - 8);
  });

  it('leaves the selection in sight when it has to open towards it', () => {
    const selection = { x: 350, y: 110, width: 100, height: 80 };
    const pop = { width: 200, height: 250 };
    const to = placePopover(at(20), button, pop, CANVAS, 'above', selection);
    expect(300 + to.x).toBeGreaterThanOrEqual(450);
    // Not halfway across the canvas: a wide selection is covered
    const wide = { ...selection, x: 100, width: 700 };
    expect(placePopover(at(20), button, pop, CANVAS, 'above', wide).x).toBe(32);
  });

  it('stays inside the canvas', () => {
    const right = placePopover(
      { x: 792, y: 300, ...BAR },
      { x: 160, width: 32 },
      { width: 288, height: 100 },
      CANVAS,
      'above',
    );
    expect(792 + right.x + 288).toBe(992);
  });
});
