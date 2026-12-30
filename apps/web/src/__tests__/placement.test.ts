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
  it('each of a group by what it connects to, not the group’s middle', () => {
    // A topic and the service that reads it, 560 wide together: only the topic
    // hears from the publisher
    const publisher = box('publisher', 0, 0);
    const size = { width: 560, height: 80 };
    const topic = { x: 0, y: 0, width: 180, height: 80 };
    const at = spotAmong(size, [{ box: publisher, flow: 'out', to: topic }], [publisher])!;
    // Next to it and level with it
    expect(at.x).toBe(180 + 120);
    expect(at.y).toBe(0);

    // Something else ahead of it, and the one the service calls further on:
    // no connector goes through anything, though the group's middle would
    const redis = box('redis', 300, 0);
    const payments = box('payments', 900, -300);
    const service = { x: 380, y: 0, width: 180, height: 80 };
    const all = [publisher, redis, payments];
    const among = spotAmong(
      size,
      [
        { box: publisher, flow: 'out', to: topic },
        { box: payments, flow: 'in', to: service },
      ],
      all,
    )!;
    const middle = (b: typeof topic) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
    const placed = (part: typeof topic) =>
      middle({ ...part, x: among.x + part.x, y: among.y + part.y });
    for (const other of all) expect(overlaps({ ...among, ...size }, other)).toBe(false);
    expect(segmentCrossesRect(middle(publisher), placed(topic), redis)).toBe(false);
    expect(segmentCrossesRect(placed(service), middle(payments), redis)).toBe(false);
  });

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
