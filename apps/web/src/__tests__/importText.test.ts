import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Diagram, MavisElement, TextElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { detectTextFormat, importText, unfence } from '../import/importText';

/** Importing a diagram pasted as text (the Import dialog, or a paste on the canvas). */

const toast = vi.hoisted(() => vi.fn());
vi.mock('../stores/toastStore', () => ({ toast }));
vi.mock('../services/diagramSync', () => ({
  registerNewDiagram: vi.fn(),
  loadDiagramElements: vi.fn(async () => {}),
}));

const ROOT = 'root-diagram';

const MAP = `# Architecture: Checkout

### Elements

- [rectangle] "API Gateway" (pattern: gateway)
- [rectangle] "order.placed" (pattern: topic)
- [portal] "Orders" → drills into "Orders"

### Connections

- "API Gateway" -->[REST] "Orders"
- "Orders" -->[publishes] "order.placed"

## Orders

### Elements

- [rectangle] "Orders API"
- [cylinder] "Orders DB"

### Connections

- "Orders API" --> "Orders DB"
`;

function fileScene() {
  const box = (id: string, x: number, label: string) => [
    {
      id,
      type: 'rectangle',
      diagramId: 'theirs',
      x,
      y: 0,
      width: 100,
      height: 60,
      angle: 0,
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      groupIds: [],
      layerId: 'default',
      isLocked: false,
      isDeleted: false,
      boundElements: [{ id: `${id}-label`, type: 'text' }],
      version: 1,
      updatedAt: 1,
      roundness: null,
    },
    {
      id: `${id}-label`,
      type: 'text',
      diagramId: 'theirs',
      x: x + 10,
      y: 20,
      width: 80,
      height: 20,
      text: label,
      containerId: id,
      groupIds: [],
      boundElements: [],
      isDeleted: false,
      version: 1,
    },
  ];
  return {
    rootDiagramId: 'theirs',
    diagrams: [
      {
        id: 'theirs',
        projectId: 'elsewhere',
        parentDiagramId: null,
        parentPortalId: null,
        title: 'Theirs',
        createdBy: 'someone',
      },
    ],
    elements: [...box('a', 0, 'Web'), ...box('b', 300, 'API')],
  };
}

const live = () =>
  Array.from(useElementsStore.getState().elements.values()).filter((e) => !e.isDeleted);
const labels = () =>
  live()
    .filter((e): e is TextElement => e.type === 'text')
    .map((t) => t.text)
    .sort();

beforeEach(() => {
  toast.mockClear();
  useElementsStore.setState({
    elements: new Map(),
    history: [],
    historyIndex: -1,
    clipboard: null,
  });
  useSelectionStore.setState({ selectedIds: new Set() });
  const root = {
    id: ROOT,
    projectId: 'p1',
    parentDiagramId: null,
    parentPortalId: null,
    title: 'Root',
    createdBy: 'u1',
  } as Diagram;
  useDiagramStore.setState({
    diagrams: new Map([[ROOT, root]]),
    activeDiagramId: ROOT,
    diagramPath: [ROOT],
  });
});

describe('what a pasted text is', () => {
  it('a .mavisdraw file, or just its scene, with or without a wrapper', () => {
    const scene = fileScene();
    const file = { type: 'mavisdraw', version: 1, scene };
    expect(detectTextFormat(JSON.stringify(file))).toBe('mavisdraw');
    expect(detectTextFormat(JSON.stringify(scene))).toBe('mavisdraw');
    expect(detectTextFormat(JSON.stringify({ scene }))).toBe('mavisdraw');
  });

  it('Excalidraw, draw.io, a Markdown map and Mermaid', () => {
    expect(detectTextFormat(JSON.stringify({ type: 'excalidraw', elements: [] }))).toBe(
      'excalidraw',
    );
    expect(detectTextFormat('<mxfile><diagram/></mxfile>')).toBe('drawio');
    expect(detectTextFormat(MAP)).toBe('markdown');
    // Or part of one, and what an assistant calls it
    expect(detectTextFormat('### Elements\n\n- [rectangle] "API"')).toBe('markdown');
    expect(detectTextFormat('## Orders\n\n### Elements\n\n- [queue] "Jobs"')).toBe('markdown');
    expect(detectTextFormat('# Shop\n\n### Elements\n\n| A |\n| --- |\n')).toBe('markdown');
    expect(detectTextFormat('## Notes\n\n### Elements\n\n- earth\n- fire')).toBeNull();
    expect(detectTextFormat('flowchart LR\n  a --> b')).toBe('mermaid');
  });

  it('a README with Mermaid in it, unless it’s a map with some in its words', () => {
    const fence = '```mermaid\nflowchart LR\n  a --> b\n```';
    expect(detectTextFormat(`# Shop\n\nHow it works:\n\n${fence}\n`, 'README.md')).toBe('mermaid');
    expect(detectTextFormat(`# Shop\n\n> as in ${fence}`)).toBeNull();
    expect(detectTextFormat(`${MAP}\n${fence}\n`)).toBe('markdown');
    expect(detectTextFormat('classDiagram\n  A <|-- B')).toBe('mermaid');
  });

  it('by its file name when it has one; nothing for anything else', () => {
    expect(detectTextFormat('{}', 'map.mavisdraw')).toBe('mavisdraw');
    expect(detectTextFormat('a --> b', 'flow.mmd')).toBe('mermaid');
    expect(detectTextFormat('{"hello": "world"}')).toBeNull();
    expect(detectTextFormat('just some words')).toBeNull();
    expect(detectTextFormat('# A heading\n\nNo elements here.')).toBeNull();
  });

  it('inside a fenced code block, as an assistant answers', () => {
    expect(unfence('```json\n{"a": 1}\n```')).toBe('{"a": 1}');
    expect(unfence('  ```\nflowchart LR\n```  ')).toBe('flowchart LR');
    expect(unfence('before\n```json\n{}\n```')).toBe('before\n```json\n{}\n```');
  });
});

