import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Diagram, PortalElement } from '@mavisdraw/types';
import OffMapNotice from '../OffMapNotice';
import { useDiagramStore } from '../../../stores/diagramStore';
import { useElementsStore } from '../../../stores/elementsStore';

const goToDiagram = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../../../services/diagramSync', () => ({ goToDiagram }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const notice = () => container.querySelector('[data-testid="off-map-notice"]');
const store = () => useElementsStore.getState();

/** A level, and the box on the one above it that opens it. */
function level(id: string, title: string, parent: string | null): void {
  const { diagrams } = useDiagramStore.getState();
  const like = diagrams.values().next().value!;
  const diagram: Diagram = { ...like, id, title, parentDiagramId: parent };
  useDiagramStore.setState({ diagrams: new Map(diagrams).set(id, diagram) });
  if (!parent) return;
  const box = store().createElement('portal', parent, 0, 0, 240, 160) as PortalElement;
  store().addElement({ ...box, id: `to-${id}`, targetDiagramId: id });
}

beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  level('top', 'Shop', null);
  level('pay', 'Payments', 'top');
  level('rules', 'Rules', 'pay');
  useDiagramStore.setState({ activeDiagramId: 'rules' });
  goToDiagram.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<OffMapNotice />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it('says the open diagram was taken off the map, until it’s back', () => {
  expect(notice()).toBeNull();
  act(() => store().updateElement('to-rules', { isDeleted: true }));
  expect(notice()?.textContent).toBe('Rules was taken off the mapGo to Payments');
  act(() => store().updateElement('to-rules', { isDeleted: false }));
  expect(notice()).toBeNull();
});

it('goes to the nearest diagram that’s still there', () => {
  act(() => store().updateElement('to-pay', { isDeleted: true }));
  act(() => container.querySelector('button')!.click());
  expect(container.querySelector('button')!.textContent).toBe('Go to Shop');
  expect(goToDiagram).toHaveBeenCalledWith('top');
});
