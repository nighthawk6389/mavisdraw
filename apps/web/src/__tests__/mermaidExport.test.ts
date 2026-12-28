import { describe, it, expect, beforeEach, vi } from 'vitest';
import type {
  Diagram,
  MavisElement,
  RectangleElement,
  TableElement,
  TextElement,
} from '@mavisdraw/types';
import { tableWords } from '@mavisdraw/math';
import { SHAPES, STENCILS } from '@mavisdraw/export/library';
import { exportToMermaid, parseMermaidFlowchart, type MermaidGraph } from '@mavisdraw/compat';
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

const byDiagram = () => {
  const map = new Map<string, MavisElement[]>();
  for (const el of useElementsStore.getState().elements.values()) {
    map.set(el.diagramId, [...(map.get(el.diagramId) ?? []), el]);
  }
  return map;
};

/** What a flowchart says, whatever its ids: names, shapes, nesting, links */
function meaning(g: MermaidGraph) {
  const name = (id: string) => g.nodes.get(id)?.label ?? g.subgraphs.get(id)?.title ?? id;
  return {
    nodes: [...g.nodes.values()]
      .map((n) => `${n.label} in ${n.subgraph ? g.subgraphs.get(n.subgraph)!.title : '-'}`)
      .sort(),
    subgraphs: [...g.subgraphs.values()]
      .map((s) => `${s.title} in ${s.parent ? g.subgraphs.get(s.parent)!.title : '-'}`)
      .sort(),
    edges: g.edges
      .map(
        (e) => `${name(e.from)} ${e.style}${e.arrowEnd ? '>' : ''} ${name(e.to)} ${e.label ?? ''}`,
      )
      .sort(),
  };
}

