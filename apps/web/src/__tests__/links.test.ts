import { describe, it, expect, beforeEach } from 'vitest';
import type { Diagram, MavisElement, ProjectModel, TextElement } from '@mavisdraw/types';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { usePermissionStore } from '../stores/permissionStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useUIStore } from '../stores/uiStore';
import {
  componentLinks,
  editSelectionLink,
  linkFromText,
  linkSpotsKey,
  readLinkSpots,
  setLink,
  shownLink,
} from '../editor/links';
import { remapImport } from '../import/remapImport';
import { diffDiagrams } from '../versions/diff';

const store = () => useElementsStore.getState();
const get = (id: string) => store().elements.get(id)!;
const diagram = (id: string, title: string, parentDiagramId: string | null) =>
  ({ id, title, parentDiagramId, projectId: 'p1' }) as Diagram;
const diagrams = new Map(
  [diagram('root', 'Shop', null), diagram('pay', 'Payments', 'root')].map((d) => [d.id, d]),
);
const APP = 'https://draw.example';

function add(type: 'rectangle' | 'arrow', extra: Partial<MavisElement> = {}): string {
  const el = {
    ...store().createElement(type, 'root', 100, 100, 200, 80),
    ...extra,
  } as MavisElement;
  store().addElement(el);
  return el.id;
}

beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  useDiagramStore.setState({ activeDiagramId: 'root', diagrams });
  useSelectionStore.getState().clearSelection();
  usePermissionStore.setState({ canEdit: true });
  useUIStore.setState({ linkEditorFor: null });
});

describe('what a link box is given', () => {
  it('is an address, or this project’s own as a link to that diagram', () => {
    expect(linkFromText('acme.com/x', diagrams, APP)).toBe('https://acme.com/x');
    expect(linkFromText(`${APP}/p/p1/d/pay`, diagrams, APP)).toBe('diagram:pay');
    expect(linkFromText(`${APP}/p/p1`, diagrams, APP)).toBe('diagram:root');
    expect(linkFromText(`${APP}/p/p1/d/pay?shape=s1`, diagrams, APP)).toBe('diagram:pay#s1');
    expect(linkFromText(`${APP}/p/p1?shape=s1`, diagrams, APP)).toBe('diagram:root#s1');
    expect(linkFromText('payments', diagrams, APP)).toBeNull();
  });

  it('keeps the address of another project, another app, or a comment', () => {
    for (const url of [
      `${APP}/p/p2`,
      `${APP}/p/p2/d/other`,
      `${APP}/p/p1/d/pay?thread=t1`,
      `${APP}/p/p1/d/pay?shape=s1&thread=t1`,
      'https://elsewhere.example/p/p1/d/pay',
    ]) {
      expect(linkFromText(url, diagrams, APP)).toBe(url);
    }
  });
});

