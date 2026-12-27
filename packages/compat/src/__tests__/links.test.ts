// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import type { Diagram, MavisElement } from '@mavisdraw/types';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';
import { exportToExcalidraw } from '../excalidraw/export';
import { importFromExcalidraw } from '../excalidraw/import';
import { exportToMermaid } from '../mermaid/export';
import { parseMermaidFlowchart } from '../mermaid/parse';

const URL_ = 'https://acme.com/runbook?a=1&b=2';

const el = (id: string, type: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    type,
    x: 0,
    y: 0,
    width: 160,
    height: 80,
    diagramId: 'd',
    angle: 0,
    opacity: 100,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'none',
    strokeWidth: 1,
    strokeStyle: 'solid',
    roughness: 0,
    seed: 1,
    layerId: 'default',
    groupIds: [],
    isLocked: false,
    isDeleted: false,
    boundElements: [],
    version: 1,
    updatedAt: 1,
    ...extra,
  }) as unknown as MavisElement;
const box = (id: string, name: string, link?: string) => [
  el(id, 'rectangle', {
    roundness: 8,
    boundElements: [{ id: `${id}-t`, type: 'text' }],
    ...(link ? { link } : {}),
  }),
  el(`${id}-t`, 'text', { containerId: id, text: name, fontSize: 16 }),
];
const diagram = (id: string, title: string) =>
  ({ id, title, gridSize: 20, viewBackgroundColor: '#ffffff', parentDiagramId: null }) as Diagram;

