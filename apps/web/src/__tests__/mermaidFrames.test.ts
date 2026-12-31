import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Diagram,
  FrameElement,
  LinearElement,
  MavisElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import { exportToMermaid, parseMermaid } from '@mavisdraw/compat';
import { frameOfEach } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { importMermaidGraph } from '../import/mermaidImport';

vi.mock('../services/diagramSync', () => ({ registerNewDiagram: vi.fn() }));

const ROOT = 'root';
beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  useDiagramStore.setState({
    diagrams: new Map([[ROOT, { id: ROOT, title: 'Root', layers: [] } as unknown as Diagram]]),
    activeDiagramId: ROOT,
    diagramPath: [ROOT],
  });
});

const draw = async (text: string) => {
  await importMermaidGraph(parseMermaid(text), { x: 0, y: 0 });
  return [...useElementsStore.getState().elements.values()];
};

const TEXT = `flowchart LR
  subgraph shop ["Shop"]
    web["Web"]
    subgraph data ["Data"]
      db[("Orders")]
      cache[("Cart")]
    end
    subgraph pay ["Payments"]
      subgraph risk [" "]
        rules["Rules"]
      end
    end
  end
  idea["Ask finance first"]:::sticky-note
  web --> db
  web --> cache
  web -->|"charge"| rules
  class shop,data,risk frame
  style shop fill:none,stroke:#868e96
  style data fill:#e7f5ff,stroke:#1971c2,stroke-width:3px,stroke-dasharray:6 4
`;

const byLevel = (all: MavisElement[]) => {
  const levels = new Map<string, MavisElement[]>();
  for (const el of all) levels.set(el.diagramId, [...(levels.get(el.diagramId) ?? []), el]);
  return levels;
};

/** What each shape and frame is called, with what it's in: a frame, or a nested system's level. */
function outline(all: MavisElement[]): string[] {
  const labelOf = new Map(
    all.flatMap((el) => (el.type === 'text' && el.containerId ? [[el.containerId, el.text]] : [])),
  );
  const nameOf = (el: MavisElement) =>
    el.type === 'frame' ? el.name : el.type === 'portal' ? el.label : labelOf.get(el.id);
  const byId = new Map(all.map((el) => [el.id, el]));
  const opens = new Map(
    all.flatMap((el) => (el.type === 'portal' ? [[el.targetDiagramId, el.label]] : [])),
  );
  const levels = byLevel(all);
  const frames = new Map([...levels.values()].flatMap((level) => [...frameOfEach(level)]));
  return all
    .filter((el) => el.type !== 'arrow' && !(el as TextElement).containerId)
    .map((el) => {
      const frame = byId.get(frames.get(el.id) ?? '');
      const within = [opens.get(el.diagramId), frame && `[${nameOf(frame)}]`].filter(Boolean);
      return `${within.join(' ')} > ${el.type} ${nameOf(el)}`;
    })
    .sort();
}

/** What's joined to what, as `from > to: words`, a frame as `[its name]`. */
function joinsOf(all: MavisElement[]) {
  const byId = new Map(all.map((el) => [el.id, el]));
  const says = (el: MavisElement | undefined) =>
    el?.boundElements.map((b) => (byId.get(b.id) as TextElement).text).join() ?? '';
  const name = (id: string) => {
    const el = byId.get(id)!;
    if (el.type === 'frame') return `[${el.name}]`;
    const words = el.boundElements.map((b) => byId.get(b.id)).find((t) => t?.type === 'text');
    return el.type === 'portal' ? el.label : (words as TextElement).text;
  };
  const joins = all
    .filter((el): el is LinearElement => el.type === 'arrow')
    .map((c) => {
      const ends = `${name(c.startBinding!.elementId)} > ${name(c.endBinding!.elementId)}`;
      return says(c) ? `${ends}: ${says(c)}` : ends;
    });
  const frame = (called: string) =>
    all.find((el) => el.type === 'frame' && el.name === called) as FrameElement;
  return { joins: joins.sort(), frame };
}

describe('frames in a Mermaid map', () => {
  it('are frames round what is in them, on the level they are on', async () => {
    const all = await draw(TEXT);
    expect(outline(all)).toEqual([
      ' > frame Shop',
      ' > rectangle Ask finance first',
      'Payments > frame ',
      'Payments [] > rectangle Rules',
      '[Data] > cylinder Cart',
      '[Data] > cylinder Orders',
      '[Shop] > frame Data',
      '[Shop] > portal Payments',
      '[Shop] > rectangle Web',
    ]);
    const frames = all.filter((el): el is FrameElement => el.type === 'frame');
    const named = (name: string) => frames.find((el) => el.name === name)!;
    expect(named('Shop')).toMatchObject({ strokeWidth: 1, strokeStyle: 'solid' });
    expect(named('Data')).toMatchObject({
      ...{ backgroundColor: '#e7f5ff', fillStyle: 'solid', strokeColor: '#1971c2' },
      ...{ strokeWidth: 3, strokeStyle: 'dashed' },
    });
    expect(all.find((el) => (el as RectangleElement).stencil === 'sticky-note')).toMatchObject({
      ...{ strokeWidth: 0, fillStyle: 'solid', width: 160, height: 160 },
    });
    // Behind what's in them, the outer one first
    const order = all.filter((el) => el.diagramId === ROOT).map((el) => el.type);
    expect(order.slice(0, 2)).toEqual(['frame', 'frame']);
    // (Room for a name over it, inside the one it's in)
    expect(named('Data').y - named('Shop').y).toBeGreaterThanOrEqual(60);
    // Nothing on the level is in a frame it wasn't in
    expect(all.filter((el) => el.type === 'arrow')).toHaveLength(3);
  });

  it('can be joined, for all that’s in them, on their level or from another', async () => {
    const all = await draw(`${TEXT}
  web -->|"reads"| data
  data --> idea
  shop --> web
  risk -->|"asks"| db
`);
    const { joins, frame } = joinsOf(all);
    expect(joins).toEqual(expect.arrayContaining(['Web > [Data]: reads', '[Data] > Ask finance first'])); // prettier-ignore
    // (From inside a nested system: from its card. One to what's in it already: nothing)
    expect(joins).toContain('Payments > Orders: asks');
    expect(joins).toHaveLength(6);
    // It ends on the frame's edge, clear of what's in it
    const reads = all.find((el): el is LinearElement => el.type === 'arrow' && el.endBinding?.elementId === frame('Data').id)!; // prettier-ignore
    const end = reads.points[reads.points.length - 1];
    expect(Math.abs(reads.x + end[0] - frame('Data').x)).toBeLessThan(6);

    const root = frame('Shop').diagramId;
    const text = exportToMermaid(root, byLevel(all));
    useElementsStore.setState({ elements: new Map() });
    const back = await draw(text);
    expect(outline(back)).toEqual(outline(all));
    expect(joinsOf(back).joins).toEqual(joins);
  });

  it('and again after going out and coming back', async () => {
    const before = await draw(TEXT);
    const root = before.find((el) => el.type === 'frame' && el.name === 'Shop')!.diagramId;
    const levels = byLevel(before);
    const text = exportToMermaid(root, levels);
    useElementsStore.setState({ elements: new Map() });
    expect(outline(await draw(text))).toEqual(outline(before));
  });
});