describe('a shape’s link', () => {
  it('is set, changed and removed, each one undo step', () => {
    const id = add('rectangle');
    setLink(id, 'https://a.dev/');
    setLink(id, 'https://a.dev/');
    setLink(id, 'diagram:pay');
    setLink(id, null);
    expect(get(id).link).toBeUndefined();
    store().undo();
    expect(get(id).link).toBe('diagram:pay');
    store().undo();
    expect(get(id).link).toBe('https://a.dev/');
    store().undo();
    expect(get(id).link).toBeUndefined();
    expect(get(id).isDeleted).toBe(false);
  });

  it('is shown by its address or its diagram’s name, and not when it goes nowhere', () => {
    expect(shownLink('https://www.a.dev/x', diagrams, new Map())).toEqual({
      name: 'a.dev/x',
      href: 'https://www.a.dev/x',
      diagramId: null,
    });
    expect(shownLink('diagram:pay', diagrams, new Map())).toEqual({
      name: 'Payments',
      href: '/p/p1/d/pay',
      diagramId: 'pay',
    });
    expect(shownLink('diagram:gone', diagrams, new Map())).toBeNull();
    expect(shownLink('javascript:alert(1)', diagrams, new Map())).toBeNull();
  });

  it('to a shape is called by its name, and by its diagram’s when it’s gone', () => {
    const id = add('rectangle');
    const label = {
      ...store().createElement('text', 'root', 0, 0, 10, 10),
      text: 'Ledger\n• entries',
      containerId: id,
    } as MavisElement;
    store().addElement(label);
    store().updateElement(id, { boundElements: [{ id: label.id, type: 'text' }] });
    const link = `diagram:root#${id}`;
    const from = add('rectangle', { link });
    expect(shownLink(link, diagrams, store().elements)).toEqual({
      name: 'Ledger',
      href: `/p/p1/d/root?shape=${id}`,
      diagramId: 'root',
      shapeId: id,
    });
    // What's shown follows a new name
    const spots = () => readLinkSpots(linkSpotsKey(store().elements, 'root', new Set()));
    expect(spots()).toMatchObject([{ id: from, to: 'Ledger' }]);
    store().updateElement(label.id, { text: 'Books' } as Partial<MavisElement>);
    expect(spots()).toMatchObject([{ to: 'Books' }]);
    store().updateElement(id, { isDeleted: true });
    expect(shownLink(link, diagrams, store().elements)?.name).toBe('Shop');
  });

  it('can be edited on one shape or connector you may change', () => {
    const open = (...ids: string[]) => {
      useSelectionStore.getState().selectMultiple(ids);
      return editSelectionLink();
    };
    const id = add('rectangle');
    expect(open(id)).toBe(true);
    expect(useUIStore.getState().linkEditorFor).toBe(id);
    expect(open(id, add('rectangle'))).toBe(false);
    expect(open(add('arrow'))).toBe(true);
    expect(open(add('rectangle', { isLocked: true }))).toBe(false);
    usePermissionStore.setState({ canEdit: false });
    expect(open(id)).toBe(false);
  });

  it('is copied with the shape', () => {
    const id = add('rectangle', { link: 'https://a.dev/' });
    expect(store().duplicateElements([id])[0].link).toBe('https://a.dev/');
  });

  it('is in what changed between two versions', () => {
    const plain = get(add('rectangle'));
    const linked = { ...plain, link: 'https://a.dev/' };
    const details = (a: MavisElement, b: MavisElement) => diffDiagrams([a], [b]).changes[0].details;
    expect(details(plain, linked)).toEqual(['Linked']);
    expect(details(linked, { ...linked, link: 'https://b.dev/' })).toEqual(['Link changed']);
    expect(details(linked, plain)).toEqual(['Link removed']);
  });
});

