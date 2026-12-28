import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DiagramProposal,
  LinearElement,
  MavisElement,
  PortalElement,
  ProposedChange,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import { deserializeScene, serializeScene } from '@mavisdraw/llm';
import { applyProposal } from '../components/agent/applyProposal';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';

/** What shapes and connections say, as proposals add and change it. */

vi.mock('../services/diagramSync', () => ({
  registerNewDiagram: vi.fn(),
  loadDiagramElements: vi.fn(async () => {}),
}));

const ROOT = 'root-diagram';
const MAP = `### Elements

- [rectangle] "**Orders** API"
  - text: • takes payments
  - text: • ships
- [rectangle] "Orders<br>DB"
- [rectangle] "Ask *Sam*<br>• about X" (pattern: sticky-note)

### Connections

- "Orders API" -->[SQL] "Orders DB"
- "Orders API" --> "Orders API"
`;

const store = () => useElementsStore.getState();
const live = () => Array.from(store().elements.values()).filter((el) => !el.isDeleted);
const connector = () => live().find((el) => el.type === 'arrow') as LinearElement;
const labelOf = (el: MavisElement) =>
  store().elements.get(el.boundElements.find((b) => b.type === 'text')?.id ?? '') as TextElement;
const shape = (words: string) =>
  live().find((el) => el.type !== 'text' && labelOf(el)?.text.startsWith(words))!;
const propose = (changes: ProposedChange[], connections: DiagramProposal['connections'] = []) =>
  applyProposal({ proposalId: 'p', description: '', changes, connections, status: 'pending' });
/** The map as its Markdown writes it: what each says, and in which formats. */
const written = () => {
  const [diagram] = Array.from(useDiagramStore.getState().diagrams.values());
  return serializeScene({ diagrams: [diagram], elements: live(), rootDiagramId: ROOT });
};

beforeEach(() => {
  const scene = deserializeScene(MAP);
  useDiagramStore.setState({
    diagrams: new Map([
      [ROOT, { ...scene.diagrams[0], id: ROOT, title: 'Top', parentDiagramId: null }],
    ]),
    activeDiagramId: ROOT,
    diagramPath: [ROOT],
  });
  useElementsStore.setState({
    elements: new Map(
      scene.elements.map((el) => [el.id, { ...el, diagramId: ROOT } as MavisElement]),
    ),
    history: [],
    historyIndex: -1,
  });
});

describe('a name', () => {
  it('changed keeps its formats, and what’s under it', async () => {
    await propose([{ action: 'modify', elementId: 'orders api', label: 'Orders service' }]);
    expect(written()).toContain('- [rectangle] "**Orders** service"');
    expect(written()).toContain('  - text: • ships');
  });

  it('gets the formats it’s written in, and still its colours', async () => {
    const label = labelOf(shape('Orders\nDB'));
    store().updateElement(label.id, {
      runs: [{ text: 'Orders', color: '#e03131' }, { text: '\nDB' }],
    } as Partial<MavisElement>);
    await propose([
      { action: 'modify', elementId: 'Orders DB', label: 'Orders DB', written: 'Orders<br>**DB**' },
    ]);
    expect(labelOf(shape('Orders\nDB')).runs).toEqual([
      { text: 'Orders', color: '#e03131' },
      { text: '\n' },
      { text: 'DB', bold: true },
    ]);
  });

  it('of a note is all it says', async () => {
    await propose([{ action: 'modify', elementId: 'Ask Sam • about X', label: 'Ask Ada' }]);
    expect(written()).toContain('"Ask *Ada*" (pattern: sticky-note)');
  });
});

