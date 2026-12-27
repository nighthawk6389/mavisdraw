import { describe, expect, it } from 'vitest';
import type { Diagram, LinearElement, MavisElement } from '@mavisdraw/types';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';
import { exportToExcalidraw } from '../excalidraw/export';
import { importFromExcalidraw } from '../excalidraw/import';

/** A connector's end pinned to a spot on a shape keeps it through other tools' files. */

const drawio = (style: string) =>
  importFromDrawio(
    `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>` +
      `<mxCell id="a" style="rounded=0;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="100" height="60" as="geometry"/></mxCell>` +
      `<mxCell id="b" style="rounded=0;" vertex="1" parent="1"><mxGeometry x="300" y="0" width="100" height="60" as="geometry"/></mxCell>` +
      `<mxCell id="e" style="${style}" source="a" target="b" edge="1" parent="1"><mxGeometry relative="1" as="geometry"/></mxCell>` +
      `</root></mxGraphModel>`,
  ).elements;
const arrowIn = (els: MavisElement[]) => els.find((e) => e.type === 'arrow') as LinearElement;
const diagram = { id: 'd', title: 'Map', parentDiagramId: null } as unknown as Diagram;

describe('draw.io', () => {
  it('reads the spots an edge leaves and enters by, and starts it there', () => {
    const arrow = arrowIn(drawio('exitX=0.25;exitY=1;entryX=1;entryY=0.5;'));
    expect(arrow.startBinding).toMatchObject({ gap: 0, anchor: [0.25, 1] });
    // On a side's middle: it stays, even facing away from the other shape
    expect(arrow.endBinding).toMatchObject({ gap: 0, anchor: [1, 0.5], fixed: true });
    expect([arrow.x, arrow.y]).toEqual([25, 60]);
    const [dx, dy] = arrow.points[arrow.points.length - 1];
    expect([arrow.x + dx, arrow.y + dy]).toEqual([400, 30]);
  });

  it('leaves an edge loose that has none, or only the shape’s middle', () => {
    for (const style of ['', 'exitX=0.5;exitY=0.5;', 'exitX=left;exitY=2;']) {
      expect(arrowIn(drawio(style)).startBinding).not.toHaveProperty('anchor');
    }
  });

  it('writes them back', () => {
    const els = drawio('exitX=0.25;exitY=1;entryX=0;entryY=0.75;');
    const xml = exportToDrawio([diagram], new Map([['d', els]]));
    expect(xml).toContain('exitX=0.25;exitY=1;');
    expect(xml).toContain('entryX=0;entryY=0.75;');
    expect(exportToDrawio([diagram], new Map([['d', drawio('')]]))).not.toContain('exitX');
  });
});

describe('Excalidraw', () => {
  it('keeps an elbow arrow’s fixed points both ways', () => {
    const els = drawio('edgeStyle=orthogonalEdgeStyle;exitX=0.25;exitY=1;entryX=0;entryY=0.75;');
    const file = exportToExcalidraw(els);
    const out = file.elements.find((e) => e.type === 'arrow')!;
    expect(out.startBinding).toMatchObject({ fixedPoint: [0.25, 1] });
    const back = importFromExcalidraw(file).elements.find(
      (e) => e.type === 'arrow',
    ) as LinearElement;
    expect(back.startBinding?.anchor).toEqual([0.25, 1]);
    expect(back.endBinding?.anchor).toEqual([0, 0.75]);
  });

  it('a point a little off the shape is on its edge; a straight arrow’s is only its aim', () => {
    const file = exportToExcalidraw(drawio('edgeStyle=orthogonalEdgeStyle;'));
    const arrow = file.elements.find((e) => e.type === 'arrow')!;
    arrow.startBinding!.fixedPoint = [1.05, 0.3];
    const read = () =>
      importFromExcalidraw(file).elements.find((e) => e.type === 'arrow') as LinearElement;
    expect(read().startBinding?.anchor).toEqual([1, 0.3]);
    arrow.elbowed = false;
    expect(read().startBinding).not.toHaveProperty('anchor');
  });
});
