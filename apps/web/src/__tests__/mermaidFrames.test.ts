import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Diagram,
  FrameElement,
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

  it('and again after going out and coming back', async () => {
    const before = await draw(TEXT);
    const root = before.find((el) => el.type === 'frame' && el.name === 'Shop')!.diagramId;
    const levels = byLevel(before);
    const text = exportToMermaid(root, levels);
    useElementsStore.setState({ elements: new Map() });
    expect(outline(await draw(text))).toEqual(outline(before));
  });
});
