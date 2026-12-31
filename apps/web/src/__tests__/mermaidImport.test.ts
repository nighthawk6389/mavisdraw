import { describe, it, expect, beforeEach, vi } from 'vitest';
import type {
  Diagram,
  LinearElement,
  MavisElement,
  PortalElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import { labelRoom } from '@mavisdraw/export/library';
import { parseMermaid } from '@mavisdraw/compat';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { importMermaidGraph } from '../import/mermaidImport';
import { computeElbowPoints, connectorLabelPoint } from '../components/canvas/HitTesting';
import { looksLikeMermaid } from '../import/diagramAsCode';
import { widestWord, wrappedTextSize } from '../utils/textLayout';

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

/** The shapes drawn for a flowchart, by their label, and its connectors in order. */
async function draw(body: string) {
  await importMermaidGraph(parseMermaid(`flowchart LR\n${body}`), { x: 0, y: 0 });
  const all = [...useElementsStore.getState().elements.values()];
  const labelOf = (el: MavisElement) =>
    all.find((t): t is TextElement => t.type === 'text' && t.containerId === el.id);
  const shapes = all.filter((el) => el.type !== 'arrow' && el.type !== 'text');
  return {
    all,
    labelOf,
    blank: shapes.filter((el) => el.type !== 'portal' && !labelOf(el)),
    named: (name: string) => shapes.find((el) => labelOf(el)?.text === name)!,
    arrows: all.filter((el): el is LinearElement => el.type === 'arrow'),
  };
}

describe('what a Mermaid flowchart is drawn as', () => {
  it('each shape as itself, and signs as signs', async () => {
    const { all, blank, named } = await draw(`
      s@{ shape: start } --> q@{ shape: h-cyl, label: "orders" } --> f@{ shape: fork }
      f --> d@{ shape: docs, label: "Reports" } --> t@{ shape: tri, label: "Alert" }
      f --> o(-Oval-) --> e@{ shape: stop }
      n@{ shape: brace, label: "Only paid ones" } ~~~ q`);
    expect(['orders', 'Alert', 'Oval'].map((name) => named(name).type)).toEqual([
      'queue',
      'triangle',
      'ellipse',
    ]);
    expect((named('Reports') as RectangleElement).stencil).toBe('documents');
    const [start, bar, stop] = blank;
    expect(start).toMatchObject({ type: 'ellipse', width: 28, backgroundColor: '#1e1e1e' });
    // A bar stands across the way things go
    expect(bar.height).toBeGreaterThan(bar.width * 5);
    expect(stop).toMatchObject({ type: 'ellipse', backgroundColor: 'transparent' });
    // Words beside the diagram, held by what they're about with no line
    expect(all).toContainEqual(
      expect.objectContaining({ type: 'text', text: 'Only paid ones', containerId: null }),
    );
    expect(all.filter((el) => el.type === 'arrow')).toHaveLength(6);
  });

  it('in its colours, with its words formatted, its icon and its ends', async () => {
    const { all, named, labelOf, arrows } = await draw(`
      a["fa:fa-user <b>Ann</b> B"] --o|"\`**hi**\`"| b[Box]
      a ==> c[Clear]
      subgraph s ["<i>Sys</i>tem"]
        d
      end
      style a fill:#1864ab,stroke:none,color:white
      style b stroke:red,stroke-width:4px,stroke-dasharray:5
      style s fill:gold,stroke:#e8590c,color:#1864ab
      linkStyle 0 stroke:teal,color:teal`);
    const ann = named('Ann B');
    expect(ann).toMatchObject({ icon: 'user', backgroundColor: '#1864ab', fillStyle: 'solid' });
    expect(ann.strokeWidth).toBe(0);
    expect(labelOf(ann)).toMatchObject({
      strokeColor: '#ffffff',
      runs: [{ text: 'Ann', bold: true }, { text: ' B' }],
    });
    expect(named('Box')).toMatchObject({
      strokeColor: '#ff0000',
      strokeWidth: 4,
      strokeStyle: 'dashed',
      backgroundColor: 'transparent',
    });
    const [dot, thick] = arrows;
    expect(dot).toMatchObject({
      startArrowhead: 'none',
      endArrowhead: 'dot',
      strokeColor: '#008080',
    });
    expect(labelOf(dot)).toMatchObject({
      strokeColor: '#008080',
      runs: [{ text: 'hi', bold: true }],
    });
    expect(thick).toMatchObject({ endArrowhead: 'arrow', strokeWidth: 3.5 });
    const system = all.find((el): el is PortalElement => el.type === 'portal')!;
    expect(system).toMatchObject({ backgroundColor: '#ffd700', strokeColor: '#e8590c' });
    // (Its name in its own colour, the outline in its)
    expect(system).toMatchObject({
      label: 'System',
      runs: [
        { text: 'Sys', italic: true, color: '#1864ab' },
        { text: 'tem', color: '#1864ab' },
      ],
    });
  });

  it('large enough for its words, whichever shape they’re in', async () => {
    const long = 'Is the order paid for, and is everything on it in stock';
    for (const [open, close] of ['[]', '{}', '()'].map((pair) => pair.split(''))) {
      const { named, labelOf } = await draw(`a${open}"${long}"${close}`);
      const shape = named(long);
      const { fontSize, fontFamily, lineHeight } = labelOf(shape)!;
      const room = labelRoom(shape);
      const words = wrappedTextSize(long, room.width, fontSize, fontFamily, lineHeight);
      expect(words.height, open).toBeLessThanOrEqual(room.height);
      useElementsStore.setState({ elements: new Map() });
    }
  });

  it('wide enough for a long name on one line, up to a point', async () => {
    const { named } = await draw(
      `a[GetOrCreatePersonsByDistinctIds] --> b[Short] --> c[${'x'.repeat(90)}]`,
    );
    const wide = named('GetOrCreatePersonsByDistinctIds');
    expect(wide.width).toBeGreaterThan(named('Short').width);
    expect(named('x'.repeat(90)).width).toBeLessThan(600);
  });

  it('a long name isn’t broken in a decision or a circle either', async () => {
    const { all, labelOf } = await draw(`
      a{/apis/apps/v1/deployments} --> b{Is checkEngineV2EligibilityOfWorkflow set?}
      b --> c((Lifecycle events: workflowExecuteBeforeAll))
      c --> d{Remote online?}`);
    const shapes = all.filter((el) => el.type === 'diamond' || el.type === 'ellipse');
    expect(shapes).toHaveLength(4);
    for (const shape of shapes) {
      const label = labelOf(shape)!;
      expect(widestWord(label), label.text).toBeLessThanOrEqual(labelRoom(shape).width);
      expect(label.fontSize).toBeGreaterThanOrEqual(14);
      expect(shape.width, label.text).toBeLessThan(700);
    }
    expect(labelOf(shapes[3])!.fontSize).toBe(20);
  });

  it('a box many connectors meet is taller, so each arrives apart from the others', async () => {
    const { named } = await draw(
      `${Array.from({ length: 9 }, (_, i) => `s${i}[Service ${i}] --> bus[Bus]`).join('\n')}
      s1 --> one[One]`,
    );
    expect(named('Bus').height).toBeGreaterThan(2 * named('One').height);
    // (not without end)
    useElementsStore.setState({ elements: new Map() });
    const many = await draw(
      Array.from({ length: 60 }, (_, i) => `s${i}[Service ${i}] --> bus[Bus]`).join('\n'),
    );
    expect(many.named('Bus').height).toBeLessThan(500);
  });

  it('several between two nested systems that say something else each stay apart, too', async () => {
    const { all, arrows, labelOf } = await draw(`
      subgraph web [Web]
        w[Editor]
        w2[Sync]
      end
      subgraph api [API]
        r[Rooms]
      end
      web -->|REST| api
      web -->|WebSocket| api
      w -->|edits| r
      w2 -->|comments| r`);
    const [web, api] = ['Web', 'API'].map(
      (name) => all.find((el) => el.type === 'portal' && el.label === name)!.id,
    );
    for (const arrow of arrows) {
      expect([arrow.startBinding!.elementId, arrow.endBinding!.elementId]).toEqual([web, api]);
    }
    // (Those between what's in them are one, as wide as what they say)
    expect(arrows.map((arrow) => labelOf(arrow)!.text).sort()).toEqual([
      'REST, edits, comments',
      'WebSocket',
    ]);
  });

  it('boxes joined by several that each say something have room for all of it', async () => {
    // (How n8n's evaluations talk to the instance they're of)
    const { arrows, labelOf } = await draw(`
      H[Eval CLI] -->|sim-admin: seed worlds, issue credentials, faults| N[Eval instance]
      H -->|thread-sim: bind the build thread to its tenant| N
      H -->|execute-with-llm-mock with sim: credentials, trigger items| N
      H -->|sim-admin: events, final state| N`);
    const { elements } = useElementsStore.getState();
    const boxes = arrows.map((arrow) => {
      const { width, height } = labelOf(arrow)!;
      const { x, y } = connectorLabelPoint(arrow, elements);
      return { left: x - width / 2, right: x + width / 2, top: y - height / 2, y, height };
    });
    boxes.forEach((a, i) => {
      boxes.slice(i + 1).forEach((b) => {
        const over = a.left < b.right && b.left < a.right;
        expect(over && Math.abs(a.y - b.y) < (a.height + b.height) / 2).toBe(false);
      });
      // …and no other's line goes through it
      arrows.forEach((arrow, j) => {
        if (j === i) return;
        for (const [, y] of computeElbowPoints(arrow, elements)) {
          expect(Math.abs(arrow.y + y - a.y)).toBeGreaterThan(a.height / 2);
        }
      });
    });
  });

  it('straight into a decision, wherever along its side a connector comes', async () => {
    // (Airflow's own chart of what happens when a task fails, the start of it)
    const { arrows } = await draw(`
      a[Task code throws] --> d{SDK fail-fast error?}
      d -- yes --> f[TaskState failed]
      d -- no --> p{Policy?}
      p -- none --> s[Standard logic]
      p -- Python reference --> e[EvaluateRetryPolicy to the supervisor, which asks the sidecar]
      e -- error or timeout --> s
      e --> x{action}
      x -- fail --> t[TaskState failed, retry_reason]
      x -- default --> s`);
    const { elements } = useElementsStore.getState();
    for (const arrow of arrows) {
      const route = computeElbowPoints(arrow, elements);
      const legs = route.slice(1).map(([x, y], i) => {
        const [px, py] = route[i];
        return Math.abs(x - px) + Math.abs(y - py);
      });
      // No little step aside anywhere on its way
      expect(Math.min(...legs), JSON.stringify(route)).toBeGreaterThan(9);
    }
  });

  it('a group with no box round it as a card all the same', async () => {
    const { all } = await draw(`
      a --> tx
      subgraph tx[Atomic]
        b
      end
      style tx fill:none,stroke:none`);
    const card = all.find((el): el is PortalElement => el.type === 'portal')!;
    expect(card.strokeWidth).toBeGreaterThan(0);
    expect(card.backgroundColor).not.toBe('transparent');
  });

  it('is known when it’s pasted, whatever it starts with, and prose about graphs isn’t', () => {
    for (const text of [
      'graph TD\nA --> B',
      'graph LR; A-->B',
      'flowchart\r\nA --> B',
      'flowchart-elk LR\nA --> B',
      '%%{init: {\n "theme": "dark"\n}}%%\n%% mine\n\nflowchart LR\nA --> B',
      '---\ntitle: T\n---\n\ngraph\nA',
      '```mermaid\nflowchart LR\nA\n```',
    ]) {
      expect(looksLikeMermaid(text), text).toBe(true);
    }
    for (const text of ['Graph theory is fun', 'graph the results', 'flowcharts', '%%{', '']) {
      expect(looksLikeMermaid(text), text).toBe(false);
    }
  });
});
