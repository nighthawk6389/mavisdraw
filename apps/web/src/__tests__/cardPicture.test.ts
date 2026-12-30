import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MavisElement, PortalElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { refreshCardPictures, showsPicture } from '../editor/cardPicture';

const make = (type: 'portal' | 'rectangle' | 'text' | 'arrow', diagramId: string) =>
  useElementsStore.getState().createElement(type, diagramId, 0, 0, 220, 160);

const card = (more: Partial<PortalElement> = {}): PortalElement => ({
  ...(make('portal', 'top') as PortalElement),
  id: 'card',
  width: 220,
  height: 160,
  targetDiagramId: 'inside',
  ...more,
});
const inside = (label?: string): MavisElement[] => {
  const box = { ...make('rectangle', 'inside'), id: 'box' } as MavisElement;
  if (!label) return [box];
  const words = {
    ...make('text', 'inside'),
    id: 'words',
    text: label,
    containerId: 'box',
  } as MavisElement;
  return [{ ...box, boundElements: [{ id: 'words', type: 'text' }] } as MavisElement, words];
};
const put = (els: MavisElement[]) =>
  useElementsStore.setState({ elements: new Map(els.map((el) => [el.id, el])) });
const now = () => useElementsStore.getState().elements.get('card') as PortalElement;

describe('a card’s picture of what’s inside', () => {
  beforeEach(() => put([]));

  it('is drawn when that’s what the card shows, and only then', () => {
    const draw = vi.fn(() => 'data:picture');
    // It lists what's inside: no picture, and nothing to save
    put([card(), ...inside('Orders API')]);
    refreshCardPictures('inside', draw);
    expect(draw).not.toHaveBeenCalled();
    expect(now().version).toBe(card().version);

    // Nothing in there has a name: a picture says more
    put([card(), ...inside()]);
    refreshCardPictures('inside', draw);
    expect(now().thumbnailDataUrl).toBe('data:picture');

    // Set to show one whatever's inside
    put([card({ portalStyle: 'expanded' }), ...inside('Orders API')]);
    refreshCardPictures('inside', draw);
    expect(now().thumbnailDataUrl).toBe('data:picture');
  });

  it('isn’t an edit when it looks the same as before', () => {
    put([card({ portalStyle: 'expanded', thumbnailDataUrl: 'data:picture', version: 4 })]);
    refreshCardPictures('inside', () => 'data:picture');
    expect(now().version).toBe(4);
  });

  it('leaves what’s joined to the card alone', () => {
    const arrow = {
      ...make('arrow', 'top'),
      id: 'arrow',
      version: 7,
      startBinding: { elementId: 'card', gap: 4 },
    } as MavisElement;
    put([
      card({ portalStyle: 'expanded', boundElements: [{ id: 'arrow', type: 'arrow' }] }),
      arrow,
      ...inside(),
    ]);
    refreshCardPictures('inside', () => 'data:new');
    expect(now().thumbnailDataUrl).toBe('data:new');
    expect(useElementsStore.getState().elements.get('arrow')!.version).toBe(7);
  });

  it('has no room on a badge', () => {
    expect(showsPicture(card({ portalStyle: 'badge', height: 40 }), new Map())).toBe(false);
  });
});
