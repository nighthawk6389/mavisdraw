import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diagram, MavisElement, PortalElement, TextElement } from '@mavisdraw/types';
import { componentKeyOf } from '@mavisdraw/llm';
import { diagramLink } from '@mavisdraw/math';
import { copySelection } from '../editor/actions';
import { installCopiedSystems } from '../editor/copiedSystems';
import * as api from '../services/api';
import { followMovedLevels } from '../services/levelMoves';
import {
  levelChanged,
  markDiagramLoaded,
  refreshDiagramList,
  resetDiagramSync,
} from '../services/diagramSync';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore, withoutHistory, type ClipboardEnvelope } from '../stores/elementsStore';
import { usePermissionStore } from '../stores/permissionStore';
import { useSelectionStore } from '../stores/selectionStore';

vi.mock('../services/api', async (original) => ({
  ...(await original<typeof api>()),
  apiCreateDiagram: vi.fn(async () => ({})),
  apiDeleteDiagram: vi.fn(async () => ({})),
  apiGetDiagram: vi.fn(),
  apiListDiagrams: vi.fn(),
  apiUpdateDiagram: vi.fn(async () => ({})),
}));

/** Copying nested systems with all that's in them, and moving them to another level. */

const store = () => useElementsStore.getState();
const diagrams = () => useDiagramStore.getState().diagrams;
const live = () => Array.from(store().elements.values()).filter((el) => !el.isDeleted);

const diagram = (id: string, parent: string | null): Diagram => ({
  ...diagrams().values().next().value!,
  id,
  projectId: 'p1',
  parentDiagramId: parent,
  parentPortalId: null,
  title: id,
});

function box(id: string, on: string, label: string, extra: Partial<MavisElement> = {}) {
  const shape = { ...store().createElement('rectangle', on, 0, 0, 120, 60), ...extra, id };
  const text = store().createElement('text', on, 0, 0, 10, 10) as TextElement;
  Object.assign(text, { id: `${id}-label`, text: label, containerId: id });
  shape.boundElements = [{ id: text.id, type: 'text' }];
  return [shape, text] as MavisElement[];
}

const system = (id: string, on: string, label: string, into: string, componentId?: string) =>
  ({
    ...store().createElement('portal', on, 300, 0, 220, 130),
    ...{ id, label, targetDiagramId: into },
    ...(componentId ? { componentId } : {}),
  }) as PortalElement;

/** What's on a diagram, by name: shapes and systems. */
function on(diagramId: string): Map<string, MavisElement> {
  const names = live().flatMap((el): [string, MavisElement][] => {
    if (el.diagramId !== diagramId) return [];
    if (el.type === 'portal') return [[el.label, el]];
    const text = el as TextElement;
    return el.type === 'text' && text.containerId
      ? [[text.text, store().elements.get(text.containerId)!]]
      : [];
  });
  return new Map(names);
}
const inside = (el: MavisElement) => (el as PortalElement).targetDiagramId;
const key = (el: MavisElement) => componentKeyOf(el, store().elements);

let uninstall: () => void;

/** Root: Payments (Ledger, Postgres, Rules (Fraud)), Postgres; Shop. */
beforeEach(() => {
  vi.clearAllMocks();
  const ids = [
    diagram('root', null),
    diagram('payments', 'root'),
    diagram('rules', 'payments'),
    diagram('shop', 'root'),
  ];
  useDiagramStore.setState({
    diagrams: new Map(ids.map((d) => [d.id, d])),
    activeDiagramId: 'root',
    diagramPath: ['root'],
  });
  resetDiagramSync(ids.map((d) => d.id));
  for (const { id } of ids) markDiagramLoaded(id);
  const els = [
    system('pay', 'root', 'Payments', 'payments'),
    system('shop-card', 'root', 'Shop', 'shop'),
    ...box('pg', 'root', 'Postgres'),
    ...box('ledger', 'payments', 'Ledger'),
    ...box('pg-too', 'payments', 'Postgres', { componentId: 'pg' }),
    system('rules-card', 'payments', 'Rules', 'rules'),
    ...box('fraud', 'rules', 'Fraud'),
  ];
  useElementsStore.setState({
    elements: new Map(els.map((el) => [el.id, el])),
    history: [],
    historyIndex: -1,
    clipboard: null,
  });
  const uninstallers = [installCopiedSystems(), followMovedLevels()];
  uninstall = () => uninstallers.forEach((fn) => fn());
});
afterEach(() => uninstall());

