import { describe, it, expect } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import {
  anchorOnOutline,
  CATALOG,
  catalogFor,
  cylinderPaths,
  iconById,
  iconPlacement,
  iconRoom,
  labelRoom,
  queuePaths,
  roomBesideIcon,
  searchCatalog,
  tilePath,
  withPadding,
} from '../library';
import { renderSvgMarkup } from '../svgMarkup';

const base = {
  diagramId: 'd',
  angle: 0,
  opacity: 100,
  strokeColor: '#c2410c',
  backgroundColor: '#fff7ed',
  fillStyle: 'solid',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 1,
  seed: 7,
  renderMode: 'clean',
  layerId: 'default',
  groupIds: [],
  isLocked: false,
  isDeleted: false,
  boundElements: [],
  version: 1,
  updatedAt: 1,
};
const el = (extra: Record<string, unknown>) => ({ ...base, ...extra }) as unknown as MavisElement;

describe('icons', () => {
  it('are found by id, and nothing else is', () => {
    expect(iconById('database')?.paths.length).toBeGreaterThan(0);
    for (const id of ['nope', 'constructor', '__proto__', 'toString', 42, null]) {
      expect(iconById(id)).toBeNull();
    }
  });

  it('sit inside the shape: on a cylinder’s lid, clear of its label', () => {
    const at = iconPlacement({ type: 'cylinder', width: 160, height: 100 })!;
    const { ry } = cylinderPaths(160, 100);
    // Centred in the top ellipse
    expect(at.x + at.size / 2).toBe(80);
    expect(at.y + at.size / 2).toBeCloseTo(ry);
    expect(at.y + at.size).toBeLessThan(ry * 2 + 4);
    expect(iconPlacement({ type: 'rectangle', width: 10, height: 10 })).toBeNull();
  });
});

describe('the catalog', () => {
  it('sit on a tile beside the label, which has the rest of the room', () => {
    const box = { type: 'rectangle', x: 40, y: 20, width: 180, height: 80, icon: 'server' };
    const room = roomBesideIcon(box)!;
    const { tile } = iconPlacement(el(box))!;
    expect(room.x).toBeGreaterThan(box.x + tile!.x + tile!.size);
    expect(iconRoom(box)).toBe(labelRoom(box).width - room.width);
    // Too narrow for words beside it; and nothing to be beside
    expect(roomBesideIcon({ ...box, width: 90 })).toBeNull();
    expect(roomBesideIcon({ ...box, icon: 'no-such-icon' })).toBeNull();
    expect(iconRoom({ ...box, icon: undefined })).toBe(0);
  });

  it('only uses icons that exist, with unique ids', () => {
    for (const entry of CATALOG) expect(iconById(entry.icon), entry.id).not.toBeNull();
    expect(new Set(CATALOG.map((e) => e.id)).size).toBe(CATALOG.length);
  });

  it('knows what a technology looks like', () => {
    expect(catalogFor('PostgreSQL')).toMatchObject({ id: 'generic-database', shape: 'cylinder' });
    // Drawn as their pattern shapes
    expect(catalogFor('redis')).toMatchObject({
      id: 'generic-cache',
      shape: 'rectangle',
      stencil: 'cache',
    });
    expect(catalogFor('kafka')).toMatchObject({ stencil: 'event-log', kind: 'queue' });
    expect(catalogFor('aws sns')).toMatchObject({ id: 'aws-sns', stencil: 'topic' });
    expect(catalogFor('RabbitMQ')).toMatchObject({ id: 'generic-queue' });
    expect(catalogFor('Stripe')).toMatchObject({ id: 'generic-payments', kind: 'external' });
    expect(catalogFor('aws s3')).toMatchObject({ id: 'aws-s3', provider: 'aws' });
    expect(catalogFor('Google Cloud SQL')).toMatchObject({ id: 'gcp-cloud-sql' });
    expect(catalogFor('frobnicator')).toBeNull();
    // A technology it names wins over a word of its own
    expect(catalogFor('invoice-sent (Kafka topic)')).toMatchObject({ stencil: 'event-log' });
    expect(catalogFor('SNS')).toMatchObject({ id: 'generic-topic', stencil: 'topic' });
    expect(catalogFor('order events topic')).toMatchObject({ stencil: 'topic' });
  });

  it('searches by name, provider and keyword, best first', () => {
    expect(searchCatalog('s3')[0].id).toBe('aws-s3');
    expect(searchCatalog('azure redis')[0].id).toBe('azure-cache-for-redis');
    expect(searchCatalog('kubernetes').some((e) => e.id === 'kubernetes-pod')).toBe(true);
    expect(searchCatalog('').length).toBe(CATALOG.length);
    expect(searchCatalog('zzzz')).toEqual([]);
  });
});

