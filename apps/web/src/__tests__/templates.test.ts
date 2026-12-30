import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Diagram, LinearElement, PortalElement, TextElement } from '@mavisdraw/types';
import { segmentCrossesRect } from '@mavisdraw/math';
import { iconById } from '@mavisdraw/export/library';
import {
  computeElbowPoints,
  connectorLabelBackdrop,
  connectorLabelPoint,
} from '../components/canvas/HitTesting';
import { parseMermaid } from '@mavisdraw/compat';
import { TEMPLATES, SAMPLE_TEMPLATE_ID, findTemplate } from '../templates/templates';
import {
  activeDiagramIsEmpty,
  insertTemplate,
  parseStartupAction,
  withoutStartupParams,
} from '../templates/startup';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';

// Nested diagrams are created on the server too; not under test here
vi.mock('../services/diagramSync', () => ({ registerNewDiagram: vi.fn() }));

const ROOT = 'root';

function resetStores() {
  useElementsStore.setState({
    elements: new Map(),
    history: [],
    historyIndex: -1,
    clipboard: null,
  });
  const root: Diagram = {
    id: ROOT,
    projectId: 'p1',
    parentDiagramId: null,
    parentPortalId: null,
    title: 'Root',
    viewBackgroundColor: '#fff',
    gridEnabled: true,
    gridSize: 20,
    renderMode: 'clean',
    layers: [],
    createdBy: 'u1',
    createdAt: 1,
    updatedAt: 1,
  };
  useDiagramStore.setState({
    diagrams: new Map([[ROOT, root]]),
    activeDiagramId: ROOT,
    diagramPath: [ROOT],
  });
}

describe('templates', () => {
  it('have unique ids and names, and the sample exists', () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    expect(new Set(TEMPLATES.map((t) => t.name)).size).toBe(TEMPLATES.length);
    expect(findTemplate(SAMPLE_TEMPLATE_ID)).toBeDefined();
    expect(findTemplate('nope')).toBeUndefined();
  });

  for (const template of TEMPLATES) {
    const model = template.mermaid.startsWith('erDiagram');
    it(`“${template.name}” is a ${model ? '' : 'nested, '}connected map`, () => {
      const graph = parseMermaid(template.mermaid);
      expect(graph.nodes.size).toBeGreaterThanOrEqual(6);
      if (!model) expect(graph.subgraphs.size).toBeGreaterThanOrEqual(1);
      // Tables joined at their rows, every one
      else expect(graph.edges.filter((e) => !e.rows)).toEqual([]);
      expect(graph.edges.length).toBeGreaterThanOrEqual(5);
      // Every link joins things that exist (a typo would silently add a box)
      for (const edge of graph.edges) {
        for (const end of [edge.from, edge.to]) {
          expect(graph.nodes.has(end) || graph.subgraphs.has(end), `${template.id}: ${end}`).toBe(
            true,
          );
        }
      }
      for (const node of graph.nodes.values()) {
        if (model) expect(node.fields!.length, node.id).toBeGreaterThan(0);
        else expect(node.label, `${template.id}: ${node.id} has a real label`).not.toBe(node.id);
      }
    });
  }
});

describe('how templates look', () => {
  beforeEach(resetStores);

  for (const template of TEMPLATES) {
    it(`“${template.name}”: right angles, clear labels and real icons, on every level`, async () => {
      for (const look of Object.values(template.looks ?? {})) {
        if (look.icon) expect(iconById(look.icon), look.icon).not.toBeNull();
      }
      await insertTemplate(template, { x: 0, y: 0 });
      const map = useElementsStore.getState().elements;
      const all = Array.from(map.values());
      const arrows = all.filter((e): e is LinearElement => e.type === 'arrow');
      expect(arrows.length).toBeGreaterThan(0);
      for (const arrow of arrows) {
        expect(arrow.routingMode).toBe('elbow');
        const level = all.filter(
          (e) => e.diagramId === arrow.diagramId && e.type !== 'text' && e.type !== 'arrow',
        );
        const joins = [arrow.startBinding?.elementId, arrow.endBinding?.elementId];
        const route = computeElbowPoints(arrow, map).map(([x, y]) => ({
          x: arrow.x + x,
          y: arrow.y + y,
        }));
        for (let i = 1; i < route.length; i++) {
          for (const s of level.filter((e) => !joins.includes(e.id))) {
            expect(segmentCrossesRect(route[i - 1], route[i], s), `through ${s.id}`).toBe(false);
          }
        }
        const label = all.find(
          (e): e is TextElement => e.type === 'text' && e.containerId === arrow.id,
        );
        if (!label) continue;
        const at = connectorLabelPoint(arrow, map);
        for (const s of level) {
          const covers =
            Math.abs(at.x - (s.x + s.width / 2)) < (label.width + s.width) / 2 &&
            Math.abs(at.y - (s.y + s.height / 2)) < (label.height + s.height) / 2;
          expect(covers, `“${label.text}” on a shape`).toBe(false);
        }
        // Nor on a step of its line too small for it, which would show as slivers
        const back = connectorLabelBackdrop(arrow, label, at, map);
        expect(back?.height, `“${label.text}” on a small step`).toBeCloseTo(label.height + 4);
      }
    });
  }
});

