import {
  knowsMiroShape,
  type MiroBoard,
  type MiroBoardConnector,
  type MiroBoardItem,
  type MiroLeftOut,
  type MiroMindNode,
} from '@mavisdraw/compat';
import { ApiError } from '../services/api';
import { apiGetMiroPart, apiGetMiroPicture, type MiroPart } from '../services/miro';
import { readAsDataUrl } from '../utils/imageInsert';

/** Reading a whole board from Miro: a page at a time, then its pictures. */

export interface MiroProgress {
  reading: 'board' | 'pictures';
  done: number;
  /** Null until Miro has said. */
  total: number | null;
  /** Miro has asked for a pause: it goes on by itself. */
  waiting?: boolean;
}

interface Options {
  signal: AbortSignal;
  onProgress?: (progress: MiroProgress) => void;
}

/** (Of a minute's worth of Miro's patience; more at once isn't faster) */
const PICTURES_AT_ONCE = 4;
const TRIES = 6;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });

/**
 * Ask, and again when Miro wants a pause or didn't answer. `onPause` hears
 * when a pause starts, and when it's over.
 */
export async function patiently<T>(
  ask: () => Promise<T>,
  signal: AbortSignal,
  onPause?: (pausing: boolean) => void,
): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await ask();
    } catch (err) {
      signal.throwIfAborted();
      const status = err instanceof ApiError ? err.statusCode : 0;
      const again = status === 429 ? tries < TRIES : status >= 500 && tries < 3;
      if (!again) throw err;
      const seconds = (err as ApiError).retryAfter ?? tries;
      if (status === 429) onPause?.(true);
      await wait(seconds * 1000, signal);
      if (status === 429) onPause?.(false);
    }
  }
}

type Ask = <T>(ask: () => Promise<T>) => Promise<T>;

/** All of a part of a board, page after page. */
async function readPart<T>(
  id: string,
  part: MiroPart,
  signal: AbortSignal,
  asking: Ask,
  onPage?: (read: number, total: number | null) => void,
): Promise<T[]> {
  const all: T[] = [];
  let cursor: string | null = null;
  const seen = new Set<string>();
  do {
    const page = await asking(() => apiGetMiroPart(id, part, cursor, signal));
    all.push(...(page.data as T[]));
    onPage?.(all.length, page.total);
    // (One that comes round again would never end)
    cursor = page.cursor && !seen.has(page.cursor) ? page.cursor : null;
    if (cursor) seen.add(cursor);
  } while (cursor);
  return all;
}

/**
 * Its items with the names of its flowchart shapes, which Miro says only in
 * a list of their own; and any that's in that list alone.
 */
export function withShapeNames(items: MiroBoardItem[], shapes: MiroBoardItem[]): MiroBoardItem[] {
  const named = new Map(shapes.filter((item) => item?.id).map((item) => [item.id, item]));
  const all = items.map((item) => {
    const known = named.get(item?.id);
    named.delete(item?.id);
    return known && item.type === 'shape' && !knowsMiroShape(item.data?.shape) ? known : item;
  });
  return [...all, ...named.values()];
}

/** A board, whole. Stops, throwing the signal's reason, when it's called off. */
export async function readMiroBoard(
  { id, name }: { id: string; name: string },
  { signal, onProgress }: Options,
): Promise<MiroBoard> {
  // How far it is, and whether any of what's being asked for has to wait
  let last: MiroProgress = { reading: 'board', done: 0, total: null };
  let pauses = 0;
  const say = (progress: MiroProgress) => {
    last = progress;
    onProgress?.(pauses > 0 ? { ...last, waiting: true } : last);
  };
  const asking: Ask = (ask) =>
    patiently(ask, signal, (pausing) => {
      pauses += pausing ? 1 : -1;
      say(last);
    });

  const counts = { items: [0, null], connectors: [0, null] } as Record<
    'items' | 'connectors',
    [number, number | null]
  >;
  const counted = (part: keyof typeof counts) => (read: number, total: number | null) => {
    counts[part] = [read, total];
    const [[items, allItems], [arrows, allArrows]] = [counts.items, counts.connectors];
    const total2 = allItems === null || allArrows === null ? null : allItems + allArrows;
    say({ reading: 'board', done: items + arrows, total: total2 });
  };
  const [items, shapes, connectors, groups, mindMap] = await Promise.all([
    readPart<MiroBoardItem>(id, 'items', signal, asking, counted('items')),
    readPart<MiroBoardItem>(id, 'shapes', signal, asking),
    readPart<MiroBoardConnector>(id, 'connectors', signal, asking, counted('connectors')),
    readPart<{ id?: unknown; data?: { items?: unknown }; items?: unknown }>(
      id,
      'groups',
      signal,
      asking,
    ),
    readPart<MiroMindNode>(id, 'mind-map', signal, asking),
  ]);

  const all = withShapeNames(items, shapes);
  return {
    name,
    items: all,
    connectors,
    groups: groups.flatMap((group) => {
      const inside = group?.data?.items ?? group?.items;
      return group?.id && Array.isArray(inside)
        ? [{ id: String(group.id), items: inside.map(String) }]
        : [];
    }),
    mindMap,
    pictures: await readPictures(id, all, { signal, asking, say }),
  };
}

