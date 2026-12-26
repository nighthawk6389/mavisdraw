import { useSyncExternalStore } from 'react';

const NARROW = '(max-width: 639px)';

function subscribe(changed: () => void): () => void {
  const query = window.matchMedia?.(NARROW);
  query?.addEventListener('change', changed);
  return () => query?.removeEventListener('change', changed);
}

/** A phone's width (Tailwind's `sm`), where there's room for less. */
export function useNarrow(): boolean {
  return useSyncExternalStore(subscribe, () => !!window.matchMedia?.(NARROW).matches);
}
