import type { PlacedTrack } from '@mavisdraw/math';

/** The gap nearest a point along rows or columns: 0 before the first, their number after the last. */
export function dropIndex(tracks: readonly PlacedTrack[], at: number): number {
  const past = tracks.findIndex((t) => at < t.start + t.size / 2);
  return past < 0 ? tracks.length : past;
}
