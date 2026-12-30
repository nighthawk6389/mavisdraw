import { describe, expect, it } from 'vitest';
import { pointAlongPolyline } from '@mavisdraw/math';
import type { Diagram, LinearElement, MavisElement, TextElement } from '@mavisdraw/types';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';

/** Words on draw.io's edges: on the edge, or in label cells along it. */

const box = (id: string, x: number, y = 0) =>
  `<mxCell id="${id}" value="${id}" style="rounded=0;" vertex="1" parent="1">` +
  `<mxGeometry x="${x}" y="${y}" width="100" height="60" as="geometry"/></mxCell>`;
const edge = (attrs: string, geometry = '<mxGeometry relative="1" as="geometry"/>') =>
  `<mxCell id="e" ${attrs} edge="1" parent="1">${geometry}</mxCell>`;
const label = (
  id: string,
  value: string,
  geometry: string,
  style = 'edgeLabel;html=1;align=center;verticalAlign=middle;',
) =>
  `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" connectable="0" parent="e">` +
  `<mxGeometry ${geometry}</mxCell>`;
const read = (cells: string) =>
  importFromDrawio(
    `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`,
  ).elements;

const arrowIn = (els: MavisElement[]) => els.find((e) => e.type === 'arrow') as LinearElement;
const labelOf = (els: MavisElement[]) =>
  els.find((e) => e.type === 'text' && e.containerId === arrowIn(els).id) as
    TextElement | undefined;
const loose = (els: MavisElement[]) =>
  els.filter((e): e is TextElement => e.type === 'text' && !e.containerId);

const A_TO_B = 'source="a" target="b"';

describe('labels on draw.io edges', () => {
  it('reads what is written on the edge itself, in the middle', () => {
    const els = read(box('a', 0) + box('b', 300) + edge(`value="publishes" ${A_TO_B}`));
    const text = labelOf(els)!;
    expect(text.text).toBe('publishes');
    expect(arrowIn(els).boundElements).toEqual([{ id: text.id, type: 'text' }]);
    expect(arrowIn(els).labelPosition).toBeUndefined();
    // Centred between the two boxes' sides
    expect(text.x + text.width / 2).toBeCloseTo(200);
    expect(text.y + text.height / 2).toBeCloseTo(30);
  });

  it('reads a label cell on the edge, where it was slid to, with its format', () => {
    const els = read(
      box('a', 0) +
        box('b', 300) +
        edge(`value="" ${A_TO_B}`) +
        label(
          'l',
          '&lt;b&gt;REST&lt;/b&gt;',
          'x="-0.5" y="3" relative="1" as="geometry"><mxPoint x="1" y="2" as="offset"/></mxGeometry>',
        ),
    );
    expect(labelOf(els)).toMatchObject({ text: 'REST', runs: [{ text: 'REST', bold: true }] });
    expect(arrowIn(els).labelPosition).toBe(0.25);
    // It is the arrow's label, not a box in the corner of the page as well
    expect(els.filter((e) => e.type === 'rectangle')).toHaveLength(2);
    expect(loose(els)).toEqual([]);
  });

  it('a label cell a little off the middle is in the middle', () => {
    const els = read(
      box('a', 0) +
        box('b', 300) +
        edge(A_TO_B) +
        label('l', 'reads', 'x="-0.04" y="1" relative="1" as="geometry"/>'),
    );
    expect(labelOf(els)?.text).toBe('reads');
    expect(arrowIn(els).labelPosition).toBeUndefined();
  });

  it('keeps every label: the middle one on the arrow, those at its ends beside them', () => {
    const els = read(
      box('a', 0) +
        box('b', 300) +
        edge(A_TO_B) +
        label('one', '1', 'x="-1" relative="1" as="geometry"/>') +
        label('has', 'has', 'x="0" relative="1" as="geometry"/>') +
        label('many', '0..*', 'x="1" y="10" relative="1" as="geometry"/>'),
    );
    expect(labelOf(els)?.text).toBe('has');
    const [one, many] = ['1', '0..*'].map((t) => loose(els).find((e) => e.text === t)!);
    expect(one.x + one.width / 2).toBeCloseTo(100);
    expect(many.x + many.width / 2).toBeCloseTo(300);
    expect(many.y + many.height / 2).toBeCloseTo(20); // 10 to the side of the line
  });

  it('an edge with no words, or only markup, has no label', () => {
    const els = read(box('a', 0) + box('b', 300) + edge(`value="&lt;br&gt;" ${A_TO_B}`));
    expect(labelOf(els)).toBeUndefined();
    expect(arrowIn(els).boundElements).toEqual([]);
  });

  it('reads a label on an edge with custom data round it', () => {
    const els = read(
      box('a', 0) +
        box('b', 300) +
        `<object id="e" label="orders" team="x"><mxCell style="" edge="1" parent="1" ${A_TO_B}><mxGeometry relative="1" as="geometry"/></mxCell></object>`,
    );
    expect(labelOf(els)?.text).toBe('orders');
  });

  it('something else set on an edge has its corner there, as draw.io has it', () => {
    const els = read(
      box('a', 0) +
        box('b', 300) +
        edge(A_TO_B) +
        label('icon', '', 'x="0" width="20" height="20" relative="1" as="geometry"/>', 'ellipse;'),
    );
    expect(els.find((e) => e.type === 'ellipse')).toMatchObject({ x: 200, y: 30 });
  });
});