describe('a copy of a nested system', () => {
  it('has a copy of all that’s in it, at every level', () => {
    const [copy] = store().duplicateElements(['pay']) as PortalElement[];
    expect(copy.targetDiagramId).not.toBe('');
    expect(copy.targetDiagramId).not.toBe('payments');
    const level = diagrams().get(copy.targetDiagramId)!;
    expect(level).toMatchObject({
      ...{ title: 'Payments', projectId: 'p1' },
      ...{ parentDiagramId: 'root', parentPortalId: copy.id },
    });

    const [was, now] = [on('payments'), on(level.id)];
    expect([...now.keys()].sort()).toEqual(['Ledger', 'Postgres', 'Rules']);
    // New ones, so renaming one here leaves the other alone…
    expect(key(now.get('Ledger')!)).not.toBe(key(was.get('Ledger')!));
    // …but what other parts of the map use too is still that
    expect(key(now.get('Postgres')!)).toBe('pg');
    const rules = inside(now.get('Rules')!);
    expect(rules).not.toBe('rules');
    expect(diagrams().get(rules)!.parentDiagramId).toBe(level.id);
    expect([...on(rules).keys()]).toEqual(['Fraud']);
    // The one it's from is as it was
    expect([...was.keys()].sort()).toEqual(['Ledger', 'Postgres', 'Rules']);
  });

  it('is there on the server too, and gone with undo and back with redo', async () => {
    const [copy] = store().duplicateElements(['pay']) as PortalElement[];
    const levels = [copy.targetDiagramId, inside(on(copy.targetDiagramId).get('Rules')!)];
    await vi.waitFor(() =>
      expect(vi.mocked(api.apiCreateDiagram).mock.calls.map(([d]) => d.id)).toEqual(levels),
    );
    const before = live().length;
    store().undo();
    expect(on('root').size).toBe(3);
    expect(live().filter((el) => levels.includes(el.diagramId))).toEqual([]);
    store().redo();
    expect(live()).toHaveLength(before);
    expect(store().elements.get(copy.id)).toMatchObject({ targetDiagramId: levels[0] });
  });

  it('has its own of the systems in it, shown elsewhere or not; one from elsewhere stays that', () => {
    // Rules is shown beside Shop's parts, and Payments' own parts show it, and Shop
    for (const el of box('rules-seen', 'shop', 'Rules', { componentId: 'rules-card' })) {
      store().addElement(el);
    }
    for (const el of box('pay-seen', 'rules', 'Payments', { componentId: 'pay' })) {
      store().addElement(el);
    }
    store().addElement(system('shop-too', 'payments', 'Shop', 'shop', 'shop-card'));
    const [copy] = store().duplicateElements(['pay']) as PortalElement[];
    const now = on(copy.targetDiagramId);
    const rules = inside(now.get('Rules')!);
    expect(['rules', '']).not.toContain(rules);
    expect(key(now.get('Rules')!)).not.toBe('rules-card');
    // Where they show the system they're in, that's the copy
    expect(key(on(rules).get('Payments')!)).toBe(copy.id);
    expect(inside(now.get('Shop')!)).toBe('shop');
    expect(key(now.get('Shop')!)).toBe('shop-card');
  });

  it('two at once, showing each other, show each other’s copies', () => {
    for (const el of box('shop-seen', 'payments', 'Shop', { componentId: 'shop-card' })) {
      store().addElement(el);
    }
    for (const el of box('pay-seen', 'shop', 'Payments', { componentId: 'pay' })) {
      store().addElement(el);
    }
    const [pay, shop] = store().duplicateElements(['pay', 'shop-card']) as PortalElement[];
    expect(key(on(inside(pay)).get('Shop')!)).toBe(shop.id);
    expect(key(on(inside(shop)).get('Payments')!)).toBe(pay.id);
    expect(diagrams().get(inside(shop))).toMatchObject({
      ...{ title: 'Shop', parentDiagramId: 'root', parentPortalId: shop.id },
    });
  });

  it('keeps what leads out of it: links to other diagrams', () => {
    const [ledger] = box('ledger', 'payments', 'Ledger');
    store().addElement({ ...ledger, link: diagramLink('shop') } as MavisElement);
    store().addElement({ ...box('note', 'payments', 'Note')[0], link: diagramLink('rules') });
    const [copy] = store().duplicateElements(['pay']) as PortalElement[];
    const now = on(copy.targetDiagramId);
    expect(now.get('Ledger')!.link).toBe(diagramLink('shop'));
    const links = live().flatMap((el) => (el.diagramId === inside(copy) ? [el.link] : []));
    expect(links).toContain(diagramLink(inside(now.get('Rules')!)));
  });

  it('put in itself is another one, with what was in it before', () => {
    store().copyElements(['pay', 'pg']);
    const names = [...on('payments').keys()];
    for (let i = 0; i < 2; i++) {
      const [card] = store().pasteElements('payments') as PortalElement[];
      expect(key(card)).toBe(card.id);
      expect(['', 'payments']).not.toContain(card.targetDiagramId);
      // (The second time the first copy is in it too)
      const were = [...names, ...(i ? ['Payments'] : [])];
      expect([...on(card.targetDiagramId).keys()].sort()).toEqual(were.sort());
      expect(live().some((el) => el.type === 'portal' && !el.targetDiagramId)).toBe(false);
    }
  });

  it('that’s called off (Escape in an Alt-drag) leaves nothing behind', () => {
    const [levels, els] = [diagrams().size, live().length];
    store().beginHistoryBatch();
    const copies = store().duplicateElements(['pay']);
    expect(diagrams().size).toBe(levels + 2);
    store().discardElements(copies.map((el) => el.id));
    store().endHistoryBatch();
    expect(diagrams().size).toBe(levels);
    expect(live()).toHaveLength(els);
    expect(api.apiCreateDiagram).not.toHaveBeenCalled();
  });

  it('waits for levels nobody has opened, and is one undo step with them', async () => {
    const fraud = box('fraud', 'rules', 'Fraud');
    useElementsStore.setState((s) => {
      const elements = new Map(s.elements);
      for (const el of fraud) elements.delete(el.id);
      return { elements };
    });
    resetDiagramSync(diagrams().keys());
    for (const id of ['root', 'payments', 'shop']) markDiagramLoaded(id);
    vi.mocked(api.apiGetDiagram).mockResolvedValue({ diagram: { elements: fraud } } as never);

    const [copy] = store().duplicateElements(['pay']) as PortalElement[];
    expect(copy.targetDiagramId).toBe('');
    await vi.waitFor(() => expect(inside(store().elements.get(copy.id)!)).not.toBe(''));
    const level = inside(store().elements.get(copy.id)!);
    expect([...on(inside(on(level).get('Rules')!)).keys()]).toEqual(['Fraud']);
    store().undo();
    expect(live().filter((el) => el.diagramId === level)).toEqual([]);
  });

  it('has what a teammate has done in it since', async () => {
    const at = '2026-01-01T00:00:00.000Z';
    expect(levelChanged({ id: 'rules', updatedAt: at, opens: [] })).toBe(true);
    const drawn = [...box('fraud', 'rules', 'Fraud'), ...box('risk', 'rules', 'Risk')];
    const answer = { diagram: { elements: drawn, updatedAt: at } };
    vi.mocked(api.apiGetDiagram).mockResolvedValue(answer as never);
    const copies = () => {
      const [copy] = store().duplicateElements(['pay']) as PortalElement[];
      return () => store().elements.get(copy.id) as PortalElement;
    };
    const first = copies();
    await vi.waitFor(() => expect(first().targetDiagramId).not.toBe(''));
    const rules = (of: PortalElement) => [...on(inside(on(inside(of)).get('Rules')!)).keys()];
    expect(rules(first()).sort()).toEqual(['Fraud', 'Risk']);
    // (Nothing new since: at once)
    expect(rules(copies()()).sort()).toEqual(['Fraud', 'Risk']);
    expect(api.apiGetDiagram).toHaveBeenCalledTimes(1);
  });

  it('has levels nobody has opened in it too, once they’ve loaded', async () => {
    const fraud = box('fraud', 'rules', 'Fraud');
    useElementsStore.setState((s) => {
      const elements = new Map(s.elements);
      for (const el of fraud) elements.delete(el.id);
      return { elements };
    });
    resetDiagramSync(diagrams().keys());
    for (const id of ['root', 'payments']) markDiagramLoaded(id);
    vi.mocked(api.apiGetDiagram).mockResolvedValue({ diagram: { elements: fraud } } as never);
    const writeText = vi.fn(async (_: string) => undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

    useSelectionStore.getState().select('pay');
    const envelope = copySelection()!;
    expect(envelope.levels!.elements.map((el) => el.id)).not.toContain('fraud');
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
    vi.unstubAllGlobals();
    const { levels } = JSON.parse(writeText.mock.calls[0][0]) as ClipboardEnvelope;
    expect(levels!.elements.map((el) => el.id)).toContain('fraud');
    expect(store().clipboard!.levels!.elements.map((el) => el.id)).toContain('fraud');
  });

  it('goes to another project with what’s in it', () => {
    const envelope = JSON.parse(JSON.stringify(store().copyElements(['pay'])));
    // The other project
    resetDiagramSync(['elsewhere']);
    markDiagramLoaded('elsewhere');
    useDiagramStore.setState({
      diagrams: new Map([['elsewhere', { ...diagram('elsewhere', null), projectId: 'p2' }]]),
      activeDiagramId: 'elsewhere',
      diagramPath: ['elsewhere'],
    });
    useElementsStore.setState({ elements: new Map(), clipboard: null });
    store().setClipboardFromEnvelope(envelope);
    const [card] = store().pasteElements('elsewhere') as PortalElement[];
    const level = diagrams().get(card.targetDiagramId)!;
    expect(level.projectId).toBe('p2');
    expect([...on(level.id).keys()].sort()).toEqual(['Ledger', 'Postgres', 'Rules']);
    expect([...on(inside(on(level.id).get('Rules')!)).keys()]).toEqual(['Fraud']);
  });
});

describe('a system moved to another diagram', () => {
  const move = async () => {
    store().copyElements(['pay']);
    store().deleteElements(['pay']);
    const [card] = store().pasteElements('shop') as PortalElement[];
    await vi.waitFor(() =>
      expect(diagrams().get('payments')!.parentDiagramId).toBe(card.diagramId),
    );
    return card;
  };

  it('is in that one: its path, and on the server', async () => {
    const card = await move();
    expect(card.targetDiagramId).toBe('payments');
    useDiagramStore.getState().navigateToDiagram('rules');
    expect(useDiagramStore.getState().diagramPath).toEqual(['root', 'shop', 'payments', 'rules']);
    await vi.waitFor(() =>
      expect(api.apiUpdateDiagram).toHaveBeenCalledWith('payments', {
        parentDiagramId: 'shop',
        parentPortalId: card.id,
      }),
    );
  });

  it('is back where it was with undo', async () => {
    await move();
    store().undo();
    store().undo();
    await vi.waitFor(() => expect(diagrams().get('payments')!.parentDiagramId).toBe('root'));
  });

  it('before levels followed, is put right as its diagrams load', () => {
    vi.useFakeTimers();
    const moveUnheard = () => {
      withoutHistory(() => {
        store().addElement(system('pay-too', 'shop', 'Payments', 'payments', 'pay'));
        store().deleteElements(['pay']);
      });
      vi.advanceTimersByTime(5000);
    };
    usePermissionStore.setState({ canEdit: false });
    moveUnheard();
    expect(diagrams().get('payments')!.parentDiagramId).toBe('root');
    usePermissionStore.setState({ canEdit: true });
    moveUnheard();
    expect(diagrams().get('payments')!).toMatchObject({
      ...{ parentDiagramId: 'shop', parentPortalId: 'pay-too' },
    });
    vi.useRealTimers();
  });

  it('never goes in itself', async () => {
    store().copyElements(['pay']);
    store().deleteElements(['pay']);
    store().pasteElements('payments');
    await Promise.resolve();
    expect(diagrams().get('payments')!.parentDiagramId).toBe('root');
  });

  it('a teammate’s move is taken from the server’s list, but not over one of mine on its way', async () => {
    const listed = (parent: string) =>
      [...diagrams().values()].map((d) => ({
        ...d,
        parentDiagramId: d.id === 'rules' ? parent : d.parentDiagramId,
      }));
    vi.mocked(api.apiListDiagrams).mockResolvedValue({ diagrams: listed('shop') } as never);
    await refreshDiagramList();
    expect(diagrams().get('rules')!.parentDiagramId).toBe('shop');

    vi.mocked(api.apiUpdateDiagram).mockReturnValue(new Promise(() => undefined));
    vi.mocked(api.apiListDiagrams).mockResolvedValue({ diagrams: listed('shop') } as never);
    await move();
    vi.mocked(api.apiListDiagrams).mockResolvedValue({
      diagrams: [...diagrams().values()].map((d) => ({
        ...d,
        parentDiagramId: d.id === 'payments' ? 'root' : d.parentDiagramId,
      })),
    } as never);
    await refreshDiagramList();
    expect(diagrams().get('payments')!.parentDiagramId).toBe('shop');
    vi.mocked(api.apiUpdateDiagram).mockResolvedValue({} as never);
  });

  it('stays put while the diagram it’s listed under isn’t loaded: a card may be there', async () => {
    resetDiagramSync(diagrams().keys());
    markDiagramLoaded('shop');
    store().addElement(system('pay-too', 'shop', 'Payments', 'payments', 'pay'));
    store().deleteElements(['pay']);
    await Promise.resolve();
    expect(diagrams().get('payments')!.parentDiagramId).toBe('root');
  });
});