describe('the text under a name', () => {
  it('changes line by line, in a shape that grows for it, as one step', async () => {
    const before = shape('Orders API') as RectangleElement;
    const steps = store().historyIndex;
    const lines = ['• takes **payments**', ...Array.from({ length: 9 }, (_, i) => `• step ${i}`)];
    await propose([{ action: 'modify', elementId: before.id, under: lines.join('\n') }]);
    const after = store().elements.get(before.id)!;
    expect(after.height).toBeGreaterThan(before.height + 100);
    expect(after.y + after.height / 2).toBeCloseTo(before.y + before.height / 2);
    expect(written()).toContain('- [rectangle] "**Orders** API"');
    expect(written()).toContain('  - text: • takes **payments**\n  - text: • step 0');
    expect(written()).not.toContain('• ships');
    expect(store().historyIndex).toBe(steps + 1);
    store().undo();
    expect(store().elements.get(before.id)!.height).toBe(before.height);
    expect(written()).toContain('• ships');
  });

  it('goes, and the name stays', async () => {
    await propose([{ action: 'modify', elementId: 'Orders API', under: '' }]);
    expect(labelOf(shape('Orders API')).text).toBe('Orders API');
  });

  it('comes with a new shape, large enough for it', async () => {
    const under = Array.from({ length: 8 }, (_, i) => `• step *${i}*`).join('\n');
    await propose(
      [
        {
          action: 'add',
          elementType: 'diamond',
          label: 'Route it',
          written: 'Route `it`',
          under,
        },
      ],
      [{ fromLabel: 'Orders API', toLabel: 'route it', label: 'first', written: '**first**' }],
    );
    const added = shape('Route it');
    expect(added.height).toBeGreaterThan(8 * 25);
    const label = labelOf(added);
    expect(label.height).toBeLessThan(added.height);
    expect(label.runs).toContainEqual({ text: 'it', code: true });
    expect(written()).toContain('- [diamond] "Route `it`"\n  - text: • step *0*');
    expect(written()).toContain('-->[**first**] "Route it"');
  });

  it('is put in a shape that said nothing', async () => {
    const plain = store().createElement('rectangle', ROOT, 900, 0, 200, 100);
    store().addElement(plain);
    await propose([{ action: 'modify', elementId: plain.id, label: 'Billing', under: '• cards' }]);
    expect(labelOf(store().elements.get(plain.id)!).text).toBe('Billing\n• cards');
  });
});

describe('the name of a system', () => {
  const system = () => live().find((el) => el.type === 'portal') as PortalElement;

  it('comes with its formats, and changes with them', async () => {
    await propose([
      { action: 'add', elementType: 'portal', label: 'Billing v2', written: '*Billing* v2' },
    ]);
    const { id } = system();
    expect(system()).toMatchObject({
      label: 'Billing v2',
      runs: [{ text: 'Billing', italic: true }, { text: ' v2' }],
    });
    // Another name keeps them on the words that stay
    await propose([{ action: 'modify', elementId: id, label: 'Billing API' }]);
    expect(system().runs).toEqual([{ text: 'Billing', italic: true }, { text: ' API' }]);
    // Formats of their own are those it has, with what Markdown can't say
    store().updateElement(id, { runs: [{ text: 'Billing API', underline: true }] } as never);
    await propose([
      { action: 'modify', elementId: id, label: 'Billing API', written: 'Billing `API`' },
    ]);
    expect(system().runs).toEqual([
      { text: 'Billing ', underline: true },
      { text: 'API', underline: true, code: true },
    ]);
    expect(written()).toContain('- [portal] "Billing `API`"');
  });

  it('is the box’s, formats and all, when a box becomes one', async () => {
    const { id } = shape('Orders API');
    await propose([{ action: 'modify', elementId: id, elementType: 'portal', under: '' }]);
    expect(system()).toMatchObject({
      id,
      label: 'Orders API',
      runs: [{ text: 'Orders' }, { text: ' API', bold: false }],
    });
  });
});

describe('what a connection says', () => {
  it('changes where it is: the same connector', async () => {
    const { id } = connector();
    await propose([
      { action: 'modify', elementId: id, label: 'reads, writes', written: 'reads, *writes*' },
    ]);
    expect(connector().id).toBe(id);
    expect(written()).toContain('"Orders API" -->[reads, *writes*] "Orders DB"');
  });

  it('goes, and comes', async () => {
    const { id } = connector();
    await propose([{ action: 'modify', elementId: id, label: '' }]);
    expect(written()).toContain('"Orders API" --> "Orders DB"');
    expect(labelOf(connector())).toBeUndefined();
    await propose([{ action: 'modify', elementId: id, label: 'SQL' }]);
    expect(written()).toContain('"Orders API" -->[SQL] "Orders DB"');
    expect(labelOf(connector()).fontSize).toBe(16);
  });
});
