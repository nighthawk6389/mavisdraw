// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import type { ImageElement, LinearElement, MavisElement, TextElement } from '@mavisdraw/types';
import { exportToExcalidraw } from '../excalidraw/export';
import { importFromExcalidraw } from '../excalidraw/import';
import { exportToMiro } from '../miro/export';
import type { MiroConnectorItem, MiroShapeItem } from '../miro/types';

/** Shapes Excalidraw or Miro has nothing like, drawn with what they have. */

const el = (id: string, type: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    type,
    x: 0,
    y: 0,
    width: 200,
    height: 160,
    diagramId: 'd',
    angle: 0,
    opacity: 100,
    strokeColor: '#1971c2',
    backgroundColor: 'transparent',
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
    updatedAt: 5,
    ...extra,
  }) as unknown as MavisElement;

const arrowTo = (id: string) =>
  el('arrow', 'arrow', {
    points: [
      [0, 0],
      [100, 0],
    ],
    startBinding: null,
    endBinding: { elementId: id, gap: 4 },
    routingMode: 'straight',
    startArrowhead: 'none',
    endArrowhead: 'arrow',
  });
const system = (extra: Record<string, unknown> = {}) =>
  el('billing', 'portal', {
    label: 'Billing v2',
    targetDiagramId: 'inside',
    portalStyle: 'card',
    thumbnailDataUrl: null,
    githubLink: null,
    boundElements: [{ id: 'arrow', type: 'arrow' }],
    ...extra,
  });
const inside = (names: string[]) => (id: string) => (id === 'inside' ? names : []);

describe('a nested system', () => {
  const names = ['Invoices', 'Ledger'];

  it('is a box in Excalidraw, named, listing what’s inside, its connector joined', () => {
    const file = exportToExcalidraw([system(), arrowTo('billing')], undefined, inside(names));
    const [box, words, arrow] = file.elements;
    expect(box).toMatchObject({ id: 'billing', type: 'rectangle', width: 200, height: 160 });
    // Not see-through, as a card isn't
    expect(box).toMatchObject({ fillStyle: 'solid', backgroundColor: '#ffffff' });
    expect(box.boundElements).toEqual([
      { id: 'arrow', type: 'arrow' },
      { id: 'billing-text', type: 'text' },
    ]);
    expect(words).toMatchObject({
      type: 'text',
      containerId: 'billing',
      text: 'Billing v2\n\n· Invoices\n· Ledger',
      textAlign: 'left',
      verticalAlign: 'top',
    });
    expect(arrow.endBinding).toMatchObject({ elementId: 'billing' });

    // And it reads back: the arrow still ends on it
    const back = importFromExcalidraw(file).elements;
    const drawn = back.find((e) => e.type === 'rectangle')!;
    const joined = back.find((e): e is LinearElement => e.type === 'arrow')!;
    expect(joined.endBinding?.elementId).toBe(drawn.id);
  });

  it('is a box in Miro, its name in bold, its connector joined', () => {
    const { items } = exportToMiro([system(), arrowTo('billing')], inside(names));
    const [box, connector] = items as [MiroShapeItem, MiroConnectorItem];
    expect(box.data.shape).toBe('round_rectangle');
    expect(box.data.content).toBe(
      '<p><strong>Billing v2</strong><br><br>· Invoices<br>· Ledger</p>',
    );
    expect(box.style).toMatchObject({ textAlign: 'left', textAlignVertical: 'top' });
    expect(connector.endItem).toEqual({ id: 'billing' });
  });

  it('lists as many as fit, and says how many more', () => {
    const many = Array.from({ length: 12 }, (_, i) => `Service ${i} with quite a long name to it`);
    const said = (extra: Record<string, unknown>) =>
      exportToExcalidraw([system(extra)], undefined, inside(many)).elements[1].text!.split('\n');
    const lines = said({});
    expect(lines.length * 13 * 1.25).toBeLessThanOrEqual(140);
    expect(lines.at(-1)).toBe(`+${12 - (lines.length - 3)} more`);
    // (Each on its line)
    expect(lines[2]).toMatch(/^· Service 0 .*…$/);
    // No room for any: its name alone
    expect(said({ height: 40 })).toEqual(['Billing v2']);
    expect(said({ portalStyle: 'badge', height: 40 })).toEqual(['Billing v2']);
  });

  it('without a name says what it is, and turned, its words turn with it', () => {
    const [, words] = exportToExcalidraw([system({ label: '', angle: Math.PI })]).elements;
    expect(words.text).toBe('Nested diagram');
    expect(words.angle).toBe(Math.PI);
    // Upside down, the top of the card is at the bottom
    expect(words.y).toBeGreaterThan(80);
  });
});

