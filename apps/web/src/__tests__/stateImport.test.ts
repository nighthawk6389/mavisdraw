import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Bounds,
  Diagram,
  LinearElement,
  MavisElement,
  PortalElement,
  TextElement,
} from '@mavisdraw/types';
import { parseMermaid } from '@mavisdraw/compat';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { connectorLabelPoint } from '../components/canvas/HitTesting';
import { importMermaidGraph } from '../import/mermaidImport';
import { looksLikeMermaid } from '../import/diagramAsCode';
import { wrappedTextSize } from '../utils/textLayout';

vi.mock('../services/diagramSync', () => ({ registerNewDiagram: vi.fn() }));

const ROOT = 'root';
beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  useSelectionStore.getState().clearSelection();
  useDiagramStore.setState({
    diagrams: new Map([[ROOT, { id: ROOT, title: 'Root', layers: [] } as unknown as Diagram]]),
    activeDiagramId: ROOT,
    diagramPath: [ROOT],
  });
});

const isLabel = (el: MavisElement): el is TextElement => el.type === 'text';

async function draw(text: string) {
  await importMermaidGraph(parseMermaid(text), { x: 0, y: 0 });
  const elements = useElementsStore.getState().elements;
  const all = [...elements.values()].filter((el) => el.diagramId === ROOT);
  const labelOf = (el: MavisElement) => all.find((t) => isLabel(t) && t.containerId === el.id);
  const said = (el: MavisElement) => (labelOf(el) as TextElement | undefined)?.text ?? '';
  const arrows = all.filter((el): el is LinearElement => el.type === 'arrow');
  return {
    elements,
    all,
    arrows,
    said,
    named: (name: string) => all.find((el) => el.type !== 'arrow' && said(el) === name)!,
    /** Where a connector's words are drawn. */
    wordsOf: (arrow: LinearElement): Bounds => {
      const { width, height } = wrappedTextSize(said(arrow), 200, 16, 'sans-serif', 1.25);
      const { x, y } = connectorLabelPoint(arrow, elements);
      return { x: x - width / 2, y: y - height / 2, width, height };
    },
  };
}

const centre = ({ x, y, width, height }: Bounds) => ({ x: x + width / 2, y: y + height / 2 });
const apart = (a: Bounds, b: Bounds) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
/** No two of these on each other. */
const clear = (boxes: Bounds[]) =>
  boxes.every((a, i) => boxes.slice(i + 1).every((b) => apart(a, b)));

describe('what a Mermaid state diagram is drawn as', () => {
  it('rounded states between a start and an end', async () => {
    const { all, named, arrows } = await draw('stateDiagram-v2\n[*] --> Idle\nIdle --> [*]');
    expect(named('Idle')).toMatchObject({ type: 'rectangle', roundness: 20 });
    const [start, end] = all.filter((el) => el.type === 'ellipse');
    expect(start.backgroundColor).not.toBe('transparent');
    expect(end).toMatchObject({ backgroundColor: 'transparent', strokeWidth: 6 });
    const ends = arrows.map((a) => [a.startBinding!.elementId, a.endBinding!.elementId]);
    expect(ends).toEqual([
      [start.id, named('Idle').id],
      [named('Idle').id, end.id],
    ]);
  });

  it('is known when it’s pasted', () => {
    expect(looksLikeMermaid('stateDiagram-v2\n  [*] --> A')).toBe(true);
    expect(looksLikeMermaid('stateDiagram\n  A --> B')).toBe(true);
    expect(looksLikeMermaid('stateDiagrams are nice')).toBe(false);
  });

  it('there and back are two connectors, each with its own words in the clear', async () => {
    const { arrows, all, said, wordsOf } = await draw(`stateDiagram-v2
      Running --> Lost : its owner was reported gone, so it is stopped
      Lost --> Running : its owner was reported alive again
      Lost --> Running : somebody said so
      Running --> Running : its owner was reported alive`);
    expect(arrows.map(said)).toEqual([
      'its owner was reported gone, so it is stopped',
      'its owner was reported alive again',
      'somebody said so',
      'its owner was reported alive',
    ]);
    const states = all.filter((el) => el.type === 'rectangle');
    expect(clear([...arrows.map(wordsOf), ...states])).toBe(true);
  });

  it('a state with states in it opens as a diagram of its own', async () => {
    const { all, arrows, elements } = await draw(`stateDiagram-v2
      Idle --> Busy
      state "Doing it" as Busy {
        [*] --> Reading
        Reading --> Writing
      }`);
    const portal = all.find((el): el is PortalElement => el.type === 'portal')!;
    expect(portal.label).toBe('Doing it');
    expect(arrows[0].endBinding!.elementId).toBe(portal.id);
    const inside = [...elements.values()].filter((el) => el.diagramId === portal.targetDiagramId);
    expect(inside.filter((el) => el.type === 'arrow')).toHaveLength(2);
  });
});

describe('notes and titles', () => {
  it('a note is beside its state, across the way things go, and joined to it', async () => {
    const { named, arrows, all } = await draw(`stateDiagram-v2
      A --> B
      B --> C
      note right of B : Mind this
      note left of B
        and that,
        over two lines
      end note`);
    const [state, right, left] = ['B', 'Mind this', 'and that,\nover two lines'].map(named);
    expect(right.x).toBeGreaterThan(state.x + state.width);
    expect(left.x + left.width).toBeLessThan(state.x);
    for (const note of [right, left]) {
      expect(note.backgroundColor).not.toBe('transparent');
      expect(centre(note).y).toBeCloseTo(centre(state).y, 0);
      const line = arrows.find((a) =>
        [a.startBinding, a.endBinding].some((end) => end!.elementId === note.id),
      );
      expect(line).toMatchObject({ strokeStyle: 'dashed', endArrowhead: 'none' });
    }
    // …and the states are still in a line
    const line = ['A', 'B', 'C'].map((name) => centre(named(name)).x);
    expect(Math.max(...line) - Math.min(...line)).toBeLessThan(1);
    expect(clear(all.filter((el) => el.type === 'rectangle'))).toBe(true);
  });

  it('going across, it’s under (or over) its state', async () => {
    const { named } = await draw(`stateDiagram-v2
      direction LR
      A --> B
      note right of A : Mind this`);
    const [state, note] = ['A', 'Mind this'].map(named);
    expect(note.y).toBeGreaterThan(state.y + state.height);
    expect(centre(note).x).toBeCloseTo(centre(state).x, 0);
  });

  it('its title is over the middle of it, whichever kind it is', async () => {
    for (const body of ['stateDiagram-v2\nA --> B', 'flowchart LR\nA --> B']) {
      useElementsStore.setState({ elements: new Map() });
      const { all, named } = await draw(`---\ntitle: How it goes\n---\n${body}`);
      const title = all.find((el): el is TextElement => isLabel(el) && !el.containerId)!;
      expect(title.text).toBe('How it goes');
      const [a, b] = ['A', 'B'].map(named);
      expect(title.y + title.height).toBeLessThan(Math.min(a.y, b.y));
      expect(Math.abs(centre(title).x - (centre(a).x + centre(b).x) / 2)).toBeLessThan(2);
    }
  });
});
