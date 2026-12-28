import type { FrameElement, MavisElement } from '@mavisdraw/types';

/** A frame's name above it, at 100%: how large, how high it stands, and its gap to the frame. */
export const FRAME_TITLE = { fontSize: 14, height: 18, gap: 7 } as const;

/** A new frame's outline: thin and grey, so what's in it stands out. */
export const FRAME_STROKE = '#868e96';

export const isFrame = (el: Pick<MavisElement, 'type'> | null | undefined): el is FrameElement =>
  el?.type === 'frame';

/** The colour of a frame's name: its outline's, darker when that's the default grey. */
export const frameInk = (frame: Pick<MavisElement, 'strokeColor'>): string =>
  frame.strokeColor === FRAME_STROKE ? '#495057' : frame.strokeColor;

/**
 * Frames are drawn beneath everything else, the larger beneath the smaller
 * (one in another shows whole), whatever their stacking order. 0 when that
 * doesn't decide between the two.
 */
export function compareFrames(a: MavisElement, b: MavisElement): number {
  const fa = isFrame(a);
  const fb = isFrame(b);
  if (fa !== fb) return fa ? -1 : 1;
  return fa ? b.width * b.height - a.width * a.height : 0;
}
