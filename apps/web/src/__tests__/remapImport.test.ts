import { describe, it, expect } from 'vitest';
import type { Diagram, MavisElement, PortalElement, TableElement } from '@mavisdraw/types';
import { remapImport } from '../import/remapImport';

/** An imported file's content brought into the open project (ImportHandler). */

const diagram = (
  id: string,
  parentDiagramId: string | null,
  parentPortalId: string | null = null,
) =>
  ({
    id,
    projectId: 'source-project',
    parentDiagramId,
    parentPortalId,
    title: id,
    createdBy: 'someone-else',
  }) as Diagram;

const el = (id: string, diagramId: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    type: 'rectangle',
    diagramId,
    groupIds: [],
    boundElements: [],
    version: 3,
    ...extra,
  }) as unknown as MavisElement;

const target = { id: 'here', projectId: 'my-project', createdBy: 'me' };

let n = 0;
const ids = () => `new${++n}`;

describe('remapImport', () => {
  // Source map: root (box + portal → nested) and nested (arrow from a to b, with a label)
  const file = {
    rootDiagramId: 'src-root',
    diagrams: [diagram('src-root', null), diagram('src-nested', 'src-root', 'portal')],
    elements: [
      el('box', 'src-root', { groupIds: ['g1'] }),
      el('portal', 'src-root', { type: 'portal', targetDiagramId: 'src-nested', groupIds: ['g1'] }),
      el('a', 'src-nested', { boundElements: [{ id: 'arrow', type: 'arrow' }] }),
      el('b', 'src-nested', { boundElements: [{ id: 'arrow', type: 'arrow' }] }),
      el('arrow', 'src-nested', {
        type: 'arrow',
        startBinding: { elementId: 'a', gap: 4 },
        endBinding: { elementId: 'gone', gap: 4 },
        boundElements: [{ id: 'label', type: 'text' }],
      }),
      el('label', 'src-nested', { type: 'text', containerId: 'arrow' }),
    ],
  };

  it('its components are new ones, the same where they were the same', () => {
    const elements = [
      el('pg', 'src-root'),
      el('pg-too', 'src-nested', { componentId: 'pg' }),
      el('x', 'src-root', { componentId: 'theirs' }),
      el('x-too', 'src-nested', { componentId: 'theirs' }),
    ];
    const [pg, pgToo, x, xToo] = remapImport({ ...file, elements }, target, ids).elements;
    expect(pgToo.componentId).toBe(pg.id);
    expect(x.componentId).toBe(xToo.componentId);
    expect(['theirs', undefined]).not.toContain(x.componentId);
  });

  it('tells shapes of the connectors that join them, whatever the file says', () => {
    const join = {
      startBinding: { elementId: 'a', gap: 0 },
      endBinding: { elementId: 'b', gap: 0 },
    };
    const elements = [
      el('a', 'src-root', { boundElements: undefined }),
      el('b', 'src-root'),
      el('e', 'src-root', { type: 'arrow', ...join }),
      el('itself', 'src-root', { type: 'arrow', startBinding: join.startBinding, endBinding: join.startBinding }), // prettier-ignore
    ];
    const out = remapImport({ ...file, diagrams: [file.diagrams[0]], elements }, target, ids);
    const [a, b, e, itself] = out.elements;
    expect(a.boundElements.map((bound) => bound.id)).toEqual([e.id, itself.id]);
    expect(b.boundElements).toEqual([{ id: e.id, type: 'arrow' }]);
  });

  it('puts the top level on screen and nested diagrams in this project, all with new ids', () => {
    const out = remapImport(file, target, ids);
    expect(out.diagrams).toHaveLength(1);
    const nested = out.diagrams[0];
    expect(nested).toMatchObject({
      projectId: 'my-project',
      parentDiagramId: 'here',
      createdBy: 'me',
    });
    expect(nested.id).not.toBe('src-nested');

    const byOld = new Map(file.elements.map((e, i) => [e.id, out.elements[i]]));
    expect(byOld.get('box')!.diagramId).toBe('here');
    expect(byOld.get('a')!.diagramId).toBe(nested.id);
    // No id survives: a second import of the same file can't collide with the first
    for (const e of out.elements) expect(file.elements.map((f) => f.id)).not.toContain(e.id);
  });

  it('a system whose inside the file leaves out opens into an empty diagram, not into this one', () => {
    const system = (id: string, inside?: string) =>
      el(id, 'src-root', { type: 'portal', targetDiagramId: inside, label: `${id}\nservice` });
    const out = remapImport(
      { ...file, elements: [system('Billing', ''), system('Web', 'gone'), system('Shop', 'gone')] },
      target,
      ids,
    );
    const [billing, web, shop] = out.elements as PortalElement[];
    const opened = (portal: PortalElement) =>
      out.diagrams.find((d) => d.id === portal.targetDiagramId);
    expect(opened(billing)).toMatchObject({
      title: 'Billing service',
      projectId: 'my-project',
      parentDiagramId: 'here',
      parentPortalId: billing.id,
      createdBy: 'me',
    });
    expect(opened(web)?.parentPortalId).toBe(web.id);
    expect(opened(web)?.id).not.toBe(billing.targetDiagramId);
    // Two ways into the same one still are
    expect(shop.targetDiagramId).toBe(web.targetDiagramId);
    expect(opened(web)?.layers).toHaveLength(1);
  });

  it('rewires portals, bindings, labels and groups to the new ids', () => {
    const out = remapImport(file, target, ids);
    const byOld = new Map(
      file.elements.map((e, i) => [e.id, out.elements[i] as unknown as Record<string, unknown>]),
    );
    const nested = out.diagrams[0];
    const id = (old: string) => byOld.get(old)!.id;

    expect(byOld.get('portal')!.targetDiagramId).toBe(nested.id);
    expect(nested.parentPortalId).toBe(id('portal'));
    expect(byOld.get('arrow')!.startBinding).toEqual({ elementId: id('a'), gap: 4 });
    // A binding to something not in the file is dropped, not left dangling
    expect(byOld.get('arrow')!.endBinding).toBeNull();
    expect(byOld.get('arrow')!.boundElements).toEqual([{ id: id('label'), type: 'text' }]);
    expect(byOld.get('a')!.boundElements).toEqual([{ id: id('arrow'), type: 'arrow' }]);
    expect(byOld.get('label')!.containerId).toBe(id('arrow'));
    // Grouped shapes stay grouped together, under a new group id
    const [g] = byOld.get('box')!.groupIds as string[];
    expect(g).not.toBe('g1');
    expect(byOld.get('portal')!.groupIds).toEqual([g]);
  });

  it('files without a root id: diagrams without a parent are the top level', () => {
    const out = remapImport(
      { diagrams: [diagram('only', null)], elements: [el('x', 'only'), el('stray', 'unknown')] },
      target,
      ids,
    );
    expect(out.diagrams).toEqual([]);
    expect(out.elements.map((e) => e.diagramId)).toEqual(['here', 'here']);
  });

  it('leaves the file’s own objects alone', () => {
    const before = JSON.stringify(file);
    remapImport(file, target, ids);
    expect(JSON.stringify(file)).toBe(before);
  });

  it('gives a table’s rows the height their words need, and never less than they had', () => {
    const table = el('t', 'only', {
      type: 'table',
      x: 0,
      y: 0,
      width: 100,
      height: 104,
      fontSize: 16,
      fontFamily: 'sans-serif',
      columns: { a: { at: 0, size: 100 } },
      rows: { x: { at: 0, size: 40 }, y: { at: 1, size: 64 } },
      cells: { 'x:a': { text: 'far more words than fit on the one line there is room for' } },
    });
    const out = remapImport({ diagrams: [diagram('only', null)], elements: [table] }, target, ids);
    const [got] = out.elements as TableElement[];
    expect(got.rows.x.size).toBeGreaterThan(80);
    expect(got.rows.y.size).toBe(64);
    expect(got.height).toBe(got.rows.x.size + 64);

    // What stands in the row under it goes down with it, its label too
    const note = el('note', 'only', { x: 10, y: 50, width: 60, height: 40 });
    const label = el('words', 'only', { type: 'text', containerId: 'note', x: 14, y: 60 });
    const held = remapImport(
      { diagrams: [diagram('only', null)], elements: [table, note, label] },
      target,
      ids,
    ).elements;
    const by = got.rows.x.size - 40;
    expect(held.map((e) => e.y)).toEqual([0, 50 + by, 60 + by]);
  });
});
