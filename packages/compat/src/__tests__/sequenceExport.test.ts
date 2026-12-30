import { describe, expect, it } from 'vitest';
import type { LinearElement, MavisElement } from '@mavisdraw/types';
import { exportToMermaid } from '../index';

/** Sequence diagrams drawn by hand, as Mermaid. (Imported ones: apps/web, sequenceImport.test.ts) */

let made = 0;
const el = (type: string, x: number, y: number, width: number, height: number, more = {}) =>
  ({
    id: `e${++made}`,
    diagramId: 'd',
    type,
    x,
    y,
    width,
    height,
    angle: 0,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'none',
    strokeStyle: 'solid',
    strokeWidth: 2,
    groupIds: [],
    boundElements: [],
    isDeleted: false,
    ...more,
  }) as unknown as MavisElement;
const says = (on: MavisElement, text: string) =>
  el('text', on.x, on.y, 50, 20, { text, containerId: on.id, fontSize: 16 });
const free = (text: string, x: number, y: number, fontSize = 16) =>
  el('text', x, y, 60, 20, { text, containerId: null, fontSize });
const line = (x: number, height = 400, y = 0, more = {}) =>
  el('rectangle', x - 60, y, 120, height, { stencil: 'lifeline', ...more });
const arrow = (
  from: MavisElement | number,
  to: MavisElement | number,
  y: number,
  more: Partial<LinearElement> = {},
) => {
  const at = (end: MavisElement | number) =>
    typeof end === 'number' ? end : end.x + end.width / 2;
  const held = (end: MavisElement | number) =>
    typeof end === 'number' ? null : { elementId: end.id, gap: 0 };
  return el('arrow', at(from), y, Math.abs(at(to) - at(from)), 0, {
    points: [
      [0, 0],
      [at(to) - at(from), 0],
    ],
    startBinding: held(from),
    endBinding: held(to),
    startArrowhead: 'none',
    endArrowhead: 'arrow',
    ...more,
  }) as LinearElement;
};
const write = (...elements: MavisElement[]) =>
  exportToMermaid('d', new Map([['d', elements]]))
    .trim()
    .split('\n')
    .map((l) => l.trim());

const [a, b, c] = [line(100), line(300), line(500)];
const names = [says(a, 'Web app'), says(b, 'API'), says(c, 'API')];

describe('a sequence drawn by hand, as Mermaid', () => {
  it('who takes part from left to right, what passes from top to bottom', () => {
    const [ask, answer] = [arrow(a, b, 100), arrow(b, a, 160, { strokeStyle: 'dashed' })];
    const lines = write(c, b, a, ...names, answer, says(answer, 'here;\nyou are'), ask);
    expect(lines).toEqual([
      'sequenceDiagram',
      'participant Web_app as Web app',
      'participant API',
      'participant API_2 as API',
      'Web_app->>API:',
      'API-->>Web_app: here#59;<br>you are',
    ]);
  });

  it('heads as drawn, once there is more than one kind', () => {
    const lines = write(
      a,
      b,
      ...names.slice(0, 2),
      arrow(a, b, 100, { endArrowhead: 'triangle' }),
      arrow(a, b, 130),
      arrow(a, b, 160, { startArrowhead: 'triangle', endArrowhead: 'none' }),
      arrow(a, b, 190, { endArrowhead: 'none' }),
      arrow(a, b, 220, { endArrowhead: 'bar' }),
    );
    expect(lines.slice(3)).toEqual([
      'Web_app->>API:',
      'Web_app-)API:',
      'API->>Web_app:',
      'Web_app->API:',
      'Web_app-xAPI:',
    ]);
  });

  it('one drawn up to the lines without being held to them', () => {
    expect(write(a, b, ...names.slice(0, 2), arrow(104, 297, 100)).at(-1)).toBe('Web_app->>API:');
  });

  it('a bar put roughly where its messages are', () => {
    const bar = el('rectangle', 295, 92, 10, 75);
    const [ask, answer] = [arrow(a, bar, 100), arrow(bar, a, 160)];
    expect(write(a, b, ...names.slice(0, 2), bar, ask, answer).slice(3)).toEqual([
      'Web_app->>API:',
      'activate API',
      'API->>Web_app:',
      'deactivate API',
    ]);
  });

  it('blocks that overlap, or of a kind Mermaid has not, still end in order', () => {
    const block = (y: number, height: number, word: string) => {
      const box = el('rectangle', 60, y, 300, height, { stencil: 'titled-box' });
      return [box, says(box, word)];
    };
    const lines = write(
      a,
      b,
      ...names.slice(0, 2),
      ...block(80, 100, 'loop'),
      free('[twice]', 200, 85),
      arrow(a, b, 130),
      ...block(150, 100, 'ref'),
      free('Sign in', 200, 155),
      arrow(b, a, 200),
    );
    expect(lines.slice(3)).toEqual([
      'loop twice',
      'Web_app->>API:',
      'opt ref: Sign in',
      'end',
      'end',
      'API->>Web_app:',
    ]);
  });

  it('a frame round some of them, sticky notes, and a title', () => {
    const note = el('rectangle', 180, 200, 40, 40, { stencil: 'sticky-note' });
    const lines = write(
      a,
      b,
      c,
      ...names,
      el('frame', 0, -60, 390, 500, { name: 'Ours' }),
      free('Signing in', 200, -120, 28),
      free('(draft)', 200, -160, 14),
      note,
      says(note, 'cached'),
      arrow(a, c, 100),
    );
    expect(lines).toEqual([
      'sequenceDiagram',
      'title Signing in',
      'box transparent Ours',
      'participant Web_app as Web app',
      'participant API',
      'end',
      'participant API_2 as API',
      'Web_app->>API_2:',
      'Note right of Web_app: cached',
    ]);
  });

  it('one with other things joined on it is a flowchart', () => {
    const [box, other] = [el('rectangle', 700, 0, 100, 60), el('rectangle', 900, 0, 100, 60)];
    expect(write(a, b, arrow(a, b, 100), box, other, arrow(box, other, 30))[0]).toMatch(
      /^flowchart/,
    );
    expect(write(a, b, ...names)[0]).toMatch(/^flowchart/);
  });
});