describe('starting a project from a template', () => {
  beforeEach(resetStores);

  it('reads ?template= and ?start=repo, ignoring unknown templates', () => {
    expect(parseStartupAction('?template=saas')).toMatchObject({
      kind: 'template',
      template: { id: 'saas' },
    });
    expect(parseStartupAction('?start=repo')).toEqual({ kind: 'map-repo' });
    expect(parseStartupAction('?template=../../etc')).toBeNull();
    expect(parseStartupAction('')).toBeNull();
  });

  it('drops only its own parameters from the address', () => {
    expect(withoutStartupParams('?template=c4&thread=t1')).toBe('?thread=t1');
    expect(withoutStartupParams('?start=repo')).toBe('');
  });

  it('lays the sample out as a three-level map', async () => {
    expect(activeDiagramIsEmpty()).toBe(true);
    const result = await insertTemplate(findTemplate('c4')!);
    expect(result.diagrams).toBe(2);
    expect(activeDiagramIsEmpty()).toBe(false);

    const els = Array.from(useElementsStore.getState().elements.values());
    const shop = els.find(
      (e) => e.type === 'portal' && (e as PortalElement).label === 'Online Shop',
    ) as PortalElement;
    expect(shop.diagramId).toBe(ROOT);
    // One level in: the containers, and the API as a nested system of its own
    const inShop = els.filter((e) => e.diagramId === shop.targetDiagramId);
    const api = inShop.find(
      (e) => e.type === 'portal' && (e as PortalElement).label === 'API',
    ) as PortalElement;
    expect(api).toBeDefined();
    const modules = els
      .filter((e) => e.diagramId === api.targetDiagramId && e.type === 'text')
      .map((e) => (e as TextElement).text)
      .sort();
    expect(modules).toEqual(['Catalog module', 'Checkout module', 'Orders module']);
  });
});

describe('templates draw things as what they are', () => {
  beforeEach(resetStores);

  it('each look names a node of its template, a pattern there is, an icon there is', async () => {
    const { stencilById, iconById } = await import('@mavisdraw/export/library');
    for (const t of TEMPLATES) {
      const graph = parseMermaid(t.mermaid);
      for (const [id, look] of Object.entries(t.looks ?? {})) {
        expect(graph.nodes.has(id), `${t.id}: ${id}`).toBe(true);
        if (look.stencil)
          expect(stencilById(look.stencil), `${t.id}: ${look.stencil}`).toBeTruthy();
        if (look.icon) expect(iconById(look.icon), `${t.id}: ${look.icon}`).toBeTruthy();
      }
    }
  });

  it('the sample shows people as people and the payment provider as an outside system', async () => {
    await insertTemplate(findTemplate(SAMPLE_TEMPLATE_ID)!);
    const els = Array.from(useElementsStore.getState().elements.values()).filter(
      (e) => !e.isDeleted && e.diagramId === ROOT,
    );
    const shapeOf = (label: string) => {
      const text = els.find((e) => e.type === 'text' && (e as TextElement).text === label)!;
      return els.find((e) => e.id === (text as TextElement).containerId)!;
    };
    expect(shapeOf('Customer')).toMatchObject({ type: 'rectangle', stencil: 'person' });
    expect(shapeOf('Payment provider')).toMatchObject({
      stencil: 'external-system',
      icon: 'credit-card',
    });
  });
});
