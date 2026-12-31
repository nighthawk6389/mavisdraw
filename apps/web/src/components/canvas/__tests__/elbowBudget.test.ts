import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUTING_MS, ROUTING_ONCE_MS, routeFor, routingAll, routingInTime } from '../elbowBudget';

type Point = [number, number];

/** A connector's ends, seen from where it is; a search for its way takes `ms`. */
const ends = (start: Point, end: Point) => [...start, ...end];

describe('routing in time', () => {
  let now = 1_000_000;
  let n = 0;
  let searches: string[] = [];
  /** An S from its start to its end, turning at `turn`; a search takes 5 ms. */
  const ask = (id: string, start: Point, end: Point, turn = 50, origin: Point = [0, 0]) =>
    routeFor(id, origin, [...ends(start, end), turn], () => {
      searches.push(id);
      now += 5;
      return [start, [turn, start[1]], [turn, end[1]], end];
    });
  const ids = () => ['a', 'b', 'c', 'd', 'e'].map((k) => `${k}${n}`);

  beforeEach(() => {
    n++;
    now += 10_000;
    searches = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    // As they were before anything moved
    for (const id of ids()) ask(id, [0, 0], [100, 40]);
    routingInTime(false, () => {});
    now += 10_000;
    searches = [];
  });
  afterEach(() => vi.restoreAllMocks());

  it('finds no new way for a connector that moved with all that is near it', () => {
    const [a] = ids();
    expect(ask(a, [0, 0], [100, 40], 50, [300, 200]).points[1]).toEqual([50, 0]);
    expect(searches).toEqual([]);
  });

  it('gives each a turn over the frames of a drag, the rest stretched to their ends', () => {
    const all = ids();
    const frame = (y: number) =>
      routingInTime(true, () => all.forEach((id) => ask(id, [0, 0], [100, y])));
    // Two are as long as a frame has (the second is begun in time)
    expect(5 * 2).toBeGreaterThan(ROUTING_MS);
    expect([...frame(60)]).toEqual(all.slice(2));
    expect([...frame(61)]).toEqual([all[0], all[1], all[4]]);
    expect([...frame(62)]).toEqual(all.slice(0, 4));
    expect(searches).toEqual(all);
    // …and round again
    frame(63);
    expect(searches.slice(5)).toEqual(all.slice(0, 2));
  });

  it('has every way found soon after it stops', () => {
    const all = ids();
    const frame = (moving: boolean) =>
      routingInTime(moving, () => all.forEach((id) => ask(id, [0, 0], [100, 60])));
    frame(true);
    let frames = 0;
    while (frame(false).size > 0 && frames < 20) frames++;
    expect(frames).toBeLessThan(6);
    expect(searches.sort()).toEqual(all);
  });

  it('stretches the way it went: its ends where they are, square at every turn', () => {
    const [a, b, c] = ids();
    let way: Point[] = [];
    // The connector is where its start is: moved 10 across and 20 down
    routingInTime(true, () => {
      for (const id of [b, c]) ask(id, [0, 0], [1, 1]);
      way = ask(a, [0, 0], [90, 20], 50, [10, 20]).points;
    });
    expect(way).toEqual([
      [0, 0],
      [40, 0],
      [40, 20],
      [90, 20],
    ]);
  });

  it('has longer for one change by itself, and as long as it takes for what is kept', () => {
    const all = ids();
    expect(5 * all.length).toBeLessThan(ROUTING_ONCE_MS);
    expect(routingInTime(false, () => all.forEach((id) => ask(id, [0, 0], [100, 60]))).size).toBe(
      0,
    );
    searches = [];
    routingInTime(true, () => routingAll(() => all.forEach((id) => ask(id, [0, 0], [100, 80]))));
    expect(searches).toEqual(all);
  });
});
