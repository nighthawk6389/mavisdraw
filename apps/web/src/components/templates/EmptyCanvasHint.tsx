import { useState } from 'react';
import { useDiagramStore } from '../../stores/diagramStore';
import { useElementsStore } from '../../stores/elementsStore';
import { usePermissionStore } from '../../stores/permissionStore';
import { useToolStore } from '../../stores/toolStore';
import { useUIStore } from '../../stores/uiStore';
import { useRepoStore } from '../../repo/repoStore';
import { useCompact } from '../../hooks/useNarrow';
import { CloseButton } from '../ui/Panel';

/**
 * On an empty top-level map, the quickest ways to get something on it: a
 * compact bar near the bottom, out of the way of drawing. It goes away as
 * soon as anything is on the map, a drawing tool is picked, or it's
 * dismissed.
 */
export default function EmptyCanvasHint() {
  const [dismissed, setDismissed] = useState(false);
  const compact = useCompact();
  const activeDiagramId = useDiagramStore((s) => s.activeDiagramId);
  const isTopLevel = useDiagramStore((s) => s.diagramPath.length <= 1);
  const canEdit = usePermissionStore((s) => s.canEdit);
  const drawing = useToolStore((s) => s.activeTool !== 'select' && s.activeTool !== 'hand');
  // A boolean, not a list: this re-renders only when emptiness flips
  const isEmpty = useElementsStore((s) => {
    for (const el of s.elements.values()) {
      if (el.diagramId === activeDiagramId && !el.isDeleted) return false;
    }
    return true;
  });
  if (dismissed || !isEmpty || !isTopLevel || !canEdit || drawing) return null;

  const action =
    'rounded-md border border-ui-border bg-ui-surface px-2.5 py-1 text-xs font-medium text-ui-fg coarse:h-10 coarse:text-[13px] hover:border-ui-accent/40 hover:bg-ui-accent-soft hover:text-ui-accent-hover';
  return (
    // Above the zoom controls (bottom right), so it never covers them, and
    // on a phone the tools below those
    <div
      className={`pointer-events-none absolute inset-x-0 z-20 flex justify-center ${
        compact ? 'bottom-[124px] px-2 sm:bottom-[68px]' : 'bottom-14 px-4 coarse:pl-[76px]'
      }`}
    >
      <section
        aria-label="Start your map"
        data-testid="empty-canvas-hint"
        className="pointer-events-auto relative flex max-w-full flex-wrap items-center gap-2 rounded-xl border border-ui-border bg-ui-surface/95 px-3 py-2 text-xs text-ui-muted shadow-lg backdrop-blur"
      >
        <span className="font-semibold text-ui-fg max-sm:w-full max-sm:py-1 max-sm:text-[13px]">
          Start your map
          <span className="max-sm:hidden">:</span>
        </span>
        <button
          type="button"
          className={action}
          onClick={() => useRepoStore.getState().setDialogOpen(true)}
        >
          Map a repository
        </button>
        <button
          type="button"
          className={action}
          onClick={() => useUIStore.getState().setShowTemplateDialog(true)}
        >
          Use a template
        </button>
        <button
          type="button"
          className={action}
          onClick={() => useUIStore.getState().setShowImportDialog(true)}
        >
          Import
        </button>
        <span className="hidden sm:fine:inline">
          or draw: <kbd className="ui-kbd">R</kbd> box ·{' '}
          <kbd className="ui-kbd">O</kbd> nested system ·{' '}
          <kbd className="ui-kbd">A</kbd> arrow
        </span>
        <span className="max-sm:absolute max-sm:right-1.5 max-sm:top-1.5">
          <CloseButton label="Dismiss" onClick={() => setDismissed(true)} />
        </span>
      </section>
    </div>
  );
}
