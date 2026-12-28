// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import type { Diagram, LinearElement, MavisElement, TableElement } from '@mavisdraw/types';
import {
  cellBox,
  cellFill,
  cellKey,
  firstCell,
  hasHeader,
  onCanvas,
  placedOn,
  shapesInCells,
  spacedTable,
  tableLayout,
  tableWords,
  textRuns,
  writtenCells,
} from '@mavisdraw/math';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';
import { exportToExcalidraw } from '../excalidraw/export';
import { exportToMermaid } from '../mermaid/export';
import { parseMermaidFlowchart } from '../mermaid/parse';
import { exportToMiro } from '../miro/export';
import { tableAsBoxes } from '../tables';

const base = {
  diagramId: 'd',
  angle: 0,
  opacity: 100,
  strokeColor: '#adb5bd',
  backgroundColor: '#ffffff',
  fillStyle: 'solid',
  strokeWidth: 1,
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

const table = {
  ...base,
  id: 't',
  type: 'table',
  x: 400,
  y: 100,
  width: 300,
  height: 124,
  fontSize: 16,
  fontFamily: 'sans-serif',
  columns: { a: { at: 0, size: 120 }, b: { at: 1, size: 180 } },
  rows: {
    x: { at: 0, size: 40, header: true },
    y: { at: 1, size: 40 },
    z: { at: 2, size: 44 },
  },
  cells: {
    'x:a': { text: 'Service', runs: [{ text: 'Service', bold: true }] },
    'x:b': { text: 'Owner', runs: [{ text: 'Owner', bold: true }] },
    'y:a': { text: 'Checkout' },
    'y:b': { text: 'Payments <b> & Risk', textAlign: 'right', backgroundColor: '#ffec99' },
    'z:a': { text: 'Search', strokeColor: '#e03131', fontSize: 20 },
  },
} as unknown as TableElement;

const elements = [
  { ...base, id: 'api', type: 'rectangle', x: 0, y: 100, width: 160, height: 80, roundness: 0 },
  table,
  {
    ...base,
    id: 'call',
    type: 'arrow',
    x: 160,
    y: 140,
    width: 240,
    height: 0,
    points: [
      [0, 0],
      [240, 0],
    ],
    startBinding: { elementId: 'api', gap: 5 },
    endBinding: { elementId: 't', gap: 5 },
    routingMode: 'straight',
    startArrowhead: 'none',
    endArrowhead: 'arrow',
  },
] as unknown as MavisElement[];

const diagram = {
  id: 'd',
  title: 'Shop',
  viewBackgroundColor: '#ffffff',
  gridSize: 20,
} as unknown as Diagram;

const drawio = (cells: string) =>
  importFromDrawio(
    `<mxfile><diagram name="P" id="p"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram></mxfile>`,
  );
const tableIn = (all: MavisElement[]) => all.find((el) => el.type === 'table') as TableElement;

describe('tables in draw.io files', () => {
  const back = importFromDrawio(exportToDrawio([diagram], new Map([['d', elements]])));

  it('come back as they were', () => {
    const got = tableIn(back.elements);
    expect(back.elements.map((el) => el.type).sort()).toEqual(['arrow', 'rectangle', 'table']);
    expect(got).toMatchObject({ x: 400, y: 100, width: 300, height: 124, strokeWidth: 1 });
    expect(got).toMatchObject({ strokeColor: '#adb5bd', backgroundColor: '#ffffff', fontSize: 16 });
    expect(tableWords(got)).toEqual(tableWords(table));
    const sizes = (t: TableElement) => {
      const { rows, columns } = tableLayout(t);
      return [rows.map((r) => r.size), columns.map((c) => c.size)];
    };
    expect(sizes(got)).toEqual(sizes(table));
    expect([hasHeader(got, 'row'), hasHeader(got, 'column')]).toEqual([true, false]);
    expect(Object.values(got.cells)).toEqual(Object.values(table.cells));
  });

  const andBack = (t: TableElement) =>
    tableIn(importFromDrawio(exportToDrawio([diagram], new Map([['d', [t]]]))).elements);

  it.each(['all', 'rows', 'columns', 'outline', 'none'] as const)(
    'come back with the lines they had: %s',
    (lines) => {
      const got = andBack({ ...table, lines });
      expect([got.lines ?? 'all', got.strokeWidth]).toEqual([lines, 1]);
      // (A turned one's cells draw them)
      expect(andBack({ ...table, lines, angle: 0.5 }).lines ?? 'all').toBe(lines);
    },
  );

  it('come back striped, and with every row of titles', () => {
    const bold = (text: string) => ({ text, runs: [{ text, bold: true }] });
    const many = {
      ...table,
      height: 200,
      striped: true,
      rows: {
        w: { at: -1, size: 36, header: true },
        ...table.rows,
        zz: { at: 3, size: 40 },
      },
      cells: { ...table.cells, 'w:a': bold('What'), 'w:b': bold('Who') },
    } as TableElement;
    const got = andBack(many);
    expect(got.striped).toBe(true);
    expect(tableLayout(got).rows.map((r) => r.header)).toEqual([true, true, false, false, false]);
    expect(Object.values(got.cells).filter((c) => c.backgroundColor)).toHaveLength(1);
    expect(andBack(table).striped).toBeUndefined();
  });

  it('keep the connectors that end on them', () => {
    const arrow = back.elements.find((el) => el.type === 'arrow') as LinearElement;
    expect(arrow.endBinding).toEqual({ elementId: tableIn(back.elements).id, gap: 5 });
  });

  it('open in draw.io as its own tables, link and all', () => {
    const linked = { ...table, link: 'https://wiki.example/' } as TableElement;
    const xml = exportToDrawio([diagram], new Map([['d', [linked]]]));
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    const styled = (shape: string) =>
      [...doc.querySelectorAll('mxCell')].filter((c) =>
        c.getAttribute('style')?.includes(`shape=${shape};`),
      );
    expect(styled('table')).toHaveLength(1);
    expect(styled('table')[0].parentElement?.getAttribute('link')).toBe('https://wiki.example/');
    expect(styled('tableRow').map((r) => r.getAttribute('parent'))).toEqual(['t', 't', 't']);
    expect(styled('partialRectangle')).toHaveLength(6);
    expect(tableIn(importFromDrawio(xml).elements).link).toBe('https://wiki.example/');
  });

  it('read an entity’s: its name along the top, connectors on its rows', () => {
    const entity = (id: string, name: string, x: number) => `
      <mxCell id="${id}" value="${name}" style="shape=table;startSize=30;container=1;collapsible=1;childLayout=tableLayout;fixedRows=1;rowLines=0;fontStyle=1;align=center;resizeLast=1;fillColor=#dae8fc;strokeColor=#6c8ebf;" vertex="1" parent="1"><mxGeometry x="${x}" y="50" width="180" height="90" as="geometry"/></mxCell>
      <mxCell id="${id}-r1" value="" style="shape=tableRow;horizontal=0;startSize=0;fillColor=none;" vertex="1" parent="${id}"><mxGeometry y="30" width="180" height="30" as="geometry"/></mxCell>
      <mxCell id="${id}-c1" value="PK" style="shape=partialRectangle;fillColor=none;" vertex="1" parent="${id}-r1"><mxGeometry width="30" height="30" as="geometry"/></mxCell>
      <mxCell id="${id}-c2" value="id" style="shape=partialRectangle;fillColor=none;align=left;" vertex="1" parent="${id}-r1"><mxGeometry x="30" width="150" height="30" as="geometry"/></mxCell>
      <mxCell id="${id}-r2" value="" style="shape=tableRow;horizontal=0;startSize=0;fillColor=none;" vertex="1" parent="${id}"><mxGeometry y="60" width="180" height="30" as="geometry"/></mxCell>
      <mxCell id="${id}-c3" value="FK" style="shape=partialRectangle;fillColor=none;" vertex="1" parent="${id}-r2"><mxGeometry width="30" height="30" as="geometry"/></mxCell>
      <mxCell id="${id}-c4" value="customer_id" style="shape=partialRectangle;fillColor=none;align=left;" vertex="1" parent="${id}-r2"><mxGeometry x="30" width="150" height="30" as="geometry"/></mxCell>`;
    const { elements: got } = drawio(
      entity('orders', 'Orders', 40) +
        entity('customers', 'Customers', 400) +
        '<mxCell id="fk" style="edgeStyle=entityRelationEdgeStyle;" edge="1" parent="1" source="orders-r2" target="customers-r1"><mxGeometry relative="1" as="geometry"/></mxCell>',
    );
    const [orders, customers] = got.filter((el) => el.type === 'table') as TableElement[];
    expect(tableWords(orders)).toEqual([
      ['Orders', ''],
      ['PK', 'id'],
      ['FK', 'customer_id'],
    ]);
    expect(orders).toMatchObject({ x: 40, y: 50, width: 180, height: 90, strokeColor: '#6c8ebf' });
    expect(hasHeader(orders, 'row')).toBe(true);
    const { rows, columns } = tableLayout(orders);
    expect(cellFill(orders, { row: rows[0].id, column: columns[0].id })).toBe('#dae8fc');
    // Its name is one cell, all the way across
    expect(cellBox(orders, { row: rows[0].id, column: columns[1].id })?.width).toBe(180);
    expect(cellFill(orders, { row: rows[1].id, column: columns[0].id })).toBe('#ffffff');
    expect(textRuns(writtenCells(orders)[0].text)).toEqual([{ text: 'Orders', bold: true }]);
    const edge = got.find((el) => el.type === 'arrow') as LinearElement;
    expect(edge.startBinding).toEqual({
      elementId: orders.id,
      gap: 0,
      anchor: [1, 0.8333],
      track: { axis: 'row', id: rows[2].id, along: 0.5 },
    });
    expect(edge.endBinding).toMatchObject({
      elementId: customers.id,
      anchor: [0, 0.5],
      track: { axis: 'row', id: tableLayout(customers).rows[1].id },
    });
    expect(got).toHaveLength(3);
  });

  it('keep a row that points to another of theirs, both ways', () => {
    const [, first, last] = tableLayout(table).rows;
    const end = (row: string, y: number) =>
      ({ elementId: 't', gap: 4, anchor: [0, y], track: { axis: 'row', id: row, along: 0.5 } }) as LinearElement['startBinding']; // prettier-ignore
    const own = {
      ...table,
      id: 'own',
      type: 'arrow',
      x: table.x,
      y: table.y,
      boundElements: [],
      points: [[0, 0], [0, -10]], // prettier-ignore
      routingMode: 'elbow',
      startArrowhead: 'none',
      endArrowhead: 'arrow',
      startBinding: end(last.id, 0.9),
      endBinding: end(first.id, 0.5),
    } as unknown as LinearElement;
    const { elements: back } = importFromDrawio(
      exportToDrawio([diagram], new Map([['d', [table, own]]])),
    );
    const rows = tableLayout(tableIn(back)).rows;
    const { startBinding, endBinding, routingMode } = back.find((el) => el.type === 'arrow') as LinearElement; // prettier-ignore
    expect(startBinding).toMatchObject({ track: { id: rows[2].id } });
    expect(endBinding).toMatchObject({ track: { id: rows[1].id } });
    expect([startBinding!.anchor![0], endBinding!.anchor![0]]).toEqual([0, 0]);
    expect(startBinding!.elementId).toBe(endBinding!.elementId);
    expect(routingMode).toBe('elbow');
  });

  it('keep merged cells, both ways, as draw.io has them', () => {
    // "Checkout" over two rows; a note under both columns
    const cells = {
      'x:a': { text: 'Service' },
      'x:b': { text: 'Owner' },
      'y:a': { text: 'Checkout', to: 'z:a' },
      'y:b': { text: 'Payments' },
      'z:b': { text: 'Risk' },
      'w:a': { text: 'On call: ask in the channel', to: 'w:b' },
    };
    const rows = { ...table.rows, w: { at: 3, size: 40 } };
    const merged = { ...table, rows, cells, height: 164 } as unknown as TableElement;
    const xml = exportToDrawio([diagram], new Map([['d', [merged]]]));
    const cellIn = (id: string) => new RegExp(`<mxCell id="t-${id}"[^>]*>`).exec(xml)![0];
    expect(cellIn('y-a')).toContain('rowspan=2');
    expect(cellIn('w-a')).toContain('colspan=2');
    expect(cellIn('z-a')).toContain('visible="0"');
    expect(cellIn('w-b')).toContain('visible="0"');
    expect(xml).toContain('<mxRectangle width="120" height="40" as="alternateBounds" />');

    const back = tableIn(importFromDrawio(xml).elements)!;
    expect(tableWords(back)).toEqual(tableWords(merged));
    expect([back.width, back.height]).toEqual([300, 164]);
    const tracks = tableLayout(back);
    const at = (r: number, c: number) => ({ row: tracks.rows[r].id, column: tracks.columns[c].id });
    expect(cellBox(back, at(2, 0))).toEqual({ x: 0, y: 40, width: 120, height: 84 });
    expect(cellBox(back, at(3, 1))).toEqual({ x: 0, y: 124, width: 300, height: 40 });
  });

  it('are one box in Excalidraw and Miro, and once in Mermaid, when merged', () => {
    const cells = { 'x:a': { text: 'Who does what', to: 'x:b' }, 'y:a': { text: 'Checkout' } };
    const merged = { ...table, cells } as unknown as TableElement;
    const boxes = tableAsBoxes(merged).filter((el) => el.type === 'rectangle');
    // The table itself, one title, and four cells
    expect(boxes).toHaveLength(6);
    expect(boxes[1]).toMatchObject({ x: 400, y: 100, width: 300, height: 40 });
    expect(exportToMermaid('d', new Map([['d', [merged]]]))).toContain(
      '"Who does what<br>Checkout | <br> | "',
    );
  });

  it('keep connectors at the rows and columns they’re at, both ways', () => {
    const at = (id: string, x: number, y: number, end: LinearElement['endBinding']) => ({
      ...elements[2],
      id,
      x,
      y,
      endBinding: end,
    });
    const spot = (anchor: [number, number], track: object) =>
      ({ elementId: 't', gap: 0, anchor, track }) as LinearElement['endBinding'];
    const cells = { ...table.cells, 'y:b': { text: 'Both', to: 'z:b' } };
    const xml = exportToDrawio(
      [diagram],
      new Map([
        [
          'd',
          [
            elements[0],
            { ...table, cells },
            at('row', 0, 0, spot([0, 0.4839], { axis: 'row', id: 'y', along: 0.5 })),
            at('merged', 0, 0, spot([1, 0.4919], { axis: 'row', id: 'y', along: 0.25 })),
            at('column', 0, 0, spot([0.7, 0], { axis: 'column', id: 'b', along: 0.5 })),
          ] as unknown as MavisElement[],
        ],
      ]),
    );
    const targetOf = (id: string) => new RegExp(`<mxCell id="${id}"[^>]*>`).exec(xml)![0];
    expect(targetOf('row')).toMatch(/entryX=0;entryY=0.5;.*target="t-y"/);
    expect(targetOf('merged')).toMatch(/entryX=1;entryY=0.25;.*target="t-y-b"/);
    expect(targetOf('column')).toMatch(/entryX=0.5;entryY=0;.*target="t-x-b"/);

    const got = importFromDrawio(xml).elements;
    const { rows, columns } = tableLayout(tableIn(got)!);
    const ends = got.filter((el) => el.type === 'arrow') as LinearElement[];
    expect(ends.map((el) => el.endBinding?.track)).toEqual([
      { axis: 'row', id: rows[1].id, along: 0.5 },
      { axis: 'row', id: rows[1].id, along: 0.25 },
      { axis: 'column', id: columns[1].id, along: 0.5 },
    ]);
    expect(ends[2].endBinding?.anchor).toEqual([0.7, 0]);
  });

  it('hold the shapes in their cells, both ways', () => {
    const shape = (id: string, x: number, y: number, more: object = {}) =>
      ({
        ...base,
        id,
        type: 'rectangle',
        x,
        y,
        width: 60,
        height: 24,
        ...more,
      }) as unknown as MavisElement;
    const xml = exportToDrawio(
      [diagram],
      new Map([
        [
          'd',
          [
            shape('frame', 380, 60, { type: 'frame', name: 'All', width: 340, height: 200 }),
            table as unknown as MavisElement,
            // In "Payments", in "Search", and beside the table
            shape('note', 530, 148, { stencil: 'sticky-note' }),
            shape('group', 410, 190, { type: 'ellipse' }),
            shape('out', 800, 148),
          ],
        ],
      ]),
    );
    const cellOf = (id: string) =>
      new RegExp(`<mxCell id="${id}"[^>]*parent="([^"]+)">\\s*<mxGeometry x="([^"]+)" y="([^"]+)"`)
        .exec(xml)!
        .slice(1);
    expect(cellOf('t')).toEqual(['frame', '20', '40']);
    expect(cellOf('note')).toEqual(['t-y-b', '10', '8']);
    expect(cellOf('group')).toEqual(['t-z-a', '10', '10']);
    expect(cellOf('out')).toEqual(['1', '800', '148']);
    expect(/<mxCell id="t-y-b"[^>]*>/.exec(xml)![0]).toContain('container=1');
    expect(/<mxCell id="t-y-a"[^>]*>/.exec(xml)![0]).not.toContain('container=1');

    const got = importFromDrawio(xml).elements;
    const read = tableIn(got)!;
    expect(tableWords(read)).toEqual(tableWords(table));
    const { rows, columns } = tableLayout(read);
    expect(shapesInCells(read, got).map(({ cell, x, y }) => ({ ...cell, x, y }))).toEqual([
      { row: rows[1].id, column: columns[1].id, x: 10, y: 8 },
      { row: rows[2].id, column: columns[0].id, x: 10, y: 10 },
    ]);
  });

  it('turn as draw.io turns one, with what’s in it, both ways', () => {
    const angle = Math.PI / 6;
    const cells = { ...table.cells, 'y:b': { text: 'Both', to: 'z:b' } };
    const turned = { ...table, cells, angle };
    const note = {
      ...base,
      id: 'note',
      type: 'rectangle',
      ...placedOn(turned, { x: 10, y: 50, width: 60, height: 24 }),
      angle,
    } as unknown as MavisElement;
    const arrow = {
      ...elements[2],
      endBinding: {
        elementId: 't',
        gap: 0,
        anchor: [0, 0.4839],
        track: { axis: 'row', id: 'y', along: 0.5 },
      },
    } as MavisElement;
    const xml = exportToDrawio(
      [diagram],
      new Map([['d', [elements[0], turned as MavisElement, note, arrow]]]),
    );
    const cellOf = (id: string) => {
      const [, style, x, y] = new RegExp(
        `<mxCell id="${id}" value="[^"]*" style="([^"]*)"[^>]*>\\s*<mxGeometry x="([^"]+)" y="([^"]+)"`,
      ).exec(xml)!;
      return { style, x: Number(x), y: Number(y) };
    };
    // Every part is turned, and its middle has gone round that of what it's in
    for (const id of ['t', 't-x', 't-y-a', 'note']) {
      expect(cellOf(id).style).toContain('rotation=30;');
    }
    const row = cellOf('t-x');
    const middle = onCanvas(turned, { x: 150, y: 20 });
    expect(row.x + 150).toBeCloseTo(middle.x - turned.x, 1);
    expect(row.y + 20).toBeCloseTo(middle.y - turned.y, 1);
    // (draw.io would have the lines upright: they're the cells' own)
    expect(cellOf('t').style).toContain('rowLines=0;columnLines=0;');
    expect(cellOf('t-x-a').style).toMatch(/bottom=1;right=1;/);
    expect(cellOf('t-y-b').style).toMatch(/bottom=0;right=0;/);

    const got = importFromDrawio(xml).elements;
    const read = tableIn(got)!;
    expect(read.angle).toBeCloseTo(angle, 6);
    expect([read.x, read.y, read.width, read.height]).toEqual([400, 100, 300, 124]);
    expect(tableWords(read)).toEqual(tableWords(turned));
    const { rows, columns } = tableLayout(read);
    const [held] = shapesInCells(read, got);
    expect(held.cell).toEqual({ row: rows[1].id, column: columns[0].id });
    expect([held.x, held.y].map(Math.round)).toEqual([10, 10]);
    const end = (got.find((el) => el.type === 'arrow') as LinearElement).endBinding;
    expect(end?.track).toEqual({ axis: 'row', id: rows[1].id, along: 0.5 });
    expect(end?.anchor?.[1]).toBeCloseTo(0.4839, 3);
  });

  it('stay upright when only their edge is turned, as they’re drawn there', () => {
    const { elements: got } = drawio(`
      <mxCell id="t" value="" style="shape=table;startSize=0;rotation=20;" vertex="1" parent="1"><mxGeometry width="200" height="40" as="geometry"/></mxCell>
      <mxCell id="r" value="" style="shape=tableRow;" vertex="1" parent="t"><mxGeometry width="200" height="40" as="geometry"/></mxCell>
      <mxCell id="a" value="One" style="" vertex="1" parent="r"><mxGeometry width="100" height="40" as="geometry"/></mxCell>
      <mxCell id="b" value="Two" style="" vertex="1" parent="r"><mxGeometry x="100" width="100" height="40" as="geometry"/></mxCell>`);
    expect(tableIn(got)).toMatchObject({ angle: 0, width: 200 });
    expect(tableWords(tableIn(got))).toEqual([['One', 'Two']]);
  });

  it('leave a flowchart drawn in lanes as shapes', () => {
    const { elements: got } = drawio(`
      <mxCell id="t" value="" style="shape=table;startSize=0;childLayout=tableLayout;" vertex="1" parent="1"><mxGeometry width="300" height="100" as="geometry"/></mxCell>
      <mxCell id="r" value="Sales" style="shape=tableRow;horizontal=0;startSize=40;" vertex="1" parent="t"><mxGeometry width="300" height="100" as="geometry"/></mxCell>
      <mxCell id="c" value="" style="swimlane;startSize=0;" vertex="1" parent="r"><mxGeometry x="40" width="260" height="100" as="geometry"/></mxCell>
      <mxCell id="s" value="Call" style="rounded=1;" vertex="1" parent="c"><mxGeometry x="20" y="20" width="80" height="40" as="geometry"/></mxCell>`);
    expect(tableIn(got)).toBeUndefined();
    expect(got.some((el) => el.type === 'text' && el.text === 'Call')).toBe(true);
  });
});

describe('tables written in the label of a draw.io box', () => {
  const box = (label: string, style: string, size = [180, 90], id = 't') =>
    `<mxCell id="${id}" value="${label.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}" style="${style}" vertex="1" parent="1"><mxGeometry x="40" y="60" width="${size[0]}" height="${size[1]}" as="geometry"/></mxCell>`;
  const entity = box(
    '<div style="box-sizing:border-box;width:100%;background:#e4e4e4;padding:2px;">Order</div>' +
      '<table style="width:100%;font-size:1em;" cellpadding="2" cellspacing="0">' +
      '<tr><td>PK</td><td><b>id</b></td></tr>' +
      '<tr><td>FK</td><td><font color="#cc0000">customer_id</font></td></tr>' +
      '<tr><td></td><td>placed_at</td></tr></table>',
    'verticalAlign=top;align=left;overflow=fill;html=1;whiteSpace=wrap;fillColor=#dae8fc;',
  );
  const words = (t: TableElement) => tableWords(t).map((row) => row.join('|'));
  const alone = (label: string, style = 'html=1;whiteSpace=wrap;', size?: [number, number]) =>
    drawio(box(label, style, size)).elements;

  it('come in as tables: an entity, its name along the top', () => {
    const got = tableIn(drawio(entity).elements);
    expect(got).toMatchObject({ x: 40, y: 60, width: 180, height: 90, fontSize: 12 });
    expect(got).toMatchObject({ strokeColor: '#000000', strokeWidth: 1, lines: 'outline' });
    expect(got.backgroundColor).toBe('#dae8fc');
    expect(words(got)[0]).toContain('Order');
    expect(words(got).slice(1)).toEqual(['PK|id', 'FK|customer_id', '|placed_at']);
    const { rows, columns } = tableLayout(got);
    expect(rows.map((r) => r.header)).toEqual([true, false, false, false]);
    expect(firstCell(got, { row: rows[0].id, column: columns[1].id }).column).toBe(columns[0].id);
    expect(cellFill(got, { row: rows[0].id, column: columns[0].id })).toBe('#e4e4e4');
    expect(got.cells[cellKey(rows[1].id, columns[1].id)].runs).toEqual([
      { text: 'id', bold: true },
    ]);
    // (Its keys take no more room than they need, but don't break)
    expect(columns[0].size).toBeGreaterThan(30);
    expect(columns[0].size).toBeLessThan(columns[1].size / 2);
    // Closer together than words in ours usually are
    expect(got.compact).toBe(true);
  });

  it('have the connectors pinned beside their rows at those rows', () => {
    const edge = (exit: string) =>
      `<mxCell id="e" style="edgeStyle=entityRelationEdgeStyle;${exit}" edge="1" parent="1" source="t" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>`;
    const other = box('Customer', 'html=1;', [100, 60], 'b');
    const start = (exit: string) =>
      (
        drawio(edge(exit) + entity + other).elements.find(
          (el) => el.type === 'arrow',
        ) as LinearElement
      ).startBinding;
    // The rows are at its top there: the third is 0.4–0.6 down, not in its last quarter
    expect(start('exitX=1;exitY=0.5;')?.track).toEqual({ axis: 'row', id: 'r2', along: 0.5 });
    expect(start('exitX=0;exitY=0.1;')).toMatchObject({ anchor: [0, 0.125], track: { id: 'r0' } });
    expect(start('exitX=0.3;exitY=1;')?.track).toBeUndefined();
    expect(start('')?.track).toBeUndefined();
    const arrow = drawio(edge('') + entity + other).elements.find((el) => el.type === 'arrow');
    expect((arrow as LinearElement).routingMode).toBe('elbow');
  });

  it('keep their colours, titles, lines and merged cells', () => {
    const [got] = alone(
      '<table border="1" style="width:100%;height:100%;">' +
        '<tr style="background-color:#A7C942;color:#ffffff;"><th align="left">One</th><th>Two</th></tr>' +
        '<tr><td colspan="2" style="text-align:right">both</td></tr>' +
        '<tr><td rowspan="2">tall</td><td>a</td></tr><tr><td bgcolor="#ffe6cc"><i>b</i></td></tr></table>',
      'text;html=1;strokeColor=#c0c0c0;fillColor=none;overflow=fill;link=x;',
      [200, 160],
    ) as [TableElement];
    expect(got).toMatchObject({ type: 'table', strokeColor: '#c0c0c0', fillStyle: 'none' });
    expect(got.lines).toBeUndefined();
    expect(got.compact).toBeUndefined();
    const at = (r: number, c: number) => got.cells[`r${r}:c${c}`];
    expect(at(0, 0)).toMatchObject({ backgroundColor: '#a7c942', strokeColor: '#ffffff' });
    expect([at(0, 0).textAlign, at(0, 1).textAlign]).toEqual([undefined, 'center']);
    expect(at(0, 1).runs).toEqual([{ text: 'Two', bold: true }]);
    expect(got.rows.r0.header).toBe(true);
    expect(at(1, 0)).toMatchObject({ text: 'both', textAlign: 'right', to: 'r1:c1' });
    expect(at(2, 0)).toMatchObject({ text: 'tall', to: 'r3:c0' });
    expect(at(3, 1)).toMatchObject({ backgroundColor: '#ffe6cc' });
    expect(tableLayout(got).rows.map((r) => r.size)).toEqual([40, 40, 40, 40]);
  });

  it('say their words where the box has them, and turn with it', () => {
    const plain = '<table><tr><td>one</td><td>two</td></tr></table>';
    const [middle] = alone(plain, 'rounded=1;html=1;rotation=90;') as [TableElement];
    expect(middle.cells['r0:c0'].textAlign).toBe('center');
    expect(middle.angle).toBeCloseTo(Math.PI / 2);
    // (One of draw.io's texts starts at the left)
    const [text] = alone(plain, 'text;html=1;') as [TableElement];
    expect(text.cells['r0:c0'].textAlign).toBeUndefined();
    expect(text).toMatchObject({ lines: 'none', fillStyle: 'none' });
  });

  it.each([
    ['one cell', '<table><tr><td>just words</td></tr></table>', 'html=1;'],
    ['words below', '<table><tr><td>a</td><td>b</td></tr></table>and more', 'html=1;'],
    ['a picture', '<table><tr><td><img src="x.png"></td><td>b</td></tr></table>', 'html=1;'],
    ['two tables', '<table><tr><td>a</td><td>b</td></tr></table>'.repeat(2), 'html=1;'],
    ['a shape of its own', '<table><tr><td>a</td><td>b</td></tr></table>', 'ellipse;html=1;'],
    ['not HTML', '<table><tr><td>a</td><td>b</td></tr></table>', 'rounded=0;'],
  ])('stay a label: %s', (_, label, style) => {
    const got = alone(label, style);
    expect(got.map((el) => el.type)).toEqual([
      style.includes('ellipse') ? 'ellipse' : 'rectangle',
      'text',
    ]);
  });

  it('draw words as draw.io does when a cell doesn’t say how', () => {
    const got = drawio(
      box('Box', 'html=1;', [100, 60], 'a') + box('Note', 'text;html=1;', [100, 60], 'b'),
    ).elements;
    const [shape, label, text] = got;
    expect(shape.strokeWidth).toBe(1);
    expect(label).toMatchObject({ fontSize: 12, textAlign: 'center', verticalAlign: 'middle' });
    expect(text).toMatchObject({ fontSize: 12, textAlign: 'left', verticalAlign: 'top' });
  });

  it('are compact again when a compact one comes back', () => {
    const small = { ...table, ...spacedTable(table, true) } as TableElement;
    const out = exportToDrawio([diagram], new Map([['d', [small]]]));
    expect(out).toContain('spacingLeft=6');
    const got = tableIn(importFromDrawio(out).elements);
    expect([got.compact, got.height]).toEqual([true, small.height]);
  });
});

describe('tables in apps without them', () => {
  it('go to Excalidraw as a group of boxes with their words', () => {
    const file = exportToExcalidraw(elements);
    const [group] = file.elements.find((el) => el.id === 't')!.groupIds;
    const parts = file.elements.filter((el) => el.groupIds.includes(group));
    expect(parts.filter((el) => el.type === 'rectangle')).toHaveLength(7);
    expect(parts.filter((el) => el.type === 'text').map((el) => el.originalText)).toEqual([
      'Service',
      'Owner',
      'Checkout',
      'Payments <b> & Risk',
      'Search',
    ]);
    // Words belong to a box that knows them, and are in it
    for (const text of parts.filter((el) => el.type === 'text')) {
      const box = file.elements.find((el) => el.id === text.containerId)!;
      expect(box.boundElements).toEqual([{ id: text.id, type: 'text' }]);
      expect(text.y).toBeGreaterThanOrEqual(box.y);
      expect(text.y + text.height).toBeLessThanOrEqual(box.y + box.height);
    }
    const arrow = file.elements.find((el) => el.type === 'arrow');
    expect(arrow?.endBinding).toMatchObject({ elementId: 't' });
    expect(new Set(file.elements.map((el) => el.id)).size).toBe(file.elements.length);
  });

  it('have their words on the lines they wrap onto, as Excalidraw draws them', () => {
    const cells = {
      'y:a': { text: 'Takes the order and charges' },
      'x:a': { text: 'Takes the order' },
    };
    const rows = { ...table.rows, y: { at: 1, size: 76 } };
    const { elements: got } = exportToExcalidraw([{ ...table, cells, rows, height: 160 }]);
    // (Room for one line: it's on one, whatever its width is guessed to be)
    expect(got.filter((el) => el.type === 'text').map((el) => el.text)).toEqual([
      'Takes the order',
      'Takes the\norder and\ncharges',
    ]);
  });

  it('have every box turned about the table’s middle, when it’s turned', () => {
    const turned = { ...table, angle: Math.PI / 6 };
    const boxes = tableAsBoxes(turned);
    expect(new Set(boxes.map((el) => el.angle))).toEqual(new Set([Math.PI / 6]));
    const cell = boxes.find((el) => el.id === 't-y-b')!;
    const at = cellBox(turned, { row: 'y', column: 'b' })!;
    const middle = onCanvas(turned, { x: at.x + at.width / 2, y: at.y + at.height / 2 });
    expect(cell.x + cell.width / 2).toBeCloseTo(middle.x, 6);
    expect(cell.y + cell.height / 2).toBeCloseTo(middle.y, 6);
    // One line of words: in the middle of its cell, turned with it
    const words = boxes.find((el) => el.id === 't-y-b-text')!;
    expect(words.x + words.width / 2).toBeCloseTo(middle.x, 6);
    expect(words.y + words.height / 2).toBeCloseTo(middle.y, 6);
  });

  it('have only the lines the table has', () => {
    const lined = (lines: TableElement['lines']) => tableAsBoxes({ ...table, lines });
    const edges = (els: MavisElement[]) =>
      els.filter((el) => el.type === 'rectangle' && el.strokeColor !== 'transparent').length;
    const loose = (els: MavisElement[]) => els.filter((el) => el.type === 'line');
    expect([edges(lined('all')), loose(lined('all')).length]).toEqual([7, 0]);
    // (Its own edge, and a line under each row but the last)
    expect([edges(lined('rows')), loose(lined('rows')).length]).toEqual([1, 2]);
    expect(loose(lined('rows'))[0]).toMatchObject({ x: 400, y: 140, width: 300, height: 0 });
    expect([edges(lined('none')), loose(lined('none')).length]).toEqual([0, 0]);
    // Miro has no line that joins nothing: its boxes have their edges
    const { items } = exportToMiro([{ ...table, lines: 'rows' }]);
    expect(items.every((i) => i.type === 'shape' && i.style.borderOpacity === '1.0')).toBe(true);
    const bare = exportToMiro([{ ...table, lines: 'none' }]).items;
    expect(bare.every((i) => i.type === 'shape' && i.style.borderOpacity === '0.0')).toBe(true);
  });

  it('go to Miro as a box for every cell', () => {
    const { items } = exportToMiro(elements);
    const shapes = items.filter((i) => i.type === 'shape');
    expect(shapes).toHaveLength(8);
    expect(JSON.stringify(shapes)).toContain('<strong>Service</strong>');
    expect(JSON.stringify(shapes)).toContain('Payments &lt;b&gt; &amp; Risk');
  });

  it('go to Mermaid as a box with a line for each row', () => {
    const text = exportToMermaid('d', new Map([['d', elements]]));
    const { nodes, edges } = parseMermaidFlowchart(text);
    const node = [...nodes.values()].find((n) => n.className === 'table')!;
    expect(node.label.split('\n')).toEqual([
      'Service | Owner',
      'Checkout | Payments <b> & Risk',
      'Search |',
    ]);
    expect(edges).toEqual([expect.objectContaining({ to: node.id })]);
  });
});
