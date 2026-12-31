// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import type { Diagram, MavisElement, RectangleElement } from '@mavisdraw/types';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';
import { exportToExcalidraw } from '../excalidraw/export';
import { exportToMermaid } from '../mermaid/export';
import { parseMermaid } from '../mermaid';
import { exportToMiro } from '../miro/export';

const base = {
  diagramId: 'd',
  angle: 0,
  opacity: 100,
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'none' as const,
  strokeWidth: 2,
  strokeStyle: 'solid' as const,
  roughness: 0,
  seed: 1,
  layerId: 'default',
  groupIds: [],
  isLocked: false,
  isDeleted: false,
  boundElements: [] as { id: string; type: string }[],
  version: 1,
  updatedAt: 1,
};
const label = (id: string, containerId: string, text: string) =>
  ({
    ...base,
    id,
    type: 'text',
    x: 10,
    y: 10,
    width: 100,
    height: 40,
    text,
    fontSize: 16,
    fontFamily: 'sans-serif',
    textAlign: 'center',
    verticalAlign: 'middle',
    containerId,
    lineHeight: 1.25,
  }) as unknown as MavisElement;
const note = {
  ...base,
  id: 'n',
  type: 'rectangle',
  stencil: 'sticky-note',
  roundness: 0,
  x: 0,
  y: 0,
  width: 160,
  height: 160,
  backgroundColor: '#ffec99',
  fillStyle: 'solid',
  strokeWidth: 0,
  boundElements: [{ id: 'nt', type: 'text' }],
} as unknown as MavisElement;
const api = {
  ...base,
  id: 'a',
  type: 'rectangle',
  roundness: 8,
  x: 300,
  y: 0,
  width: 160,
  height: 80,
  boundElements: [{ id: 'at', type: 'text' }],
} as unknown as MavisElement;
const elements = [note, label('nt', 'n', 'Who owns\nthis?'), api, label('at', 'a', 'API')];
const diagram = {
  id: 'd',
  title: 'Shop',
  viewBackgroundColor: '#ffffff',
  gridSize: 20,
  parentDiagramId: null,
  parentPortalId: null,
} as Diagram;

describe('sticky notes in other tools', () => {
  it('are Miro sticky notes, with their words and the nearest of its colours', () => {
    const { items } = exportToMiro(elements);
    expect(items[0]).toMatchObject({
      type: 'sticky_note',
      data: { content: '<p>Who owns<br>this?</p>', shape: 'square' },
      style: { fillColor: 'light_yellow' },
      position: { x: 80, y: 80 },
      geometry: { width: 160 },
    });
    // A shape says its name in Miro too
    expect(items[1]).toMatchObject({ type: 'shape', data: { content: '<p>API</p>' } });
  });

  it("are draw.io's note shape, and come back as notes", () => {
    const xml = exportToDrawio([diagram], new Map([['d', elements]]));
    expect(xml).toContain('shape=note');
    const back = importFromDrawio(xml).elements.find(
      (el) => (el as RectangleElement).stencil === 'sticky-note',
    );
    expect(back).toMatchObject({
      type: 'rectangle',
      backgroundColor: '#ffec99',
      strokeWidth: 0,
    });
  });

  it('are paper without an outline in Excalidraw', () => {
    const file = exportToExcalidraw(elements);
    expect(file.elements.find((el) => el.id === 'n')).toMatchObject({
      type: 'rectangle',
      strokeColor: 'transparent',
      backgroundColor: '#ffec99',
      fillStyle: 'solid',
    });
  });

  it('go along in a Mermaid flowchart, and are read as notes', () => {
    const text = exportToMermaid('d', new Map([['d', elements]]));
    expect(text).toContain('API');
    expect(text).toMatch(/\["Who owns[^\n]*\]:::sticky-note/);
    const nodes = [...parseMermaid(text).nodes.values()];
    expect(nodes.filter((n) => n.className === 'sticky-note').map((n) => n.label)).toEqual([
      expect.stringContaining('Who owns'),
    ]);
  });
});
