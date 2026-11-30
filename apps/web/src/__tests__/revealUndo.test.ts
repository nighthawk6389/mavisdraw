import { describe, it, expect, beforeEach } from 'vitest';
import type { Diagram } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useToastStore } from '../stores/toastStore';
import { installUndoReveal } from '../editor/revealUndo';

const diagram = (id: string, title: string): Diagram => ({
  id,
  projectId: 'p1',
  parentDiagramId: id === 'root' ? null : 'root',
  parentPortalId: null,
  title,
  viewBackgroundColor: '#fff',
  gridEnabled: true,
  gridSize: 20,
  renderMode: 'clean',
  layers: [],
  createdBy: 'u1',
  createdAt: 1,
  updatedAt: 1,
});

const store = () => useElementsStore.getState();
const active = () => useDiagramStore.getState().activeDiagramId;

let uninstall: () => void;
beforeEach(() => {
  uninstall?.();
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  useDiagramStore.setState({
    diagrams: new Map([
      ['root', diagram('root', 'Shop')],
      ['payments', diagram('payments', 'Payments')],
    ]),
    activeDiagramId: 'payments',
    diagramPath: ['root', 'payments'],
  });
  useToastStore.setState({ toasts: [] });
  uninstall = installUndoReveal();
});

/** A shape drawn on `diagramId`, as one undo step. */
function draw(diagramId: string) {
  const el = store().createElement('rectangle', diagramId, 0, 0, 100, 60);
  store().pushHistory();
  store().addElement(el);
  return el;
}

describe('undo and redo on another level', () => {
  it('go to the level they change, and say so', () => {
    useDiagramStore.setState({ activeDiagramId: 'root' });
    const box = draw('root');
    // Drilled into Payments since
    useDiagramStore.getState().navigateToDiagram('payments');
    expect(active()).toBe('payments');
    store().undo();
    expect(store().elements.get(box.id)?.isDeleted ?? true).toBe(true);
    expect(active()).toBe('root');
    expect(useToastStore.getState().toasts.map((t) => t.message)).toContain(
      'Went to “Shop”, where that change was',
    );
    // Redo, from elsewhere again: back there too
    useDiagramStore.getState().navigateToDiagram('payments');
    store().redo();
    expect(active()).toBe('root');
  });

  it('stay put when the change is on the level on screen', () => {
    draw('payments');
    store().undo();
    expect(active()).toBe('payments');
    expect(useToastStore.getState().toasts).toEqual([]);
  });
});
