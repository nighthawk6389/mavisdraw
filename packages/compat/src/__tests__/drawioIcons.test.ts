import { describe, expect, it } from 'vitest';
import type {
  Diagram,
  ImageElement,
  MavisElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import { iconPlacement, labelRoom, roomBesideIcon } from '@mavisdraw/export/library';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';

const base = {
  diagramId: 'd',
  angle: 0,
  opacity: 100,
  strokeColor: '#1971c2',
  backgroundColor: '#ffffff',
  fillStyle: 'solid',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 0,
  seed: 1,
  renderMode: 'clean',
  layerId: 'default',
  groupIds: [],
  isLocked: false,
  isDeleted: false,
  boundElements: [],
  version: 1,
  updatedAt: 1,
};
const shape = (id: string, more: object = {}) =>
  ({
    ...base,
    id,
    type: 'rectangle',
    x: 100,
    y: 50,
    width: 220,
    height: 80,
    roundness: 8,
    ...more,
  }) as RectangleElement;
/** A shape with its name in the room it has for it. */
const named = (on: RectangleElement, text: string, fontSize = 16): MavisElement[] => {
  const room = roomBesideIcon(on) ?? labelRoom(on);
  const label = {
    ...base,
    ...room,
    id: `${on.id}-name`,
    type: 'text',
    text,
    fontSize,
    fontFamily: 'sans-serif',
    lineHeight: 1.25,
    textAlign: 'center',
    verticalAlign: 'middle',
    containerId: on.id,
  } as unknown as TextElement;
  return [{ ...on, boundElements: [{ id: label.id, type: 'text' }] }, label];
};
const diagram = { id: 'd', title: 'Map', gridSize: 20, layers: [] } as unknown as Diagram;
const write = (elements: MavisElement[]) => exportToDrawio([diagram], new Map([['d', elements]]));
const cellsOf = (xml: string) =>
  Array.from(new DOMParser().parseFromString(xml, 'text/xml').querySelectorAll('mxCell'));

describe('icons in draw.io files', () => {
  it('a shape’s icon is a picture on it there, part of it, and its icon again back here', () => {
    const box = shape('box', { icon: 'bell' });
    const xml = write([
      ...named(box, 'Notifications'),
      shape('round', { type: 'ellipse', x: 400, icon: 'credit-card' }),
    ]);
    const picture = cellsOf(xml).find((cell) => cell.id === 'box-icon')!;
    expect(picture.getAttribute('parent')).toBe('box');
    expect(picture.getAttribute('style')).toMatch(/part=1;.*image=data:image\/svg\+xml,[\w+/=]+;$/);
    const tile = iconPlacement(box)!.tile!;
    const at = picture.querySelector('mxGeometry')!;
    expect(['x', 'y', 'width'].map((key) => Number(at.getAttribute(key)))).toEqual([
      tile.x,
      tile.y,
      tile.size,
    ]);

    const back = importFromDrawio(xml).elements;
    expect(back.map((el) => el.type)).toEqual(['rectangle', 'text', 'ellipse']);
    const [first, words, second] = back as [RectangleElement, TextElement, RectangleElement];
    expect(first).toMatchObject({ icon: 'bell', x: 100, width: 220, groupIds: [] });
    expect(first.labelSide).toBeUndefined();
    expect(words).toMatchObject({ containerId: first.id, text: 'Notifications', fontSize: 16 });
    expect(second).toMatchObject({ icon: 'credit-card', groupIds: [] });
    expect(second.labelSide).toBeUndefined();
  });

  it('goes round with a turned shape, and along with one that has a link', () => {
    const xml = write([
      shape('box', { icon: 'bell', angle: Math.PI / 2, link: 'https://a.example' }),
    ]);
    const [picture] = cellsOf(xml).filter((cell) => cell.id === 'box-icon');
    expect(picture.getAttribute('style')).toContain('rotation=90');
    // (On its left, which is up now)
    const at = picture.querySelector('mxGeometry')!;
    expect(Number(at.getAttribute('x')) + Number(at.getAttribute('width')) / 2).toBeCloseTo(110, 0);
    expect(Number(at.getAttribute('y'))).toBeLessThan(0);
    const back = importFromDrawio(xml).elements;
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ icon: 'bell', link: 'https://a.example/' });
  });

  it('a pattern with an icon of its own choosing keeps that', () => {
    const [picked, plain] = importFromDrawio(
      write([shape('a', { stencil: 'gateway', icon: 'bell' }), shape('b', { stencil: 'gateway' })]),
    ).elements as RectangleElement[];
    expect(picked).toMatchObject({ stencil: 'gateway', icon: 'bell' });
    expect(plain.icon).toBeUndefined();
  });

  it('one that isn’t ours is nothing', () => {
    const xml = write([shape('box', { icon: 'bell' })]).replace(
      'mavisdrawIcon=bell',
      'mavisdrawIcon=x',
    );
    expect(importFromDrawio(xml).elements.map((el) => el.type)).toEqual(['rectangle', 'image']);
  });
});

describe('pictures in draw.io files', () => {
  const picture = (id: string, imageUrl: string) =>
    ({
      ...base,
      id,
      type: 'image',
      x: 10,
      y: 20,
      width: 40,
      height: 30,
      imageUrl,
    }) as unknown as ImageElement;

  it('go along, however they are written', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const svg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg title="é;"/>')}`;
    const xml = write([
      picture('a', png),
      picture('b', svg),
      picture('c', ''),
      picture('d', 'data:x'),
    ]);
    const back = importFromDrawio(xml).elements as ImageElement[];
    expect(back).toHaveLength(2);
    expect(back[0]).toMatchObject({ type: 'image', imageUrl: png, x: 10, y: 20, width: 40 });
    const [type, data] = back[1].imageUrl.split(',');
    expect(type).toBe('data:image/svg+xml;base64');
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    expect(new TextDecoder().decode(bytes)).toBe('<svg title="é;"/>');
  });
});

describe('words in a draw.io file of ours', () => {
  const small = named(shape('box', { width: 210 }), 'Release expired holds', 20);
  const sizes = (xml: string) =>
    importFromDrawio(xml).elements.flatMap((el) => (el.type === 'text' ? [el.fontSize] : []));

  it('come back the size they were', () => {
    expect(sizes(write(small))).toEqual([20]);
  });

  it('fit as draw.io has them once it was saved there', () => {
    const saved = write(small).replace('host="mavisdraw"', 'host="app.diagrams.net"');
    expect(sizes(saved)[0]).toBeLessThan(20);
  });
});
