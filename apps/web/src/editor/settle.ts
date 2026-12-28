import { settleInCells } from '../utils/cellDrops';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';

/** Shapes just put on the diagram, on a table: into its cells, which make room (same undo step). */
export function settle(ids: Iterable<string>): void {
  const store = useElementsStore.getState;
  settleInCells(ids, useDiagramStore.getState().activeDiagramId, {
    elements: () => store().elements,
    update: (updates) => store().updateElementsSilent(updates),
  });
}
