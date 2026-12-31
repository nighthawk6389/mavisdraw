import { describe, expect, it } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import { leftOut, tooLong } from '../components/export/leftOut';

const el = (id: string, type: string, extra: object = {}) =>
  ({ id, type, diagramId: 'd', x: 0, y: 0, width: 50, height: 50, ...extra }) as MavisElement;

const picture = el('p', 'image');
const drawing = el('f', 'freedraw', {
  points: [
    [0, 0],
    [9, 9],
  ],
});
const box = el('b', 'rectangle', { strokeStyle: 'solid', boundElements: [], groupIds: [] });
const text = (id: string, said: string, containerId: string | null = null) =>
  el(id, 'text', { text: said, containerId });
const arrow = (id: string, from: string | null, to: string | null) =>
  el(id, 'arrow', {
    points: [
      [0, 0],
      [9, 9],
    ],
    startBinding: from && { elementId: from, gap: 0 },
    endBinding: to && { elementId: to, gap: 0 },
  });

const flowchart = () => 'flowchart LR\n';

describe('what a format has no place for, said in the export dialog', () => {
  it('counts each kind, by its name', () => {
    expect(leftOut('mermaid', [box, picture, picture, drawing], flowchart)).toBe(
      'Mermaid has no place for 2 pictures and 1 pen drawing: they won’t be in the file.',
    );
    expect(leftOut('miro', [box, drawing], flowchart)).toBe(
      'A Miro file has no place for 1 pen drawing: it won’t be in the file.',
    );
  });

  it('says nothing when all of it goes along', () => {
    expect(leftOut('mermaid', [box, text('l', 'API', 'b')], flowchart)).toBeNull();
    expect(leftOut('drawio', [picture, drawing], flowchart)).toBeNull();
    expect(leftOut('mermaid', [{ ...picture, isDeleted: true }], flowchart)).toBeNull();
  });

  it('text is in a flowchart when a connector joins it, and connectors when they join something', () => {
    const els = [box, text('t', 'Users'), text('u', 'Draft'), arrow('a', 't', 'b')];
    expect(leftOut('mermaid', [...els, arrow('c', 'b', null)], flowchart)).toBe(
      'Mermaid has no place for 1 text on its own and 1 connector with a loose end: ' +
        'they won’t be in the file.',
    );
  });

  it('a diagram of tables has no place for notes and frames', () => {
    const others = [el('n', 'rectangle', { stencil: 'sticky-note' }), el('r', 'frame')];
    expect(leftOut('mermaid', others, () => 'erDiagram\n')).toBe(
      'Mermaid has no place for 1 sticky note and 1 frame: they won’t be in the file.',
    );
    expect(leftOut('mermaid', others, flowchart)).toBeNull();
  });
});

it('a Mermaid file longer than Mermaid draws is said to be', () => {
  expect(tooLong('x'.repeat(50_000))).toBeNull();
  expect(tooLong('x'.repeat(62_002))).toMatch(/up to 50,000 characters .* this is 62,002\./);
});
