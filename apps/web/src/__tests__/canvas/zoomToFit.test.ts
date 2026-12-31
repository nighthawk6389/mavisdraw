import { describe, it, expect } from 'vitest';
import { ViewportManager } from '../../components/canvas/ViewportManager';

describe('fitting content to the canvas', () => {
  const vp = () => new ViewportManager();
  const onScreen = (v: ViewportManager, x: number, y: number) => {
    const { scrollX, scrollY, zoom } = v.getViewport();
    return { x: x * zoom + scrollX, y: y * zoom + scrollY };
  };

  it('centres the content in what the tools and the inspector leave free', () => {
    const v = vp();
    v.zoomToFit({ x: 0, y: 0, width: 400, height: 200 }, 1200, 800, 40, { left: 80, right: 248 });
    const tl = onScreen(v, 0, 0);
    const br = onScreen(v, 400, 200);
    // Clear of the tools on the left and the inspector on the right
    expect(tl.x).toBeGreaterThanOrEqual(80 + 40 - 0.5);
    expect(br.x).toBeLessThanOrEqual(1200 - 248 - 40 + 0.5);
    // Centred between them
    expect((tl.x + br.x) / 2).toBeCloseTo(80 + (1200 - 80 - 248) / 2, 3);
  });

  it('never closer than the cap: one small box is not blown up', () => {
    const v = vp();
    v.zoomToFit({ x: 100, y: 100, width: 160, height: 80 }, 1200, 800, 64, { maxZoom: 1.5 });
    expect(v.getViewport().zoom).toBe(1.5);
    // Without a cap it would be far closer
    const free = vp();
    free.zoomToFit({ x: 100, y: 100, width: 160, height: 80 }, 1200, 800, 64);
    expect(free.getViewport().zoom).toBeGreaterThan(4);
  });

  it('shows all of a very large map', () => {
    const v = vp();
    // (A database of a hundred tables is about this)
    v.zoomToFit({ x: -500, y: 0, width: 30000, height: 18000 }, 1200, 800, 40);
    const [tl, br] = [onScreen(v, -500, 0), onScreen(v, 29500, 18000)];
    for (const at of [tl, br]) {
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.x).toBeLessThanOrEqual(1200);
      expect(at.y).toBeGreaterThanOrEqual(0);
      expect(at.y).toBeLessThanOrEqual(800);
    }
  });
});
