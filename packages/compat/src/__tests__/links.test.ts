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
