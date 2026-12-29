import { useSyncExternalStore } from 'react';

const NARROW = '(max-width: 639px)';
/** A phone held either way: narrow, or a touch screen without much height. */
const COMPACT = `${NARROW}, (pointer: coarse) and (max-height: 500px)`;

/** A tablet on its side: every tool in one column would be too small, or run off its end. */
const SHORT_TOUCH = '(pointer: coarse) and (max-height: 1000px)';

function media(query: string) {
  const matches = () => !!window.matchMedia?.(query).matches;
  const subscribe = (changed: () => void) => {
    const list = window.matchMedia?.(query);
    list?.addEventListener('change', changed);
    return () => list?.removeEventListener('change', changed);
  };
  return { matches, subscribe };
}
const narrow = media(NARROW);
const compact = media(COMPACT);
const shortTouch = media(SHORT_TOUCH);

/** A phone's width (Tailwind's `sm`), where there's room for less. */
export function useNarrow(): boolean {
  return useSyncExternalStore(narrow.subscribe, narrow.matches);
}

/** A phone, held either way: its tools are at the bottom, by the thumbs. */
export function useCompact(): boolean {
  return useSyncExternalStore(compact.subscribe, compact.matches);
}

/** The same, to ask once. */
export const isCompact = compact.matches;

/** A touch screen without the height for every tool at a finger's size. */
export function useShortTouch(): boolean {
  return useSyncExternalStore(shortTouch.subscribe, shortTouch.matches);
}
