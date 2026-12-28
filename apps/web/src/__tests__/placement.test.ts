import { describe, it, expect } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import { segmentCrossesRect } from '@mavisdraw/math';
import { spotAmong, spotBeside } from '../layout/placement';

const box = (id: string, x: number, y: number, width = 180, height = 80) =>
  ({ id, type: 'rectangle', x, y, width, height, isDeleted: false }) as unknown as MavisElement;

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: MavisElement) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

describe('where a new shape goes beside another', () => {
  const size = { width: 180, height: 80 };

  it('below it when that’s free', () => {
    const api = box('api', 100, 100);
    const at = spotBeside(api, size, [api], new Set(['api']));
    expect(at.x).toBe(100);
    expect(at.y).toBeGreaterThan(180);
  });

  it('elsewhere when something is in the way, its connector clear of everything', () => {
    const api = box('api', 100, 100);
    // Something below, and something right
    const redis = box('redis', 100, 300);
    const stripe = box('stripe', 400, 100);
    const all = [api, redis, stripe];
    const at = spotBeside(api, size, all, new Set(['api']));
    const spot = { ...at, ...size };
    for (const other of [redis, stripe]) {
      expect(overlaps(spot, other)).toBe(false);
      expect(
        segmentCrossesRect({ x: api.x + 90, y: api.y + 40 }, { x: at.x + 90, y: at.y + 40 }, other),
      ).toBe(false);
    }
  });

  it('not onto a table', () => {
    const api = box('api', 100, 100);
    const board = { ...box('board', 60, 220, 600, 500), type: 'table' } as MavisElement;
    const at = spotBeside(api, size, [api, board], new Set(['api']));
    expect(overlaps({ ...at, ...size }, board)).toBe(false);
  });

  it('clear of a connector’s label too', () => {
    const api = box('api', 100, 100);
    const label = {
      ...box('l', 120, 280, 120, 24),
      type: 'text',
      containerId: 'some-arrow',
    } as unknown as MavisElement;
    const at = spotBeside(api, size, [api, label], new Set(['api']));
    expect(overlaps({ ...at, ...size }, label)).toBe(false);
  });
});

describe('where something new goes among what it connects to', () => {
  it('beside a table whose row it joins, not above or below it', () => {
    const board = { ...box('board', 0, 0, 500, 300), type: 'table' } as MavisElement;
    // What's on its left takes the nearest place there
    const api = box('api', -320, 100);
    const size = { width: 240, height: 160 };
    const at = spotAmong(size, [{ box: board, flow: 'in', row: true }], [board, api])!;
    expect(at.x + size.width).toBeLessThanOrEqual(-40);
    expect(overlaps({ ...at, ...size }, api)).toBe(false);
  });
});
