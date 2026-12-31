import { useMemo } from 'react';
import type { MavisElement } from '@mavisdraw/types';
import type { CommentThreadData } from '../../services/api';
import { shapeNow } from '../../editor/movedShapes';
import { catchUp, catchUpLevels, isDiagramLoaded } from '../../services/diagramSync';
import { useCommentsStore } from '../../stores/commentsStore';
import { useElementsStore } from '../../stores/elementsStore';

type OnShape = Pick<CommentThreadData, 'id' | 'diagramId' | 'elementId'>;
type Place = Pick<CommentThreadData, 'diagramId' | 'elementId'>;

/** Where a thread is now, if its shape has gone to another diagram since. */
function movedTo(thread: OnShape, elements: ReadonlyMap<string, MavisElement>): Place | null {
  const shape = thread.elementId ? shapeNow(thread.elementId, elements) : undefined;
  if (!shape || shape.id === thread.elementId) return null;
  return { diagramId: shape.diagramId, elementId: shape.id };
}

/** A thread, on the shape it's about wherever that is now. */
export function threadNow<T extends OnShape>(
  thread: T,
  elements: ReadonlyMap<string, MavisElement>,
): T {
  const place = movedTo(thread, elements);
  return place ? { ...thread, ...place } : thread;
}

/** The threads that have moved and where to, as one string: it changes only when that does. */
export function movedKey(
  threads: Iterable<OnShape>,
  elements: ReadonlyMap<string, MavisElement>,
): string {
  const moved: string[] = [];
  for (const thread of threads) {
    const place = movedTo(thread, elements);
    if (place) moved.push([thread.id, place.diagramId, place.elementId].join(' '));
  }
  return moved.join('|');
}

/** The threads on this diagram whose shape isn't here (any more), as one string of their ids. */
export function lostKey(
  threads: readonly OnShape[],
  elements: ReadonlyMap<string, MavisElement>,
): string {
  return threads
    .filter((t) => t.elementId && !shapeNow(t.elementId, elements))
    .map((t) => t.id)
    .join(' ');
}

/** Those whose shape was looked for on every level. */
const lookedFor = new Set<string>();

/**
 * Shapes with comments aren't on their diagram: they may be on a level that
 * hasn't been opened. Each is looked for once; when it goes later on, what
 * comes to the other levels is followed (`threadsOnLevel`).
 */
export function lookForLost(diagramId: string, lost: string): void {
  if (!lost || !isDiagramLoaded(diagramId)) return;
  const ids = lost.split(' ').filter((id) => !lookedFor.has(id));
  if (ids.length === 0) return;
  for (const id of ids) lookedFor.add(id);
  // (Offline, they stay where they were put)
  catchUpLevels().catch(() => undefined);
}

/** What's on a level changed: a shape with comments may have come to it from another. */
export function threadsOnLevel(id: string): void {
  const threads = Array.from(useCommentsStore.getState().threads.values());
  if (!lostKey(threads, useElementsStore.getState().elements)) return;
  catchUp(id).catch(() => undefined);
}

/** The project's threads, each on the diagram its shape is on now. */
export function useThreads(): Map<string, CommentThreadData> {
  const threads = useCommentsStore((s) => s.threads);
  const moved = useElementsStore((s) => movedKey(threads.values(), s.elements));
  return useMemo(() => {
    if (!moved) return threads;
    const now = new Map(threads);
    for (const place of moved.split('|')) {
      const [id, diagramId, elementId] = place.split(' ');
      now.set(id, { ...threads.get(id)!, diagramId, elementId });
    }
    return now;
  }, [threads, moved]);
}
