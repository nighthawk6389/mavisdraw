import { describe, expect, it } from 'vitest';
import type { Diagram, LinearElement, MavisElement, TextElement } from '@mavisdraw/types';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';
import { exportToExcalidraw } from '../excalidraw/export';
import { importFromExcalidraw } from '../excalidraw/import';
import { exportToMermaid } from '../mermaid/export';
import { parseMermaid } from '../mermaid/read';
import { exportToMiro } from '../miro/export';

/** A connector to words on their own is joined to them, in every tool's files. */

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
  groupIds: [],
  isLocked: false,
  isDeleted: false,
};
const words = {
  fontSize: 16,
  fontFamily: 'sans-serif',
  textAlign: 'left',
  verticalAlign: 'top',
  lineHeight: 1.25,
};
const map = [
  { ...base, id: 'api', type: 'rectangle', x: 0, y: 0, width: 140, height: 70, roundness: 8, boundElements: [{ id: 'name', type: 'text' }, { id: 'e', type: 'arrow' }] }, // prettier-ignore
  { ...base, ...words, id: 'name', type: 'text', x: 50, y: 25, width: 40, height: 20, text: 'API', containerId: 'api', boundElements: [] }, // prettier-ignore
  { ...base, ...words, id: 'who', type: 'text', x: 300, y: 15, width: 112, height: 40, text: 'Everyone\ncomes in here', strokeColor: '#c92a2a', containerId: null, boundElements: [{ id: 'e', type: 'arrow' }] }, // prettier-ignore
  { ...base, ...words, id: 'aside', type: 'text', x: 300, y: 225, width: 120, height: 20, text: 'Draft', containerId: null, boundElements: [] }, // prettier-ignore
  { ...base, id: 'e', type: 'arrow', x: 296, y: 35, width: 156, height: 0, points: [[0, 0], [-156, 0]], startBinding: { elementId: 'who', gap: 4 }, endBinding: { elementId: 'api', gap: 0 }, routingMode: 'straight', startArrowhead: 'none', endArrowhead: 'arrow', boundElements: [] }, // prettier-ignore
] as unknown as MavisElement[];
const diagram = { id: 'd', title: 'Map', parentDiagramId: null } as unknown as Diagram;

function joined(els: MavisElement[]) {
  const arrow = els.find((el) => el.type === 'arrow') as LinearElement;
  const text = els.find((el) => el.id === arrow.startBinding?.elementId) as TextElement;
  expect(text).toMatchObject({ type: 'text', containerId: null });
  return text.text;
}

describe('a connector to free text', () => {
  it('comes back from draw.io and Excalidraw joined to it', () => {
    const drawio = importFromDrawio(exportToDrawio([diagram], new Map([['d', map]])));
    expect(joined(drawio.elements)).toBe('Everyone\ncomes in here');
    // (Drawn in a box with room to spare, it's still that box its connector stops at)
    const xml = exportToDrawio([diagram], new Map([['d', map]]));
    const roomy = importFromDrawio(
      xml.replace('width="112" height="40"', 'width="300" height="90"'),
    );
    const arrow = roomy.elements.find((el) => el.type === 'arrow') as LinearElement;
    expect(roomy.elements.find((el) => el.id === arrow.startBinding?.elementId)).toMatchObject({
      type: 'rectangle',
      strokeWidth: 0,
      width: 300,
    });

    const excalidraw = importFromExcalidraw(exportToExcalidraw(map));
    expect(joined(excalidraw.elements)).toBe('Everyone\ncomes in here');
  });

  it('goes to Miro joined to it', () => {
    const { items } = exportToMiro(map) as unknown as { items: Array<Record<string, unknown>> };
    expect(items.find((i) => i.type === 'connector')).toMatchObject({
      startItem: { id: 'who' },
      endItem: { id: 'api' },
    });
  });

  it('is a text of its own in Mermaid, which text beside the map isn’t', () => {
    const written = exportToMermaid('d', new Map([['d', map]]));
    expect(written).toContain('@{ shape: text, label: "Everyone<br>comes in here" }');
    expect(written).toContain('color:#c92a2a');
    expect(written).not.toContain('Draft');
    const { nodes, edges } = parseMermaid(written);
    const [edge] = edges;
    expect(nodes.get(edge.from)).toMatchObject({
      shape: 'text',
      label: 'Everyone\ncomes in here',
      style: { color: '#c92a2a' },
    });
    expect(nodes.get(edge.to)?.label).toBe('API');
  });
});