describe('drawing them as SVG', () => {
  it('draws cylinders and queues with their lids, in both modes', () => {
    const db = el({ id: 'db', type: 'cylinder', x: 0, y: 0, width: 160, height: 100 });
    const q = el({ id: 'q', type: 'queue', x: 200, y: 0, width: 180, height: 70 });
    const clean = renderSvgMarkup([db, q]);
    expect(clean).toContain(cylinderPaths(160, 100).lid);
    expect(clean).toContain(queuePaths(180, 70).cap);
    const sketchy = renderSvgMarkup([db, q], { renderMode: 'sketchy' });
    expect(sketchy.match(/<path/g)!.length).toBeGreaterThan(4);
  });

  it('is beside the name at the top of a lifeline, or in its corner without room', () => {
    const lifeline = { type: 'rectangle', stencil: 'lifeline', height: 400, icon: 'user' };
    const { tile } = iconPlacement({ ...lifeline, width: 160 })!;
    expect(tile!.y).toBeGreaterThan(0);
    expect(tile!.y + tile!.size).toBeLessThan(40);
    const words = { x: 25, y: 10, width: 110, height: 20 };
    const at = iconPlacement({ ...lifeline, width: 160 }, words)!;
    expect(at.tile).toBeUndefined();
    expect(at.x).toBeGreaterThanOrEqual(words.x + words.width);
    expect(at.y + at.size).toBeLessThan(40);
  });

  it('draws a known icon in the shape’s colour, and ignores anything else', () => {
    const svg = renderSvgMarkup([
      el({
        id: 'a',
        type: 'rectangle',
        x: 0,
        y: 0,
        width: 160,
        height: 90,
        roundness: 0,
        icon: 'server',
      }),
      el({
        id: 'b',
        type: 'rectangle',
        x: 0,
        y: 120,
        width: 160,
        height: 90,
        roundness: 0,
        icon: '"><script>',
      }),
    ]);
    expect(svg).toContain(iconById('server')!.paths[0]);
    // In white, on a tile of the outline's colour
    const { tile } = iconPlacement({ type: 'rectangle', width: 160, height: 90, icon: 'server' })!;
    expect(svg).toContain(`<path d="${tilePath(tile!)}" fill="#c2410c"`);
    expect(svg).toContain('stroke="#ffffff" stroke-width="2" stroke-linecap="round"');
    expect(svg).not.toMatch(/<script/i);
    expect(svg.match(/stroke-linecap="round" stroke-linejoin="round">/g)).toHaveLength(1);
  });
});

describe('a label in a triangle', () => {
  it('has the room in its lower half, clear of its sides', () => {
    const at = { type: 'triangle', x: 100, y: 100, width: 200, height: 120 };
    const room = labelRoom(at);
    expect(room.y).toBeGreaterThanOrEqual(at.y + at.height / 2);
    expect(room.y + room.height).toBeLessThanOrEqual(at.y + at.height);
    // As wide as the triangle is at the top of the label
    const wide = at.width * ((room.y - at.y) / at.height);
    expect(room.width).toBeLessThanOrEqual(wide);
    expect(room.x + room.width / 2).toBe(at.x + at.width / 2);
  });
});

describe('a label’s room', () => {
  const room = (width: number, height: number) =>
    labelRoom({ type: 'rectangle', x: 0, y: 0, width, height });

  it('keeps its distance from the sides', () => {
    expect(room(180, 80)).toEqual({ x: 10, y: 10, width: 160, height: 60 });
  });

  it('is most of a small shape, and in its middle', () => {
    // A line of 16px words is 20 high
    const small = room(60, 30);
    expect(small.height).toBeGreaterThanOrEqual(20);
    expect(small.width).toBeGreaterThanOrEqual(48);
    for (const [width, height] of [
      [60, 30],
      [40, 16],
      [8, 8],
    ]) {
      const at = room(width, height);
      expect(at.x + at.width / 2).toBeCloseTo(width / 2);
      expect(at.y + at.height / 2).toBeCloseTo(height / 2);
    }
  });

  it('is what a shape that tall has for a label', () => {
    for (const height of [15, 20, 40, 100]) {
      expect(room(200, withPadding('rectangle', height)).height).toBeGreaterThanOrEqual(
        height - 0.01,
      );
    }
  });
});

describe('an icon with its name beside it', () => {
  const s3 = { type: 'rectangle', width: 80, height: 80, icon: 'bucket', labelSide: 'bottom' };

  it('is large, in the middle of its shape', () => {
    const at = iconPlacement(s3)!;
    expect(at.tile).toBeUndefined();
    expect(at.size).toBeGreaterThan(45);
    expect(at.x + at.size / 2).toBeCloseTo(40);
    expect(at.y + at.size / 2).toBeCloseTo(40);
    // Clear of a database's lid
    const drum = iconPlacement({ ...s3, type: 'cylinder' })!;
    expect(drum.y).toBeGreaterThan(cylinderPaths(80, 80).ry * 2 - 1);
  });

  it('…and has no room taken beside it', () => {
    expect(roomBesideIcon({ ...s3, x: 0, y: 0, width: 200 })).toBeNull();
  });
});

describe('where a connector’s end is on what’s drawn', () => {
  const box = { type: 'diamond', x: 100, y: 100, width: 200, height: 100 };

  it('straight in from the side of the box, on one that slopes too', () => {
    const diamond = el(box);
    expect(anchorOnOutline(diamond, [0.4, 0], 4)).toEqual({ x: 180, y: 106 });
    expect(anchorOnOutline(diamond, [1, 0.3], 4)).toEqual({ x: 264, y: 130 });
    const { x, y } = anchorOnOutline(el({ ...box, type: 'ellipse' }), [0.3, 1], 0);
    expect(x).toBe(160);
    expect(y).toBeCloseTo(195.8, 0);
    expect(anchorOnOutline(el({ ...box, type: 'rectangle' }), [0.4, 0], 4)).toEqual({
      x: 180,
      y: 96,
    });
  });

  it('at a corner or a dot as it is, and one put by hand where it was put', () => {
    const diamond = el(box);
    expect(anchorOnOutline(diamond, [0.5, 0], 4)).toEqual({ x: 200, y: 96 });
    // On its upper left side
    const { x, y } = anchorOnOutline(diamond, [0.25, 0.25], 0);
    expect([x, y].map(Math.round)).toEqual([150, 125]);
  });
});