describe('loose ends of draw.io edges', () => {
  it('are where they were put', () => {
    const arrow = arrowIn(
      read(
        edge(
          'value=""',
          '<mxGeometry width="50" height="50" relative="1" as="geometry"><mxPoint x="40" y="70" as="sourcePoint"/>' +
            '<mxPoint x="240" y="90" as="targetPoint"/><Array as="points"><mxPoint x="140" y="10"/></Array></mxGeometry>',
        ),
      ),
    );
    expect(arrow).toMatchObject({
      x: 40,
      y: 70,
      points: [
        [0, 0],
        [100, -60],
        [200, 20],
      ],
    });
  });
});

describe('to draw.io and back', () => {
  const page: Diagram = {
    id: 'p',
    projectId: 'x',
    parentDiagramId: null,
    parentPortalId: null,
    title: 'Page',
    viewBackgroundColor: '#ffffff',
    gridEnabled: true,
    gridSize: 10,
    renderMode: 'clean',
    layers: [],
    createdBy: 'x',
    createdAt: 0,
    updatedAt: 0,
  };

  it("keeps an arrow's label, where it was slid to, and its loose end", () => {
    const [a, , ...rest] = read(
      box('a', 0) +
        box('b', 300) +
        edge(
          'value="publishes &amp;amp; waits" source="a"',
          '<mxGeometry relative="1" as="geometry"><mxPoint x="400" y="200" as="targetPoint"/></mxGeometry>',
        ),
    );
    const before = [a, ...rest].map((e) =>
      e.type === 'arrow' ? { ...e, labelPosition: 0.75 } : e,
    );
    const back = importFromDrawio(exportToDrawio([page], new Map([['p', before]]))).elements;
    expect(labelOf(back)?.text).toBe('publishes & waits');
    expect(arrowIn(back).labelPosition).toBe(0.75);
    const arrow = arrowIn(back);
    const [x, y] = pointAlongPolyline(arrow.points, 1);
    expect([arrow.x + x, arrow.y + y]).toEqual([400, 200]);
  });

  it('keeps a label where it was dragged off its line', () => {
    const els = read(box('a', 0) + box('b', 500) + edge(`value="writes" ${A_TO_B}`));
    const moved = els.map((e) =>
      e.type === 'arrow' ? { ...e, labelPosition: 0.25, labelOffset: [0, -48] } : e,
    ) as MavisElement[];
    const back = importFromDrawio(exportToDrawio([page], new Map([['p', moved]]))).elements;
    expect(arrowIn(back)).toMatchObject({ labelPosition: 0.25, labelOffset: [0, -48] });
  });

  it('writes how far off a short line its label is drawn', () => {
    const page = { id: 'p', title: 'P' } as Diagram;
    const xmlOf = (gap: number) => {
      const els = read(box('a', 0) + box('b', 100 + gap) + edge(`value="writes" ${A_TO_B}`));
      const straight = els.map((e) => ({
        ...e,
        diagramId: 'p',
        ...(e.type === 'arrow' ? { routingMode: 'straight' } : {}),
      })) as MavisElement[];
      return exportToDrawio([page], new Map([['p', straight]]));
    };
    const offset = /<mxPoint x="(-?\d+)" y="(-?\d+)" as="offset" \/>/;
    const [, x, y] = offset.exec(xmlOf(40))!;
    expect(Number(x)).toBe(0);
    expect(Number(y)).toBeLessThan(-8);
    expect(xmlOf(300)).not.toMatch(offset);
    // Read back, it's the arrow's label still, where arrows' labels go
    const back = importFromDrawio(xmlOf(40)).elements;
    expect(labelOf(back)?.text).toBe('writes');
    expect(arrowIn(back).labelPosition).toBeUndefined();
  });
});
