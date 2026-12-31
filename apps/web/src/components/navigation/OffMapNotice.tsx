import React, { useMemo } from 'react';
import { removedLevels, removedLevelsKey } from '../../editor/removedLevels';
import { goToDiagram } from '../../services/diagramSync';
import { useDiagramStore } from '../../stores/diagramStore';
import { useElementsStore } from '../../stores/elementsStore';

/**
 * The diagram that's open is on the map no more: a teammate deleted the
 * system it's in, or put what's inside in its place. (Undoing that brings it
 * back, with anything done here since.)
 */
export default function OffMapNotice() {
  const diagrams = useDiagramStore((s) => s.diagrams);
  const activeId = useDiagramStore((s) => s.activeDiagramId);
  const removed = useElementsStore((s) => removedLevelsKey(diagrams, s.elements));
  const isOff = useMemo(() => removed.split('|').includes(activeId), [removed, activeId]);
  if (!isOff) return null;

  /** The nearest diagram above it that's still there. */
  const above = () => {
    const gone = removedLevels(diagrams, useElementsStore.getState().elements);
    let at = diagrams.get(activeId);
    while (at && gone.has(at.id)) at = diagrams.get(at.parentDiagramId ?? '');
    return at;
  };
  const back = above();
  const title = diagrams.get(activeId)?.title;
  return (
    <div
      className="absolute left-1/2 top-3 z-30 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-3 rounded-full border border-ui-border bg-ui-surface px-4 py-1.5 text-xs text-ui-text shadow-md"
      role="status"
      data-testid="off-map-notice"
    >
      <span className="min-w-0">
        {title ? <span className="font-semibold">{title}</span> : 'This diagram'} was taken off the
        map
      </span>
      {back && (
        <button
          type="button"
          className="ui-btn ui-btn-primary ui-btn-sm max-w-[16rem] shrink-0"
          onClick={() => void goToDiagram(back.id)}
        >
          <span className="truncate">Go to {back.title}</span>
        </button>
      )}
    </div>
  );
}
