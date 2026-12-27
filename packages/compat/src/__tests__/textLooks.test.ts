import { describe, expect, it } from 'vitest';
import type { Diagram, LinearElement, MavisElement, TextElement } from '@mavisdraw/types';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';
import { exportToExcalidraw } from '../excalidraw/export';
import { importFromExcalidraw } from '../excalidraw/import';
import { exportToMiro } from '../miro/export';

const base = {
  diagramId: 'd',
  angle: 0,
  opacity: 100,
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'none',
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
  updatedAt: 0,
};
const box = {
  ...base,
  id: 'box',
  type: 'rectangle',
  x: 0,
  y: 0,
  width: 200,
  height: 100,
  roundness: 0,
  boundElements: [{ id: 'words', type: 'text' }],
} as unknown as MavisElement;
const words = (over: Partial<TextElement> = {}) =>
  ({
    ...base,
    id: 'words',
    type: 'text',
    x: 0,
    y: 0,
    width: 180,
    height: 30,
    text: 'Orders',
    fontSize: 28,
    fontFamily: 'serif',
    textAlign: 'right',
    verticalAlign: 'top',
    lineHeight: 1.25,
    containerId: 'box',
    strokeColor: '#e03131',
    ...over,
  }) as unknown as TextElement;
const arrow = (over: Partial<LinearElement>) =>
  ({
    ...base,
    id: 'arrow',
    type: 'arrow',
    x: 300,
    y: 0,
    width: 100,
    height: 0,
    points: [
      [0, 0],
      [100, 0],
    ],
    startBinding: null,
    endBinding: null,
    routingMode: 'straight',
    startArrowhead: 'none',
    endArrowhead: 'arrow',
    ...over,
  }) as unknown as LinearElement;

const drawio = (...elements: MavisElement[]) => {
  const xml = exportToDrawio(
    [{ id: 'd', title: 'D' } as Diagram],
    new Map<string, MavisElement[]>([['d', elements]]),
  );
  return { xml, back: importFromDrawio(xml).elements };
};
const textIn = (elements: MavisElement[]) =>
  elements.find((el): el is TextElement => el.type === 'text')!;

describe('how a text looks, in other apps’ files', () => {
  it('draw.io: a label keeps its size, font, colour and place', () => {
    for (const fontFamily of [
      'hand-drawn',
      'sans-serif',
      'serif',
      'rounded',
      'monospace',
    ] as const) {
      const { back } = drawio(box, words({ fontFamily }));
      expect(textIn(back)).toMatchObject({
        fontSize: 28,
        fontFamily,
        strokeColor: '#e03131',
        textAlign: 'right',
        verticalAlign: 'top',
      });
    }
  });

  it('draw.io: text on its own has no border, and wraps if it did here', () => {
    const { xml, back } = drawio(words({ containerId: null, autoResize: false }));
    expect(xml).toContain('strokeColor=none');
    expect(textIn(back)).toMatchObject({ strokeColor: '#e03131', autoResize: false });
    expect(textIn(drawio(words({ containerId: null })).back).autoResize).toBeUndefined();
  });

  it('draw.io: dotted lines aren’t dashed ones', () => {
    const styles = (['solid', 'dashed', 'dotted'] as const).map((strokeStyle) => {
      const { back } = drawio(arrow({ strokeStyle }));
      return back.find((el) => el.type === 'arrow')!.strokeStyle;
    });
    expect(styles).toEqual(['solid', 'dashed', 'dotted']);
  });

  it('Excalidraw: whether it wraps, and the fonts it has', () => {
    const round = (over: Partial<TextElement>) =>
      textIn(
        importFromExcalidraw(
          JSON.parse(
            JSON.stringify(exportToExcalidraw([words({ containerId: null, ...over })])),
          ) as never,
        ).elements,
      );
    expect(round({ autoResize: false }).autoResize).toBe(false);
    expect(round({}).autoResize).toBeUndefined();
    expect(round({ fontFamily: 'rounded' }).fontFamily).toBe('rounded');
    // It has no serif: its plain one
    expect(round({ fontFamily: 'serif' }).fontFamily).toBe('sans-serif');
  });

  it('Miro: a shape’s label, and an arrow’s as its caption', () => {
    const [shape, connector] = exportToMiro([
      box,
      words(),
      arrow({ labelPosition: 0.25, boundElements: [{ id: 'on', type: 'text' }] }),
      words({ id: 'on', containerId: 'arrow', text: 'pays' }),
    ]).items as unknown as [{ style: object }, { captions: object[] }];
    expect(shape.style).toMatchObject({
      fontFamily: 'pt_serif',
      fontSize: '28',
      color: '#e03131',
      textAlign: 'right',
      textAlignVertical: 'top',
    });
    expect(connector.captions).toEqual([{ content: '<p>pays</p>', position: '25%' }]);
  });
});