describe('importing pasted text', () => {
  it('a .mavisdraw file’s JSON joins the diagram on screen, selected, as one undo step', async () => {
    const text = '```json\n' + JSON.stringify(fileScene()) + '\n```';
    expect(await importText(text)).toBe(true);
    expect(labels()).toEqual(['API', 'Web']);
    const shapes = live().filter((e) => e.type === 'rectangle');
    expect(shapes.every((e) => e.diagramId === ROOT)).toBe(true);
    // Fresh ids: nothing points back at the file's project
    expect(shapes.map((e) => e.id)).not.toContain('a');
    expect([...useSelectionStore.getState().selectedIds].sort()).toEqual(
      shapes.map((e) => e.id).sort(),
    );
    expect(toast).toHaveBeenCalledWith('Imported 2 shapes', 'success', expect.anything());

    useElementsStore.getState().undo();
    expect(live()).toHaveLength(0);
  });

  it('a Markdown map is laid out, its nested level a new diagram of this project', async () => {
    expect(await importText(MAP)).toBe(true);
    const diagrams = [...useDiagramStore.getState().diagrams.values()];
    expect(diagrams).toHaveLength(2);
    const nested = diagrams.find((d) => d.id !== ROOT)!;
    expect(nested.parentDiagramId).toBe(ROOT);
    const top = live().filter((e) => e.diagramId === ROOT && e.type !== 'text');
    expect(top.filter((e) => e.type === 'arrow')).toHaveLength(2);
    const shapes = top.filter((e) => e.type !== 'arrow') as MavisElement[];
    // Laid out: no two shapes on top of each other
    for (const a of shapes) {
      for (const b of shapes) {
        if (a === b) continue;
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart).toBe(true);
      }
    }
    expect(labels()).toContain('Orders DB');
  });

  it('fills in the lists an older or hand-written file leaves out', async () => {
    const scene = fileScene();
    for (const el of scene.elements as Array<Record<string, unknown>>) {
      delete el.boundElements;
      delete el.groupIds;
    }
    expect(await importText(JSON.stringify(scene))).toBe(true);
    for (const el of live()) {
      expect(Array.isArray(el.boundElements)).toBe(true);
      expect(Array.isArray(el.groupIds)).toBe(true);
    }
  });

  it('says what it reads when the text is something else, and changes nothing', async () => {
    expect(await importText('{"hello": "world"}')).toBe(false);
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^Nothing to import/), 'error');
    expect(live()).toHaveLength(0);
  });

  it('says why when JSON that looks like a file is broken', async () => {
    expect(await importText('{"type": "mavisdraw", "version": 1}')).toBe(false);
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^Couldn't import/), 'error');
    expect(live()).toHaveLength(0);
  });
});

describe('other tools’ clipboards', () => {
  it('reads what Excalidraw copies', () => {
    expect(detectTextFormat('{"type":"excalidraw/clipboard","elements":[],"files":{}}')).toBe(
      'excalidraw',
    );
  });

  it('decodes what draw.io copies, and only that', () => {
    const xml = '<mxGraphModel><root><mxCell id="0"/></root></mxGraphModel>';
    expect(unfence(encodeURIComponent(xml))).toBe(xml);
    expect(detectTextFormat(unfence(encodeURIComponent(xml)))).toBe('drawio');
    expect(unfence('100%3Cmx')).toBe('100%3Cmx');
    // Cut short in the middle of an escape: left as it came
    expect(unfence('%3CmxGraphModel%3E%')).toBe('%3CmxGraphModel%3E%');
  });
});
