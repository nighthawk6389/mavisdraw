import { lazy, useEffect, type ComponentType } from 'react';
import { toast } from '../stores/toastStore';

type Loader<P> = () => Promise<{ default: ComponentType<P> }>;

const loaders: Array<() => Promise<unknown>> = [];
const announced = new Set<string>();

/**
 * Where a panel would be when its code couldn't be fetched (the connection
 * dropped before it was ever opened): it says so once, and the rest of the
 * editor carries on. The browser remembers a failed import, so it comes back
 * with a reload, once the connection does.
 */
function unavailable(name: string): ComponentType {
  return function PanelUnavailable() {
    useEffect(() => {
      if (announced.has(name)) return;
      announced.add(name);
      toast(
        `${name} needs a connection to open the first time. Reload once you’re back online.`,
        'error',
        navigator.onLine ? { label: 'Reload', run: () => window.location.reload() } : undefined,
      );
    }, []);
    return null;
  };
}

/**
 * A panel or dialog whose code loads when it's first needed (React.lazy),
 * but that never takes the app down: if its code can't be fetched, it's
 * unavailable rather than a crash. Registered for `prefetchPanels`.
 */
export function lazyPanel<P extends object>(load: Loader<P>, name: string) {
  loaders.push(load);
  return lazy(() =>
    load().catch((err: unknown) => {
      console.warn(`[lazy] ${name} couldn't be loaded`, err);
      return { default: unavailable(name) as unknown as ComponentType<P> };
    }),
  );
}

/**
 * Fetch every lazily loaded panel's code now, while there's a connection, so
 * one that's first opened offline still opens.
 */
export function prefetchPanels(): void {
  for (const load of loaders) void load().catch(() => {});
}