describe('a triangle in Excalidraw', () => {
  it('is a closed line, with a box nobody sees for its label and connectors', () => {
    const label = el('label', 'text', { text: 'Alert', containerId: 'tri', fontSize: 16 });
    const triangle = el('tri', 'triangle', {
      backgroundColor: '#ffec99',
      boundElements: [{ id: 'label', type: 'text' }],
    });
    const file = exportToExcalidraw([triangle, label as TextElement, arrowTo('tri')]);
    const [line, box, words, arrow] = file.elements;
    expect(line).toMatchObject({ type: 'line', x: 100, y: 0, backgroundColor: '#ffec99' });
    expect(line.points).toEqual([
      [0, 0],
      [100, 160],
      [-100, 160],
      [0, 0],
    ]);
    expect(box).toMatchObject({ id: 'tri', type: 'rectangle', strokeColor: 'transparent' });
    expect(line.groupIds).toEqual(box.groupIds);
    expect(words.containerId).toBe('tri');
    expect(arrow.endBinding).toMatchObject({ elementId: 'tri' });
  });
});

describe('a picture in Excalidraw', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgo=';
  const picture = el('logo', 'image', { imageUrl: PNG, aspectRatio: 1.25 });

  it('goes along with the file, and comes back from one', () => {
    const file = exportToExcalidraw([picture]);
    const [image] = file.elements;
    expect(file.files).toEqual({
      [image.fileId!]: { id: image.fileId, mimeType: 'image/png', dataURL: PNG, created: 5 },
    });
    const [back] = importFromExcalidraw(JSON.parse(JSON.stringify(file))).elements;
    expect((back as ImageElement).imageUrl).toBe(PNG);
  });

  it('is only ever a picture: nothing is fetched, and no other data is taken', () => {
    const file = exportToExcalidraw([picture]);
    const [image] = file.elements;
    for (const dataURL of [
      'https://evil.example/track.png',
      'data:text/html;base64,PHNjcmlwdD4=',
      42,
    ]) {
      const other = {
        ...file,
        files: { [image.fileId!]: { ...file.files![image.fileId!], dataURL: dataURL as string } },
      };
      expect((importFromExcalidraw(other).elements[0] as ImageElement).imageUrl).toBe('');
    }
    // One that never had its picture is left out, not a broken one
    expect(exportToExcalidraw([{ ...picture, imageUrl: '' } as ImageElement]).elements).toEqual([]);
  });
});

describe('a label beside its shape', () => {
  const shapes = (labelSide: string) => [
    el('s3', 'rectangle', { labelSide, boundElements: [{ id: 'words', type: 'text' }] }),
    el('words', 'text', {
      y: 164,
      height: 20,
      text: 'Uploads',
      fontSize: 16,
      fontFamily: 'sans-serif',
      textAlign: 'center',
      verticalAlign: 'top',
      lineHeight: 1.25,
      containerId: 's3',
    }),
  ];

  it('is words of their own in one group with it, in Excalidraw', () => {
    const { elements } = exportToExcalidraw(shapes('bottom'));
    const [box, words] = elements as unknown as Array<Record<string, unknown>>;
    expect(words).toMatchObject({ containerId: null, y: 164, text: 'Uploads' });
    expect(box.boundElements).toBeNull();
    expect(words.groupIds).toEqual(box.groupIds);
    expect(box.groupIds).toHaveLength(1);
  });

  it('…a connector’s that was dragged off its line too, not one on it', () => {
    const connector = (labelOffset: [number, number] | undefined) =>
      exportToExcalidraw([
        el('call', 'arrow', {
          points: [
            [0, 0],
            [200, 0],
          ],
          labelOffset,
          boundElements: [{ id: 'words', type: 'text' }],
        }),
        { ...shapes('bottom')[1], containerId: 'call' } as TextElement,
      ]).elements.map((e) => (e as unknown as Record<string, unknown>).containerId ?? null);
    expect(connector([0, -40])).toEqual([null, null]);
    expect(connector([0, 0])).toEqual([null, 'call']);
    expect(connector(undefined)).toEqual([null, 'call']);
  });

  it('…and in Miro, whose shapes keep theirs inside', () => {
    const { items } = exportToMiro(shapes('bottom'));
    expect(items.map((item) => item.type)).toEqual(['shape', 'text']);
    expect(exportToMiro(shapes('inside')).items.map((item) => item.type)).toEqual(['shape']);
  });
});