describe('where the badges go', () => {
  const spots = (hidden = new Set<string>()) =>
    readLinkSpots(linkSpotsKey(store().elements, 'root', hidden));

  it('is the top right corner of each linked shape on show', () => {
    add('rectangle');
    add('rectangle', { link: 'https://a.dev/', diagramId: 'pay' });
    const id = add('rectangle', { link: 'https://a.dev/' });
    expect(spots()).toEqual([
      { id, link: 'https://a.dev/', to: null, x: 300, y: 100, dx: -18, dy: -14 },
    ]);
    expect(spots(new Set([get(id).layerId]))).toEqual([]);
    store().deleteElements([id]);
    expect(spots()).toEqual([]);
  });

  it('is beside a connector’s label, or its middle without one', () => {
    const points = [
      [0, 0],
      [200, 0],
    ];
    const id = add('arrow', { link: 'https://a.dev/', points } as Partial<MavisElement>);
    store().updateElement(id, { routingMode: 'straight' } as Partial<MavisElement>);
    expect(spots()).toMatchObject([{ id, x: 200, y: 100, dy: -16 }]);
    const label = {
      ...store().createElement('text', 'root', 0, 0, 10, 10),
      text: 'reads',
      containerId: id,
    } as MavisElement;
    store().addElement(label);
    store().updateElement(id, { boundElements: [{ id: label.id, type: 'text' }] });
    const [spot] = spots();
    expect(spot.x).toBeGreaterThan(206);
    expect(spot.y).toBeLessThan(90);
    // Above the label, wherever the connector goes
    store().updateElement(id, { x: 400 });
    expect(spots()[0].x - spot.x).toBeCloseTo(300);
  });

  it('is on the shapes of a component with links of its own, wherever it’s drawn', () => {
    const [id, both, bare] = [
      add('rectangle'),
      add('rectangle', { link: 'https://a.dev/' }),
      add('rectangle'),
    ];
    const component = (elementId: string, urls: string[]) => ({
      links: urls.map((url) => ({ label: 'Runbook', url })),
      appearances: [{ diagramId: 'root', elementId, path: [] }],
    });
    const model = {
      components: [
        component(id, ['https://wiki.dev/x', 'javascript:alert(1)']),
        component(both, ['https://wiki.dev/y']),
        component(bare, ['javascript:alert(1)']),
      ],
      relationships: [],
    } as unknown as ProjectModel;
    const found = readLinkSpots(
      linkSpotsKey(store().elements, 'root', new Set(), componentLinks(model)),
    );
    expect(found.map(({ id: on, link, component: own }) => [on, link, own])).toEqual([
      [id, undefined, [{ label: 'Runbook', url: 'https://wiki.dev/x' }]],
      [both, 'https://a.dev/', [{ label: 'Runbook', url: 'https://wiki.dev/y' }]],
    ]);
    expect(componentLinks(null).size).toBe(0);
  });

  it('turns with the shape', () => {
    // A quarter turn about (200, 140): the top right corner is at the bottom right
    add('rectangle', { link: 'https://a.dev/', angle: Math.PI / 2 });
    const [spot] = spots();
    expect(spot.x).toBeCloseTo(240);
    expect(spot.y).toBeCloseTo(240);
    expect(spot.dx).toBeCloseTo(14);
    expect(spot.dy).toBeCloseTo(-18);
  });

  it('stays the same while other shapes move', () => {
    add('rectangle', { link: 'https://a.dev/' });
    const other = add('rectangle');
    const before = linkSpotsKey(store().elements, 'root', new Set());
    store().updateElement(other, { x: 900 });
    expect(linkSpotsKey(store().elements, 'root', new Set())).toBe(before);
  });
});

it('a file’s links go to the copies of its diagrams, or are dropped when those did not come', () => {
  const el = (id: string, link: string) =>
    ({
      id,
      type: 'rectangle',
      diagramId: 'a',
      groupIds: [],
      boundElements: [],
      link,
    }) as unknown as MavisElement;
  let n = 0;
  const { elements, diagrams: added } = remapImport(
    {
      rootDiagramId: 'a',
      diagrams: [diagram('a', 'A', null), diagram('b', 'B', 'a')],
      elements: [
        el('1', 'diagram:b'),
        el('2', 'diagram:a'),
        el('3', 'diagram:zzz'),
        el('4', 'https://a.dev/'),
        el('5', 'diagram:b#1'),
        el('6', 'diagram:b#deleted'),
        {
          ...el('7', ''),
          runs: [
            { text: 'x', link: 'diagram:b#1' },
            { text: 'y', link: 'diagram:zzz', bold: true },
          ],
        } as MavisElement,
      ],
    },
    { id: 'here', projectId: 'p1', createdBy: 'me' },
    () => `new${++n}`,
  );
  const copy = `diagram:${added[0].id}`;
  expect((elements[6] as TextElement).runs).toEqual([
    { text: 'x', link: `${copy}#${elements[0].id}` },
    { text: 'y', bold: true },
  ]);
  expect(elements.slice(0, 6).map((e) => e.link)).toEqual([
    copy,
    'diagram:here',
    undefined,
    'https://a.dev/',
    `${copy}#${elements[0].id}`,
    copy,
  ]);
});