/** Its pictures, as data URLs by item. One that can't be had is left out. */
async function readPictures(
  id: string,
  items: MiroBoardItem[],
  { signal, asking, say }: { signal: AbortSignal; asking: Ask; say: (p: MiroProgress) => void },
): Promise<Map<string, string>> {
  const wanted = items.flatMap((item) => {
    const url = item?.type === 'image' ? item.data?.imageUrl : null;
    return typeof url === 'string' ? [{ item: String(item.id), url }] : [];
  });
  const pictures = new Map<string, string>();
  let done = 0;
  const sayDone = () => say({ reading: 'pictures', done, total: wanted.length });
  if (wanted.length > 0) sayDone();
  const queue = wanted.values();
  const fetchSome = async () => {
    // (Each takes the next there is)
    for (const { item, url } of queue) {
      try {
        const picture = await asking(() => apiGetMiroPicture(id, url, signal));
        pictures.set(item, await readAsDataUrl(picture));
      } catch (err) {
        signal.throwIfAborted();
        console.warn('A picture on the Miro board can’t be read:', err);
      }
      done++;
      sayDone();
    }
  };
  await Promise.all(Array.from({ length: PICTURES_AT_ONCE }, fetchSome));
  return pictures;
}

// ── What stays behind ───────────────────────────────────────

/** What Miro calls it → what people do: one, and several. */
const KINDS: Record<string, [one: string, several: string]> = {
  table: ['table', 'tables'],
  table_text: ['table', 'tables'],
  data_table_format: ['table', 'tables'],
  kanban: ['kanban board', 'kanban boards'],
  usm: ['user story map', 'user story maps'],
  mindmap: ['mind map', 'mind maps'],
  mindmap_node: ['idea on a mind map', 'ideas on a mind map'],
  stroke: ['pen drawing', 'pen drawings'],
  paint: ['pen drawing', 'pen drawings'],
  comment: ['comment', 'comments'],
  emoji: ['emoji', 'emojis'],
  'loose-arrow': ['arrow with a loose end', 'arrows with a loose end'],
  'unjoined-arrow': [
    'arrow to something that stayed behind',
    'arrows to something that stayed behind',
  ],
  'in-unknown': ['thing inside something that stayed behind', 'things inside something that did'],
  picture: ['picture that couldn’t be fetched', 'pictures that couldn’t be fetched'],
  unknown: ['thing Miro says nothing about', 'things Miro says nothing about'],
};
/** Not worth a word: there was nothing in it. */
const EMPTY = new Set(['text', 'shape']);

/** What couldn't come along, in words: "2 tables", the most first. */
export function stayedBehind(leftOut: MiroLeftOut): string[] {
  const counts = new Map<string, [number, [string, string]]>();
  for (const [what, count] of Object.entries(leftOut)) {
    if (EMPTY.has(what)) continue;
    const plain = what.replace(/[_-]+/g, ' ');
    const words = Object.hasOwn(KINDS, what)
      ? KINDS[what]
      : ([`“${plain}”`, `“${plain}” things`] as [string, string]);
    counts.set(words[0], [(counts.get(words[0])?.[0] ?? 0) + count, words]);
  }
  return [...counts.values()]
    .sort(([a], [b]) => b - a)
    .map(([count, [one, several]]) => `${count.toLocaleString()} ${count === 1 ? one : several}`);
}
