import { describe, it, expect } from 'vitest';
import type { MavisElement, ModelLink } from '@mavisdraw/types';
import { pdfLinks, withComponentLink } from '../components/export/exportLinks';
import { useElementsStore } from '../stores/elementsStore';

const { createElement } = useElementsStore.getState();
const shape = (id: string, extra: object = {}, type: 'rectangle' | 'portal' = 'rectangle') =>
  ({ ...createElement(type, 'root', 100, 100, 200, 80), id, ...extra }) as MavisElement;
const scene = (...els: MavisElement[]) => new Map(els.map((el) => [el.id, el]));
const none = new Map<string, ModelLink[]>();
const pages = new Map([
  ['root', 'Shop'],
  ['pay', 'Payments'],
]);
const wiki = { label: 'Runbook', url: 'https://wiki.example/x' };
const dash = { label: 'Dashboard', url: 'https://dash.example/' };

describe('a file whose shapes have one link each', () => {
  it('gives a shape its own link, or its component’s first', () => {
    const ofComponents = new Map([
      ['a', [wiki, dash]],
      ['b', [wiki]],
    ]);
    expect(withComponentLink(shape('a'), ofComponents).link).toBe(wiki.url);
    expect(withComponentLink(shape('b', { link: 'diagram:pay' }), ofComponents).link).toBe(
      'diagram:pay',
    );
    const bare = shape('c');
    expect(withComponentLink(bare, ofComponents)).toBe(bare);
  });
});

describe('links on a page of a PDF', () => {
  it('are a badge each, side by side along the edge, the shape’s own first', () => {
    const els = scene(shape('a', { link: 'https://a.dev/x' }));
    const links = pdfLinks('root', els, new Map([['a', [wiki, dash]]]), pages);
    expect(links.map((l) => [l.name, l.x, l.y, l.badge])).toEqual([
      ['a.dev/x', 272, 76, true],
      ['Runbook', 250, 76, true],
      ['Dashboard', 228, 76, true],
    ]);
    expect(links[1]).toMatchObject({ url: wiki.url, width: 20, height: 20 });
  });

  it('follow the edge of a turned shape', () => {
    // A quarter turn about (200, 140): its top edge is down the right side
    const els = scene(shape('a', { angle: Math.PI / 2 }));
    const links = pdfLinks('root', els, new Map([['a', [wiki, dash]]]), pages);
    expect(links[0].x).toBeCloseTo(links[1].x);
    expect(links[0].y - links[1].y).toBeCloseTo(22);
  });

  it('say a component’s link that the shape has too once', () => {
    const els = scene(shape('a', { link: wiki.url }));
    expect(pdfLinks('root', els, new Map([['a', [wiki]]]), pages)).toHaveLength(1);
  });

  it('go to the pages the file has: a nested system from anywhere on it', () => {
    const els = scene(
      shape('p', { targetDiagramId: 'pay' }, 'portal'),
      shape('to', { link: 'diagram:pay' }),
      shape('gone', { link: 'diagram:not-here' }),
      shape('elsewhere', { diagramId: 'pay', link: 'https://a.dev/' }),
    );
    const links = pdfLinks('root', els, none, pages);
    expect(links).toEqual([
      { x: 100, y: 100, width: 200, height: 80, diagramId: 'pay', name: 'Payments' },
      expect.objectContaining({ diagramId: 'pay', name: 'Payments', badge: true }),
    ]);
    expect(pdfLinks('root', els, none, new Map([['root', 'Shop']]))).toEqual([]);
  });

  it('are on linked words, wherever their text is turned to', () => {
    const text = shape('t', {
      type: 'text',
      text: 'see runbook',
      fontSize: 20,
      fontFamily: 'sans-serif',
      textAlign: 'left',
      verticalAlign: 'top',
      lineHeight: 1.25,
      containerId: null,
      runs: [{ text: 'see ' }, { text: 'runbook', link: wiki.url }],
    });
    const [flat] = pdfLinks('root', scene(text), none, pages);
    expect(flat).toMatchObject({ url: wiki.url });
    expect(flat.badge).toBeUndefined();
    const turned = { ...text, angle: Math.PI / 2 } as MavisElement;
    const [upright] = pdfLinks('root', scene(turned), none, pages);
    expect(upright.width).toBeCloseTo(flat.height);
    expect(upright.height).toBeCloseTo(flat.width);
  });
});
