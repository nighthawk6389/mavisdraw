import { beforeEach, describe, expect, it } from 'vitest';
import { undoAction } from '../editor/undoAction';
import { useElementsStore } from '../stores/elementsStore';
import { useToastStore } from '../stores/toastStore';

const store = () => useElementsStore.getState();
const shapes = () => Array.from(store().elements.values()).filter((el) => !el.isDeleted).length;
const add = () =>
  store().addElement(store().createElement('rectangle', 'root-diagram', 0, 0, 9, 9));
const said = () => useToastStore.getState().toasts.map((t) => t.message);

describe('the Undo of a notice', () => {
  beforeEach(() => {
    useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
    useToastStore.setState({ toasts: [] });
  });

  it('takes back what it’s about, once', () => {
    add();
    const { run } = undoAction()!;
    // (A click on a shape, which changed nothing)
    store().pushHistory();
    run();
    expect(shapes()).toBe(0);
    expect(said()).toEqual([]);
    add();
    run();
    expect(shapes()).toBe(1);
  });

  it('isn’t there when nothing was done', () => {
    expect(undoAction()).toBeUndefined();
  });

  it('leaves what was done since, and says so', () => {
    add();
    const { run } = undoAction()!;
    add();
    run();
    expect(shapes()).toBe(2);
    expect(said()[0]).toContain('changes since then');
    // …until that’s taken back
    store().undo();
    run();
    expect(shapes()).toBe(0);
  });
});
