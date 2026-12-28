import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Viewport } from '@mavisdraw/types';
import { createCameraMotion, panInto } from '../components/canvas/cameraMotion';
import { wasAllInView } from '../components/canvas/keepInView';
import { shiftClearOf } from '../layout/placement';
import type { MavisElement } from '@mavisdraw/types';

describe('camera motion', () => {
  let frames: Array<(now: number) => void> = [];
  let view: Viewport;
  const tick = (now: number) => {
    const due = frames;
    frames = [];
    due.forEach((f) => f(now));
  };
  beforeEach(() => {
    frames = [];
    view = { zoom: 1, scrollX: 0, scrollY: 0 };
    vi.stubGlobal('requestAnimationFrame', (f: (now: number) => void) => frames.push(f));
  });
  afterEach(() => vi.unstubAllGlobals());
  const motion = () => createCameraMotion({ get: () => view, set: (v) => (view = v) });

  it('glides to exactly where it was asked to, and says where it is heading', async () => {
    const m = motion();
    const to = { zoom: 2, scrollX: -100, scrollY: 50 };
    const done = m.glideTo(to, 100);
    tick(0);
    tick(50);
    expect(view.zoom).toBeGreaterThan(1);
    expect(view.zoom).toBeLessThan(2);
    expect(m.destination()).toEqual(to);
    tick(100);
    await done;
    expect(view).toEqual(to);
    expect(frames).toHaveLength(0);
  });

  it('stops where it is when someone moves the view', async () => {
    const m = motion();
    const done = m.glideTo({ zoom: 2, scrollX: 0, scrollY: 0 }, 100);
    tick(0);
    tick(30);
    const panned = { ...view, scrollX: 400 };
    view = panned;
    expect(m.destination()).toEqual(panned);
    tick(60);
    await done;
    expect(view).toEqual(panned);
    expect(frames).toHaveLength(0);
  });

  it('a second glide takes over from the first', async () => {
    const m = motion();
    const first = m.glideTo({ zoom: 2, scrollX: 0, scrollY: 0 }, 100);
    tick(0);
    tick(30);
    const second = m.glideTo({ zoom: 3, scrollX: 0, scrollY: 0 }, 100);
    tick(40);
    await first;
    tick(200);
    await second;
    expect(view.zoom).toBe(3);
  });
});

describe('bringing a cell into view', () => {
  const view = { zoom: 2, scrollX: 0, scrollY: 0 };
  const area = { left: 60, top: 0, right: 800, bottom: 600 };
  const box = (x: number, y: number, width = 100) => ({ x, y, width, height: 40 });
  it('pans just as far as it takes', () => {
    expect(panInto(view, box(100, 100), area)).toBe(view);
    expect(panInto(view, box(10, 100), area)).toEqual({ ...view, scrollX: 64 });
    expect(panInto(view, box(350, 290), area)).toEqual({ ...view, scrollX: -124, scrollY: -84 });
    // Wider than the screen: where its words begin
    expect(panInto(view, box(100, 100, 900), area)).toEqual({ ...view, scrollX: -116 });
  });
});

describe('framing beside a panel', () => {
  const vp = { zoom: 1, scrollX: 0 };
  it('only when all of it was in view and no longer would be', () => {
    expect(wasAllInView({ x: 50, width: 900 }, vp, 1000, 700)).toBe(true);
    expect(wasAllInView({ x: 50, width: 300 }, vp, 1000, 700)).toBe(false);
    expect(wasAllInView({ x: 50, width: 1500 }, vp, 1000, 700)).toBe(false);
  });
});

describe('importing beside what is there', () => {
  const el = (x: number, y: number, width = 100) =>
    ({ x, y, width, height: 50, isDeleted: false }) as MavisElement;
  it('moves to the right of it only when they would meet', () => {
    expect(shiftClearOf([el(0, 0)], [])).toBeNull();
    expect(shiftClearOf([el(0, 0)], [el(900, 0)])).toBeNull();
    expect(shiftClearOf([el(0, 0)], [el(20, 30, 200)])).toEqual({ x: 380, y: 30 });
    expect(shiftClearOf([el(0, 0)], [{ ...el(0, 0), isDeleted: true } as MavisElement])).toBeNull();
  });
});