describe('links in draw.io files', () => {
  const pages = [diagram('d', 'Shop'), diagram('p', 'Payments')];
  const roundTrip = (elements: MavisElement[]) => {
    const xml = exportToDrawio(pages, new Map([['d', elements]]));
    return { xml, ...importFromDrawio(xml) };
  };

  it('are kept both ways, with the shape and its words', () => {
    const { xml, elements } = roundTrip([
      ...box('a', 'API & "co"', URL_),
      el('n', 'text', { containerId: null, text: 'Docs', fontSize: 16, link: 'https://docs.dev/' }),
      el('f', 'frame', { name: 'Team', link: 'https://team.dev/', width: 900, height: 900 }),
    ]);
    expect(xml).toContain('link="https://acme.com/runbook?a=1&amp;b=2"');
    expect(elements.find((e) => e.type === 'rectangle')).toMatchObject({ link: URL_, width: 160 });
    expect(elements.find((e) => e.type === 'frame')).toMatchObject({
      link: 'https://team.dev/',
      name: 'Team',
    });
    const texts = elements.filter((e) => e.type === 'text') as Array<
      MavisElement & { text: string }
    >;
    expect(texts.find((t) => t.text === 'Docs')?.link).toBe('https://docs.dev/');
    expect(texts.map((t) => t.text)).toContain('API & "co"');
  });

  it('to another page stay links: the shape is not a nested system', () => {
    const { diagrams, elements } = roundTrip(box('a', 'API', 'diagram:p'));
    const payments = diagrams.find((d) => d.title === 'Payments')!;
    expect(elements.some((e) => e.type === 'portal')).toBe(false);
    expect(elements.find((e) => e.type === 'rectangle')?.link).toBe(`diagram:${payments.id}`);
  });

  it('to a shape open its page and pick it, on whichever page it is', () => {
    const arrow = el('e', 'arrow', {
      points: [
        [0, 0],
        [100, 0],
      ],
      startBinding: { elementId: 'a', focus: 0, gap: 0 },
      endBinding: { elementId: 'b', focus: 0, gap: 0 },
      startArrowhead: 'none',
      endArrowhead: 'arrow',
      routingMode: 'straight',
      link: 'diagram:d#b',
    });
    const ledger = box('l', 'Ledger').map((e) => ({ ...e, diagramId: 'p' }) as MavisElement);
    const here = [...box('a', 'API', 'diagram:p#l'), ...box('b', 'DB', URL_), arrow];
    const xml = exportToDrawio(
      pages,
      new Map([
        ['d', here],
        ['p', ledger],
      ]),
    );
    expect(xml.replace(/&quot;/g, '"')).toContain(
      'link="data:action/json,{"actions":[{"open":"data:page/id,p"},{"select":{"cells":["l"]}}]}"',
    );
    const { diagrams, elements } = importFromDrawio(xml);
    const [shop, payments] = ['Shop', 'Payments'].map(
      (t) => diagrams.find((d) => d.title === t)!.id,
    );
    const [api, db, books] = elements.filter((e) => e.type === 'rectangle');
    expect(books.diagramId).toBe(payments);
    expect(api.link).toBe(`diagram:${payments}#${books.id}`);
    expect(elements.find((e) => e.type === 'arrow')).toMatchObject({
      link: `diagram:${shop}#${db.id}`,
      startBinding: { elementId: api.id },
      endBinding: { elementId: db.id },
    });
  });

  it('made in draw.io as actions go to the page or shape they show', () => {
    const { xml } = roundTrip([...box('a', 'API', URL_), ...box('b', 'DB')]);
    const linkFrom = (actions: string) => {
      const file = importFromDrawio(
        xml.replace(
          /link="https[^"]*"/,
          `link="data:action/json,${actions.replace(/"/g, '&quot;')}"`,
        ),
      );
      const [api, db] = file.elements.filter((e) => e.type === 'rectangle');
      return api.link
        ?.replace(db.id, 'DB')
        .replace(/:[^#]+/, (id) => (id === `:${file.diagrams[0].id}` ? ':Shop' : ':Payments'));
    };
    expect(linkFrom('{"actions":[{"highlight":{"cells":["b"]}}]}')).toBe('diagram:Shop#DB');
    expect(linkFrom('{"actions":[{"open":"data:page/id,p"}]}')).toBe('diagram:Payments');
    expect(linkFrom('{"actions":[{"toggle":{"cells":["b"]}}]}')).toBeUndefined();
    expect(linkFrom('{"actions":[null,{"select":null},7]}')).toBeUndefined();
    expect(linkFrom('{"actions":')).toBeUndefined();
  });

  it('leave the shapes stacked as they were', () => {
    const { elements } = roundTrip([...box('a', 'Under', URL_), ...box('b', 'Over')]);
    expect(elements.filter((e) => e.type === 'rectangle').map((e) => e.link)).toEqual([
      URL_,
      undefined,
    ]);
  });

  it('that would run script are left out, both ways', () => {
    expect(roundTrip(box('a', 'API', 'javascript:alert(1)')).xml).not.toContain('javascript');
    const { xml } = roundTrip(box('a', 'API', URL_));
    const bad = importFromDrawio(xml.replace(/link="https[^"]*"/, 'link="javascript:alert(1)"'));
    expect(bad.elements.every((e) => e.link === undefined)).toBe(true);
  });
});

describe('links in Excalidraw files', () => {
  it('to pages are kept both ways; to diagrams mean nothing there', () => {
    const file = exportToExcalidraw([...box('a', 'API', URL_), ...box('b', 'DB', 'diagram:p')]);
    expect(file.elements.map((e) => e.link)).toEqual([URL_, null, null, null]);
    const { elements } = importFromExcalidraw(file);
    expect(elements.map((e) => e.link)).toEqual([URL_, undefined, undefined, undefined]);
  });
});

describe('links in Mermaid', () => {
  it('are click lines, read back onto their node', () => {
    const text = exportToMermaid('d', new Map([['d', box('a', 'API', URL_)]]));
    expect(text).toContain(`click api href "${URL_}" _blank`);
    expect(parseMermaidFlowchart(text).nodes.get('api')?.link).toBe(URL_);
  });

  it('are read as people write them; anything else a click does is ignored', () => {
    const { nodes } = parseMermaidFlowchart(
      [
        'flowchart LR',
        '  click a "https://a.dev/;x" "Tip" _blank',
        '  a --> b --> c',
        '  click b callback "Tip"',
        '  click c href "javascript:alert(1)"',
      ].join('\n'),
    );
    expect(nodes.get('a')?.link).toBe('https://a.dev/;x');
    expect(nodes.size).toBe(3);
    expect(nodes.get('b')?.link).toBeUndefined();
    expect(nodes.get('c')?.link).toBeUndefined();
  });
});