describe('exporting a map as Mermaid', () => {
  it('pasted back, it’s the same map: shapes, labels, nesting, how they connect', async () => {
    const source = `flowchart LR
      user((Customer)) -->|"HTTPS (TLS)"| web[Web App]
      web --> gw
      web -.->|static| cdn[CDN]
      subgraph backend [Checkout Backend]
        gw[API Gateway] -->|gRPC| orders[Orders Service]
        orders ==> db[(Orders DB)]
        subgraph pay [Payments]
          psp[Stripe adapter]
        end
      end`;
    const original = parseMermaidFlowchart(source);
    await importMermaidGraph(original, { x: 0, y: 0 });
    const text = exportToMermaid(ROOT, byDiagram());
    expect(text.startsWith('flowchart LR\n')).toBe(true);
    const back = parseMermaidFlowchart(text);
    const o = meaning(original);
    const b = meaning(back);
    expect(b.subgraphs).toEqual(o.subgraphs);
    expect(b.nodes).toEqual(o.nodes);
    // A link into a nested level is drawn to it on the level above: that's what's exported
    expect(b.edges).toContain('Customer solid> Web App HTTPS (TLS)');
    expect(b.edges).toContain('Web App dotted> CDN static');
    expect(b.edges).toContain('Web App solid> Checkout Backend ');
    expect(b.edges).toContain('API Gateway solid> Orders Service gRPC');
    expect(b.edges).toContain('Orders Service thick> Orders DB ');
  });

  it('Mermaid’s own shapes are drawn as they are there', async () => {
    await importMermaidGraph(
      parseMermaidFlowchart(
        'flowchart LR\n a([Start]) --> b[[Check]] --> c{{Prepare}} --> d[/Read/] --> e[/Sort\\] --> f[Box]',
      ),
      { x: 0, y: 0 },
    );
    const boxes = [...useElementsStore.getState().elements.values()].filter(
      (el): el is RectangleElement => el.type === 'rectangle',
    );
    expect(boxes.map((el) => el.stencil)).toEqual([
      'pill',
      'subprocess',
      'hexagon',
      'parallelogram',
      'trapezoid',
      undefined,
    ]);
  });

  it('patterns come out as Mermaid’s nearest shape, and back as themselves', async () => {
    const ids = [...STENCILS, ...SHAPES].map((s) => s.id);
    await importMermaidGraph(
      parseMermaidFlowchart(
        [
          'flowchart LR',
          ...ids.map((id) => `  n_${id}["The ${id}"]:::${id}`),
          '  jobs[Jobs]:::queue',
          '  jobs --> n_topic',
        ].join('\n'),
      ),
      { x: 0, y: 0 },
    );
    const drawn = () => {
      const all = [...useElementsStore.getState().elements.values()];
      return Object.fromEntries(
        all
          .filter((el): el is TextElement => el.type === 'text')
          .map((label) => {
            const shape = all.find((el) => el.id === label.containerId)!;
            return [
              label.text,
              shape.type === 'rectangle' ? (shape as RectangleElement).stencil : shape.type,
            ];
          }),
      );
    };
    const want = { ...Object.fromEntries(ids.map((id) => [`The ${id}`, id])), Jobs: 'queue' };
    expect(drawn()).toEqual(want);

    const text = exportToMermaid(ROOT, byDiagram());
    expect(text).toContain('the_topic[/"The topic"/]:::topic');
    expect(text).toContain('the_cache[("The cache")]:::cache');
    expect(text).toContain('the_gateway{{"The gateway"}}:::gateway');
    expect(text).toContain('jobs[("Jobs")]:::queue');
    useElementsStore.setState({ elements: new Map() });
    await importMermaidGraph(parseMermaidFlowchart(text), { x: 0, y: 0 });
    expect(drawn()).toEqual(want);
  });

  it('formats, colours, icons, line ends and links come out, and back as they were', async () => {
    const drawIn = async (text: string) => {
      useElementsStore.setState({ elements: new Map() });
      await importMermaidGraph(parseMermaidFlowchart(text), { x: 0, y: 0 });
      return exportToMermaid(ROOT, byDiagram());
    };
    const source = `flowchart LR
      web["fa:fa-globe <b>Web</b> app"] -->|"\`calls **REST** a|b\`"| api("1. API")
      api o--x db[("Orders \\ #96;DB#96;")]
      api <--- jobs[Jobs]:::queue
      tri@{ shape: tri, label: "See <a href='https://x.com/a?b=1&c=2'>docs</a>" } --> oval(-Oval-)
      topic[Orders]:::topic --> t2[Refunds]:::topic
      subgraph sys [System]
        one --> two
      end
      classDef hot fill:#ffd8a8,stroke:#e8590c,color:#a61e4d
      class one,two hot
      style api fill:#1864ab,color:white,stroke-width:4px,stroke-dasharray:5
      style t2 fill:#fff3bf
      style sys fill:#d0ebff,stroke:#1971c2,color:#1971c2
      linkStyle 0 stroke:teal,color:teal`;
    const text = await drawIn(source);
    const lines = text.split('\n').map((line) => line.trim());
    for (const line of [
      'web_app["<b>Web</b> app"]',
      'web_app -->|"calls <b>REST</b> a#124;b"| n_1_api',
      // Escaped, or some versions take it for Markdown
      'n_1_api("1#46; API")',
      'orders_db[("Orders #92; #96;DB#96;")]',
      'n_1_api o--x orders_db',
      // Mermaid draws no arrow that only points back: it's the one from there
      'jobs --> n_1_api',
      `see_docs[/"See <a href='https://x.com/a?b=1#amp;c=2'>docs</a>"\\]:::triangle`,
      'oval(["Oval"]):::ellipse',
      'class web_app icon-globe',
      // A pattern's colours go with its class, one's own over them
      'classDef queue,topic fill:#fff4e6,stroke:#f08c00,color:#1e1e1e',
      'style refunds fill:#fff3bf,stroke:#f08c00,color:#1e1e1e',
      // Shapes that look alike share a class
      'classDef look1 fill:#ffd8a8,stroke:#e8590c,color:#a61e4d',
      'class one,two look1',
      'style system fill:#d0ebff,stroke:#1971c2,color:#1971c2',
      'style n_1_api fill:#1864ab,stroke:#1e1e1e,stroke-width:4px,stroke-dasharray:6 4,color:#ffffff',
    ]) {
      expect(lines).toContain(line);
    }
    expect(text).toMatch(/linkStyle \d stroke:#008080,color:#008080/);
    // The same again (where things are, and so their order, may differ)
    const again = await drawIn(text);
    expect(again.split('\n').sort()).toEqual(text.split('\n').sort());
  });

  it('someone else’s classes don’t change what a shape is', async () => {
    await importMermaidGraph(
      parseMermaidFlowchart(`flowchart LR
        a{Valid?}:::filter --> b[Next]:::important`),
      { x: 0, y: 0 },
    );
    const shapes = [...useElementsStore.getState().elements.values()].filter(
      (el) => el.type === 'diamond' || el.type === 'rectangle',
    );
    expect(shapes.map((el) => el.type).sort()).toEqual(['diamond', 'rectangle']);
    expect(shapes.some((el) => 'stencil' in el && el.stencil)).toBe(false);
  });

  it('names Mermaid would misread are quoted, ids are its own words never', async () => {
    await importMermaidGraph(
      parseMermaidFlowchart(`flowchart TB
        a["end"] --> b["say #quot;hi#quot; <now>"]`),
      { x: 0, y: 0 },
    );
    const text = exportToMermaid(ROOT, byDiagram());
    expect(text).not.toMatch(/^\s+end\[/m);
    const back = parseMermaidFlowchart(text);
    expect([...back.nodes.values()].map((n) => n.label).sort()).toEqual(['end', 'say "hi" <now>']);
    expect(back.direction).toBe('TB');
  });

  it('a table comes back as one, joined to what it was', async () => {
    const source = `flowchart LR
      api[API] --> owners["Service | Owner<br>Checkout | Payments<br>Search |"]:::table`;
    await importMermaidGraph(parseMermaidFlowchart(source), { x: 0, y: 0 });
    const all = Array.from(useElementsStore.getState().elements.values());
    const table = all.find((el) => el.type === 'table') as TableElement;
    expect(tableWords(table)).toEqual([
      ['Service', 'Owner'],
      ['Checkout', 'Payments'],
      ['Search', ''],
    ]);
    expect(all.find((el) => el.type === 'arrow')).toMatchObject({
      endBinding: { elementId: table.id },
    });
    const back = exportToMermaid(ROOT, byDiagram());
    expect(meaning(parseMermaidFlowchart(back))).toEqual(meaning(parseMermaidFlowchart(source)));
  });
});
